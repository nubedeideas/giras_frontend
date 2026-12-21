import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { PENDING_KEY } from '@/utils/googleOAuth'
import { peekPlanIntent, savePlanIntent } from '@/utils/planIntent'
import { useAuthStore } from './auth'
import { useGoogleStore } from './google'
import { useToursStore } from './tours'
import { useChangeNoticesStore } from './changeNotices'
import type { Tour } from '@/types'

const STATUS = {
  connected: true,
  account_email: 'a@b.es',
  granted_scopes: [],
  features: { calendar: true, contacts: true, sheets: false },
  connected_at: null,
}

const redirectTo = vi.hoisted(() => vi.fn())
vi.mock('@/utils/navigation', () => ({ redirectTo }))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  setActivePinia(createPinia())
  redirectTo.mockReset()
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-123')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('estado de Google al cambiar de sesión', () => {
  it('logout borra el estado de Google', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    useGoogleStore().setStatus(STATUS)
    localStorage.setItem('gs_access_token', 'a')
    const auth = useAuthStore()
    auth.accessToken = 'a'
    await auth.logout()
    expect(useGoogleStore().status).toBeNull()
    vi.unstubAllGlobals()
  })

  it('logout reinicia las giras y la gira activa (incluida la de soporte)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    const tours = useToursStore()
    tours.tours = [{ id: 7, uuid: 'X', viaStaff: true } as Tour]
    tours.setActiveTour(7)
    tours.accessNotice = 'errors.tm_only'
    const auth = useAuthStore()
    auth.accessToken = 'a'
    await auth.logout()
    expect(tours.tours).toEqual([])
    expect(tours.activeTourId).toBeNull()
    expect(tours.accessNotice).toBeNull()
    vi.unstubAllGlobals()
  })

  it('logout reinicia los avisos de cambios (listados y detalles)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    const notices = useChangeNoticesStore()
    notices.reset('T1')
    notices.items = [{ uuid: 'C1' } as (typeof notices.items)[number]]
    notices.loaded = true
    const auth = useAuthStore()
    auth.accessToken = 'a'
    await auth.logout()
    expect(notices.tourUuid).toBeNull()
    expect(notices.items).toEqual([])
    expect(notices.loaded).toBe(false)
    expect(notices.details.size).toBe(0)
    vi.unstubAllGlobals()
  })

  it('loginDemo borra el estado y load() da todo a false sin llamar a la API', async () => {
    const fn = vi.fn()
    vi.stubGlobal('fetch', fn)
    useGoogleStore().setStatus(STATUS)
    useAuthStore().loginDemo()
    expect(useGoogleStore().status).toBeNull()
    await useGoogleStore().load()
    expect(useGoogleStore().status?.features.calendar).toBe(false)
    expect(fn).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})

describe('startGoogleLogin', () => {
  it('pide solo identidad, con select_account y state guardado como login', () => {
    useAuthStore().startGoogleLogin()
    expect(redirectTo).toHaveBeenCalledTimes(1)
    const url = new URL(redirectTo.mock.calls[0][0] as string)
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    const p = url.searchParams
    expect(p.get('scope')).toBe('openid email profile')
    expect(p.get('prompt')).toBe('select_account')
    expect(p.has('access_type')).toBe(false)
    expect(p.get('client_id')).toBe('client-123')
    expect(p.get('redirect_uri')).toBe(`${window.location.origin}/auth/callback`)
    expect(url.search).not.toMatch(/calendar|contacts/)

    const state = p.get('state')
    expect(state).toMatch(/^login\./)
    const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null')
    expect(pending).toMatchObject({ kind: 'login', state })
    expect(typeof pending.createdAt).toBe('number')
  })

  it('cada login genera un state distinto', () => {
    const auth = useAuthStore()
    auth.startGoogleLogin()
    auth.startGoogleLogin()
    const s1 = new URL(redirectTo.mock.calls[0][0] as string).searchParams.get('state')
    const s2 = new URL(redirectTo.mock.calls[1][0] as string).searchParams.get('state')
    expect(s1).not.toBe(s2)
  })
})

describe('intención de plan y errorCode (F7)', () => {
  it('logout borra la intención de plan', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    savePlanIntent('premium')
    const auth = useAuthStore()
    auth.accessToken = 'a'
    await auth.logout()
    expect(peekPlanIntent()).toBeNull()
    vi.unstubAllGlobals()
  })

  it('access_pending fija errorCode; el siguiente intento lo limpia', async () => {
    const responses = [
      new Response(JSON.stringify({ error: 'access_pending' }), { status: 403 }),
      new Response(JSON.stringify({ message: 'ok' }), { status: 200 }),
    ]
    vi.stubGlobal('fetch', vi.fn(async () => responses.shift()!))
    const auth = useAuthStore()
    await expect(auth.requestMagicLink('x@y.z')).rejects.toThrow()
    expect(auth.errorCode).toBe('access_pending')
    await auth.requestMagicLink('x@y.z')
    expect(auth.errorCode).toBeNull()
    vi.unstubAllGlobals()
  })

  it('otro error deja errorCode a null', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'x' }), { status: 400 }))
    )
    const auth = useAuthStore()
    await expect(auth.verifyMagicLink('t')).rejects.toThrow()
    expect(auth.errorCode).toBeNull()
    vi.unstubAllGlobals()
  })
})

