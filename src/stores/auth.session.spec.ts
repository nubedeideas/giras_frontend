// Sesión de la PWA (spec 2026-12-21-pwa-spec §4.3, G3): fetchMe con el access caducado, refresh
// que solo cierra con 401/400, Web Locks y relectura de localStorage entre pestañas, evento
// `storage`, y la limpieza del dispositivo en el logout.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from './auth'

const session = vi.hoisted(() => ({
  beforeLogout: vi.fn(async () => {}),
  onSessionCleared: vi.fn(async () => {}),
}))
vi.mock('@/pwa/session', () => session)

const ME = { uuid: 'u1', email: 'tm@giras.pro', is_superuser: false, app_access: 'full' }

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function seedSession(access = 'old-access', refresh = 'old-refresh') {
  localStorage.setItem('gs_access_token', access)
  localStorage.setItem('gs_refresh_token', refresh)
}

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>

/** fetch por URL: `/auth/me/` responde según el Bearer; `/auth/refresh/` lo decide el test. */
function stubApi(handlers: { me?: Handler; refresh?: Handler; other?: Handler }) {
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    if (url.endsWith('/auth/me/') && handlers.me) return handlers.me(url, init)
    if (url.endsWith('/auth/refresh/') && handlers.refresh) return handlers.refresh(url, init)
    if (handlers.other) return handlers.other(url, init)
    return json({ error: 'unexpected' }, 500)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function bearer(init: RequestInit): string | undefined {
  return (init.headers as Record<string, string> | undefined)?.Authorization
}

const calls = (fn: ReturnType<typeof stubApi>, suffix: string) =>
  fn.mock.calls.filter(([u]) => String(u).endsWith(suffix))

// Cada test crea una store nueva y cada una escucha `storage`: se quitan al acabar para que las
// de tests anteriores no reaccionen a los eventos del siguiente.
const storageListeners: EventListenerOrEventListenerObject[] = []
const realAddEventListener = window.addEventListener.bind(window)

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  session.beforeLogout.mockClear()
  session.onSessionCleared.mockClear()
  vi.spyOn(window, 'addEventListener').mockImplementation(((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ) => {
    if (type === 'storage') storageListeners.push(listener)
    realAddEventListener(type, listener, options)
  }) as typeof window.addEventListener)
})

afterEach(() => {
  for (const l of storageListeners.splice(0)) window.removeEventListener('storage', l)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fetchMe al arrancar', () => {
  it('con el access caducado y el refresh válido, refresca y conserva la sesión', async () => {
    seedSession()
    const fn = stubApi({
      me: (_u, init) =>
        bearer(init) === 'Bearer new-access' ? json(ME) : json({ detail: 'expired' }, 401),
      refresh: () => json({ access_token: 'new-access', refresh_token: 'new-refresh' }),
    })
    const auth = useAuthStore()
    expect(await auth.fetchMe()).toBe(true)
    expect(auth.user?.email).toBe('tm@giras.pro')
    expect(auth.isLoggedIn).toBe(true)
    expect(localStorage.getItem('gs_access_token')).toBe('new-access')
    expect(localStorage.getItem('gs_refresh_token')).toBe('new-refresh')
    const refreshBody = JSON.parse(calls(fn, '/auth/refresh/')[0][1]!.body as string)
    expect(refreshBody).toEqual({ refresh_token: 'old-refresh' })
  })

  it('con 401 también tras refrescar, cierra la sesión', async () => {
    seedSession()
    stubApi({
      me: () => json({ detail: 'no' }, 401),
      refresh: () => json({ access_token: 'new-access', refresh_token: 'new-refresh' }),
    })
    const auth = useAuthStore()
    expect(await auth.fetchMe()).toBe(false)
    expect(auth.isLoggedIn).toBe(false)
    expect(localStorage.getItem('gs_access_token')).toBeNull()
    expect(localStorage.getItem('gs_refresh_token')).toBeNull()
    await flushPromises()
    expect(session.onSessionCleared).toHaveBeenCalledTimes(1)
  })

  it('con error de red conserva los tokens', async () => {
    seedSession()
    stubApi({
      me: () => {
        throw new TypeError('Failed to fetch')
      },
    })
    const auth = useAuthStore()
    expect(await auth.fetchMe()).toBe(false)
    expect(auth.isLoggedIn).toBe(true)
    expect(localStorage.getItem('gs_access_token')).toBe('old-access')
    expect(localStorage.getItem('gs_refresh_token')).toBe('old-refresh')
  })

  it('con un 502 al refrescar (deploy) conserva los tokens', async () => {
    seedSession()
    stubApi({
      me: () => json({ detail: 'expired' }, 401),
      refresh: () => new Response('Bad Gateway', { status: 502 }),
    })
    const auth = useAuthStore()
    expect(await auth.fetchMe()).toBe(false)
    expect(auth.isLoggedIn).toBe(true)
    expect(localStorage.getItem('gs_refresh_token')).toBe('old-refresh')
    expect(session.onSessionCleared).not.toHaveBeenCalled()
  })

  it('con un 5xx de /auth/me/ conserva los tokens', async () => {
    seedSession()
    stubApi({ me: () => json({ error: 'boom' }, 500) })
    const auth = useAuthStore()
    expect(await auth.fetchMe()).toBe(false)
    expect(auth.isLoggedIn).toBe(true)
  })
})

describe('refreshAccessToken', () => {
  it('503 no cierra la sesión', async () => {
    seedSession()
    stubApi({ refresh: () => json({ error: 'down' }, 503) })
    const auth = useAuthStore()
    expect(await auth.refreshAccessToken()).toBe(false)
    expect(auth.isLoggedIn).toBe(true)
    expect(localStorage.getItem('gs_refresh_token')).toBe('old-refresh')
  })

  it.each([[429], [500]])('%i no cierra la sesión', async (status) => {
    seedSession()
    stubApi({ refresh: () => json({}, status) })
    const auth = useAuthStore()
    expect(await auth.refreshAccessToken()).toBe(false)
    expect(auth.isLoggedIn).toBe(true)
  })

  it('error de red no cierra la sesión', async () => {
    seedSession()
    stubApi({
      refresh: () => {
        throw new TypeError('offline')
      },
    })
    const auth = useAuthStore()
    expect(await auth.refreshAccessToken()).toBe(false)
    expect(auth.isLoggedIn).toBe(true)
  })

  it.each([[401], [400]])('%i cierra la sesión', async (status) => {
    seedSession()
    stubApi({ refresh: () => json({ error: 'Token inválido o expirado' }, status) })
    const auth = useAuthStore()
    expect(await auth.refreshAccessToken()).toBe(false)
    expect(auth.isLoggedIn).toBe(false)
    expect(localStorage.getItem('gs_refresh_token')).toBeNull()
    await flushPromises()
    expect(session.onSessionCleared).toHaveBeenCalledTimes(1)
  })

  it('200 guarda el refresh rotado', async () => {
    seedSession()
    stubApi({ refresh: () => json({ access_token: 'a2', refresh_token: 'r2' }) })
    const auth = useAuthStore()
    expect(await auth.refreshAccessToken()).toBe(true)
    expect(auth.accessToken).toBe('a2')
    expect(localStorage.getItem('gs_refresh_token')).toBe('r2')
  })

  it('si otra pestaña ya rotó (localStorage cambiado), adopta sus tokens sin llamar a la API', async () => {
    seedSession()
    const fn = stubApi({ refresh: () => json({ access_token: 'x', refresh_token: 'y' }) })
    const auth = useAuthStore()
    // La otra pestaña escribe sin que llegue el evento `storage` todavía.
    localStorage.setItem('gs_access_token', 'tab2-access')
    localStorage.setItem('gs_refresh_token', 'tab2-refresh')
    expect(await auth.refreshAccessToken()).toBe(true)
    expect(fn).not.toHaveBeenCalled()
    expect(auth.accessToken).toBe('tab2-access')
    expect(auth.isLoggedIn).toBe(true)
  })

  it('401 por carrera sin Web Locks: si otra pestaña rotó entretanto, adopta y no cierra', async () => {
    seedSession()
    stubApi({
      refresh: () => {
        localStorage.setItem('gs_access_token', 'tab2-access')
        localStorage.setItem('gs_refresh_token', 'tab2-refresh')
        return json({ error: 'Token inválido o expirado' }, 401)
      },
    })
    const auth = useAuthStore()
    expect(await auth.refreshAccessToken()).toBe(true)
    expect(auth.isLoggedIn).toBe(true)
    expect(auth.accessToken).toBe('tab2-access')
    expect(session.onSessionCleared).not.toHaveBeenCalled()
  })

  it('con navigator.locks se ejecuta dentro del lock gs_refresh', async () => {
    seedSession()
    let insideLock = false
    const request = vi.fn(async (_name: string, cb: () => Promise<unknown>) => {
      insideLock = true
      try {
        return await cb()
      } finally {
        insideLock = false
      }
    })
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true })
    try {
      let fetchedInsideLock = false
      stubApi({
        refresh: () => {
          fetchedInsideLock = insideLock
          return json({ access_token: 'a2', refresh_token: 'r2' })
        },
      })
      const auth = useAuthStore()
      expect(await auth.refreshAccessToken()).toBe(true)
      expect(request).toHaveBeenCalledTimes(1)
      expect(request.mock.calls[0][0]).toBe('gs_refresh')
      expect(fetchedInsideLock).toBe(true)
    } finally {
      delete (navigator as { locks?: unknown }).locks
    }
  })

  it('dos refrescos a la vez en la misma pestaña: una sola petición', async () => {
    seedSession()
    const fn = stubApi({ refresh: () => json({ access_token: 'a2', refresh_token: 'r2' }) })
    const auth = useAuthStore()
    const [a, b] = await Promise.all([auth.refreshAccessToken(), auth.refreshAccessToken()])
    expect(a && b).toBe(true)
    expect(calls(fn, '/auth/refresh/')).toHaveLength(1)
  })
})