describe('app_access (acceso solo TM)', () => {
  const ME = { uuid: 'u1', email: 'crew@x.es', is_superuser: false }

  function stubMe(body: Record<string, unknown>) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }))
    )
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fetchMe con app_access crew_only marca isCrewOnly', async () => {
    localStorage.setItem('gs_access_token', 'a')
    stubMe({ ...ME, app_access: 'crew_only' })
    const auth = useAuthStore()
    await auth.fetchMe()
    expect(auth.isCrewOnly).toBe(true)
  })

  it.each([['full'], [undefined]])('app_access %s (o ausente) no es crew-only', async (v) => {
    localStorage.setItem('gs_access_token', 'a')
    stubMe(v === undefined ? ME : { ...ME, app_access: v })
    const auth = useAuthStore()
    await auth.fetchMe()
    expect(auth.user?.email).toBe('crew@x.es')
    expect(auth.isCrewOnly).toBe(false)
  })

  it('loginWithGoogle toma app_access de la respuesta del login', async () => {
    stubMe({
      access_token: 'a',
      refresh_token: 'r',
      expires_in: 3600,
      user: { ...ME, app_access: 'crew_only' },
    })
    const auth = useAuthStore()
    await auth.loginWithGoogle('code', 'https://giras.pro/auth/callback')
    expect(auth.isCrewOnly).toBe(true)
  })

  it.each([
    ['email_not_verified', 'Google no ha verificado tu email'],
    ['account_conflict', 'No se ha podido crear tu cuenta con este email'],
    ['otro_error', 'Error al autenticar con Google'],
  ])('loginWithGoogle con 400 %s muestra su mensaje', async (code, text) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: code, message: 'x' }), { status: 400 }))
    )
    const auth = useAuthStore()
    await expect(auth.loginWithGoogle('c', 'https://giras.pro/auth/callback')).rejects.toThrow()
    expect(auth.error).toContain(text)
    expect(auth.errorCode).toBeNull()
  })

  it('la demo es full', () => {
    const auth = useAuthStore()
    auth.loginDemo()
    expect(auth.user?.app_access).toBe('full')
    expect(auth.isCrewOnly).toBe(false)
  })
})

describe('eventos de GTM (login y logout)', () => {
  it('loginDemo empuja login con un user_id opaco y logout borra user_id sin evento', async () => {
    window.dataLayer = []
    const auth = useAuthStore()
    auth.loginDemo()
    expect(window.dataLayer).toEqual([{ event: 'login', method: 'demo', user_id: 'demo-user' }])
    await auth.logout()
    expect(window.dataLayer[1]).toEqual({ user_id: undefined })
    expect(window.dataLayer).toHaveLength(2)
  })

  it('logout sin sesión no toca el dataLayer', async () => {
    window.dataLayer = []
    await useAuthStore().logout()
    expect(window.dataLayer).toEqual([])
  })
})

describe('evento login de google y enlace mágico (landing ligera, §6.5)', () => {
  const UUID = '0b1f8a52-3c4d-4e5f-8a9b-1c2d3e4f5a6b'
  const LOGIN = {
    access_token: 'access-1',
    refresh_token: 'refresh-1',
    expires_in: 3600,
    user: { uuid: UUID, email: 'tm@giras.pro', full_name: 'Tour Manager', app_access: 'full' },
  }

  function stubByUrl() {
    const fn = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/google/') || url.endsWith('/auth/magic-link/verify/')) {
        return new Response(JSON.stringify(LOGIN), { status: 200 })
      }
      if (url.endsWith('/auth/logout/')) return new Response(null, { status: 204 })
      return new Response(JSON.stringify({ error: 'unexpected' }), { status: 500 })
    })
    vi.stubGlobal('fetch', fn)
    return fn
  }

  beforeEach(() => {
    window.dataLayer = []
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loginWithGoogle OK empuja login google con el uuid y sin email', async () => {
    stubByUrl()
    await useAuthStore().loginWithGoogle('code', 'https://giras.pro/auth/callback')
    expect(window.dataLayer).toEqual([{ event: 'login', method: 'google', user_id: UUID }])
    expect(JSON.stringify(window.dataLayer)).not.toContain('tm@giras.pro')
    expect(JSON.stringify(window.dataLayer)).not.toContain('access-1')
  })

  it('verifyMagicLink OK empuja login magic_link (store en frío con import())', async () => {
    stubByUrl()
    // F1 carga la store con import() dinámico: el evento no puede cambiar por eso. Tras
    // resetModules el import() evalúa de nuevo la store y sus dependencias (analytics, i18n,
    // stores de la app), como la primera carga perezosa en el navegador; no es la instancia del
    // import estático de este archivo.
    vi.resetModules()
    const { useAuthStore: lazyUseAuthStore } = await import('@/stores/auth')
    expect(lazyUseAuthStore).not.toBe(useAuthStore)
    const auth = lazyUseAuthStore()
    await auth.verifyMagicLink('magic-token')
    expect(auth.isLoggedIn).toBe(true)
    expect(window.dataLayer).toEqual([{ event: 'login', method: 'magic_link', user_id: UUID }])
    expect(JSON.stringify(window.dataLayer)).not.toMatch(/tm@giras\.pro|magic-token/)
  })

  it('un login fallido no empuja nada', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'invalid' }), { status: 400 }))
    )
    await expect(useAuthStore().loginWithGoogle('bad', 'https://giras.pro/auth/callback')).rejects
      .toThrow()
    expect(window.dataLayer).toEqual([])
  })

  it('logout tras login empuja user_id undefined sin evento', async () => {
    stubByUrl()
    const auth = useAuthStore()
    await auth.loginWithGoogle('code', 'https://giras.pro/auth/callback')
    await auth.logout()
    expect(window.dataLayer).toEqual([
      { event: 'login', method: 'google', user_id: UUID },
      { user_id: undefined },
    ])
  })
})