describe('evento storage (otra pestaña)', () => {
  it('sincroniza los tokens rotados', () => {
    seedSession()
    const auth = useAuthStore()
    localStorage.setItem('gs_access_token', 'tab2-access')
    localStorage.setItem('gs_refresh_token', 'tab2-refresh')
    window.dispatchEvent(new StorageEvent('storage', { key: 'gs_refresh_token' }))
    expect(auth.accessToken).toBe('tab2-access')
    expect(auth.isLoggedIn).toBe(true)
  })

  it('si la otra pestaña cierra la sesión, se cierra también aquí', async () => {
    seedSession()
    const auth = useAuthStore()
    auth.user = { ...ME } as unknown as typeof auth.user
    localStorage.removeItem('gs_access_token')
    localStorage.removeItem('gs_refresh_token')
    window.dispatchEvent(new StorageEvent('storage', { key: 'gs_access_token' }))
    expect(auth.isLoggedIn).toBe(false)
    expect(auth.user).toBeNull()
    expect(auth.accessToken).toBeNull()
    await flushPromises()
    expect(session.onSessionCleared).toHaveBeenCalledTimes(1)
  })

  it('ignora otras claves', () => {
    seedSession()
    const auth = useAuthStore()
    localStorage.setItem('gs_access_token', 'tab2-access')
    window.dispatchEvent(new StorageEvent('storage', { key: 'gs_consent' }))
    expect(auth.accessToken).toBe('old-access')
  })
})

describe('logout', () => {
  it('limpia el dispositivo antes de llamar a /auth/logout/', async () => {
    seedSession()
    const order: string[] = []
    session.beforeLogout.mockImplementationOnce(async () => {
      order.push('cleanup')
    })
    stubApi({
      other: (url) => {
        order.push(url.endsWith('/auth/logout/') ? 'logout' : url)
        return new Response(null, { status: 204 })
      },
    })
    const auth = useAuthStore()
    await auth.logout()
    expect(order).toEqual(['cleanup', 'logout'])
    expect(auth.isLoggedIn).toBe(false)
    // El cierre normal no repite la limpieza de cierre forzado.
    expect(session.onSessionCleared).not.toHaveBeenCalled()
  })

  it('un fallo en la limpieza no bloquea el logout', async () => {
    seedSession()
    session.beforeLogout.mockImplementationOnce(async () => {
      throw new Error('boom')
    })
    const fn = stubApi({ other: () => new Response(null, { status: 204 }) })
    const auth = useAuthStore()
    await auth.logout()
    expect(calls(fn, '/auth/logout/')).toHaveLength(1)
    expect(auth.isLoggedIn).toBe(false)
    expect(localStorage.getItem('gs_access_token')).toBeNull()
  })

  it('una limpieza colgada se corta a los 3 s', async () => {
    vi.useFakeTimers()
    try {
      seedSession()
      session.beforeLogout.mockImplementationOnce(() => new Promise<void>(() => {}))
      const fn = stubApi({ other: () => new Response(null, { status: 204 }) })
      const auth = useAuthStore()
      const done = auth.logout()
      await vi.advanceTimersByTimeAsync(3000)
      await done
      expect(calls(fn, '/auth/logout/')).toHaveLength(1)
      expect(auth.isLoggedIn).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('la demo no limpia nada del dispositivo', async () => {
    const auth = useAuthStore()
    auth.loginDemo()
    await auth.logout()
    expect(session.beforeLogout).not.toHaveBeenCalled()
  })
})
