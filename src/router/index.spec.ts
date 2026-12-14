import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { routes, setupRouterGuards } from './index'
import { peekPlanIntent } from '@/utils/planIntent'

const fetchMe = vi.hoisted(() => vi.fn())
const useAuthStore = vi.hoisted(() =>
  vi.fn(() => ({
    accessToken: 'access',
    user: null,
    isDemoMode: false,
    isLoggedIn: false,
    fetchMe,
  }))
)
vi.mock('@/stores/auth', () => ({ useAuthStore }))

const TOKEN = `${'a'.repeat(32)}-1.${'b'.repeat(43)}`

function makeRouter() {
  // Componentes vacíos: aquí solo importan los guards.
  const stubbed = routes.map((r) => ({
    ...r,
    component: { template: '<div />' },
    children: r.children?.map((c) => ({ ...c, component: { template: '<div />' } })),
  }))
  const router = createRouter({ history: createMemoryHistory(), routes: stubbed as typeof routes })
  setupRouterGuards(router)
  return router
}

// El page_view se empuja tras el render y el setTimeout(0) de unhead (ver router/index.ts).
const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0))
  await new Promise((resolve) => setTimeout(resolve, 0))
}
const pageViews = () =>
  window.dataLayer.filter((e) => (e as { event?: string }).event === 'page_view') as Array<{
    page_path: string
    page_title: string
  }>

beforeEach(() => {
  setActivePinia(createPinia())
  fetchMe.mockReset()
  useAuthStore.mockClear()
  window.dataLayer = []
})

describe('router guards', () => {
  it('la ruta del crew no toca la sesión ni empuja page_view', async () => {
    const router = makeRouter()
    await router.push(`/crew/${TOKEN}`)
    expect(router.currentRoute.value.name).toBe('crew-portal')
    expect(useAuthStore).not.toHaveBeenCalled()
    expect(fetchMe).not.toHaveBeenCalled()
    expect(JSON.stringify(window.dataLayer)).not.toContain(TOKEN)
    expect(window.dataLayer.some((e) => (e as { event?: string }).event === 'page_view')).toBe(
      false
    )
  })

  it('/w/<token> (enlace de Wallet) resuelve crew-wallet sin tocar la sesión ni GTM', async () => {
    const router = makeRouter()
    await router.push(`/w/${TOKEN}`)
    expect(router.currentRoute.value.name).toBe('crew-wallet')
    expect(router.currentRoute.value.meta.crew).toBe(true)
    expect(useAuthStore).not.toHaveBeenCalled()
    expect(fetchMe).not.toHaveBeenCalled()
    expect(JSON.stringify(window.dataLayer)).not.toContain(TOKEN)
  })

  it.each(['/w/', '/w', '/w/abc/extra'])(
    '%s va a la vista de Wallet (enlace no válido) sin tocar la sesión',
    async (path) => {
      const router = makeRouter()
      await router.push(path)
      expect(router.currentRoute.value.meta.crew).toBe(true)
      expect(String(router.currentRoute.value.name)).toMatch(/^crew-wallet/)
      expect(fetchMe).not.toHaveBeenCalled()
      expect(window.dataLayer).toEqual([])
    }
  )

  it.each(['/crew/', '/crew', '/crew/abc/extra'])(
    '%s va a la vista del crew sin tocar la sesión',
    async (path) => {
      const router = makeRouter()
      await router.push(path)
      expect(router.currentRoute.value.meta.crew).toBe(true)
      expect(fetchMe).not.toHaveBeenCalled()
      expect(window.dataLayer).toEqual([])
    }
  )

  it('las demás rutas siguen validando la sesión y empujando page_view', async () => {
    const router = makeRouter()
    await router.push('/soporte')
    await settle()
    expect(fetchMe).toHaveBeenCalled()
    expect(window.dataLayer.some((e) => (e as { event?: string }).event === 'page_view')).toBe(
      true
    )
  })

  it('el page_view del callback de OAuth no incluye code ni state', async () => {
    const router = makeRouter()
    await router.push('/auth/callback?code=SECRET_CODE&state=SECRET_STATE&scope=openid')
    await settle()
    const views = window.dataLayer.filter((e) => (e as { event?: string }).event === 'page_view')
    expect(views).toHaveLength(1)
    expect((views[0] as { page_path: string }).page_path).toBe('/auth/callback')
    expect(JSON.stringify(window.dataLayer)).not.toMatch(/SECRET_CODE|SECRET_STATE/)
  })

  it('el page_view del enlace mágico no incluye el token (también vía /auth/verify)', async () => {
    const router = makeRouter()
    await router.push('/auth/verify?token=SECRET_TOKEN')
    await settle()
    const views = window.dataLayer.filter((e) => (e as { event?: string }).event === 'page_view')
    expect(views).toHaveLength(1)
    expect((views[0] as { page_path: string }).page_path).toBe('/auth/verify')
    expect(JSON.stringify(window.dataLayer)).not.toMatch(/SECRET_TOKEN/)
  })

  it('page_path conserva utm_* y gclid y quita el resto de la query', async () => {
    const router = makeRouter()
    await router.push(
      '/tour-managers?utm_source=ig&email=a%40b.es&session_id=S1&gtm_debug=1&gclid=G1&token=T'
    )
    await settle()
    expect(pageViews()).toHaveLength(1)
    expect(pageViews()[0].page_path).toBe('/tour-managers?utm_source=ig&gclid=G1')
  })

  it('un page_view por navegación: ni la ruta repetida ni el cambio de #ancla duplican', async () => {
    const router = makeRouter()
    await router.push('/tour-managers')
    await router.push('/tour-managers')
    await router.push('/tour-managers#prueba')
    await settle()
    expect(pageViews()).toHaveLength(1)
    await router.push('/soporte')
    await settle()
    expect(pageViews().map((v) => v.page_path)).toEqual(['/tour-managers', '/soporte'])
  })

  it('page_title es el título de la página nueva (lo pone la vista al montar)', async () => {
    document.title = 'Anterior'
    const router = makeRouter()
    router.beforeResolve((to) => {
      // Simula unhead: el título cambia en un setTimeout(0) programado durante el montaje.
      void Promise.resolve().then(() => setTimeout(() => (document.title = `T ${to.path}`), 0))
    })
    await router.push('/soporte')
    await settle()
    expect(pageViews()[0].page_title).toBe('T /soporte')
  })

  it('las demás rutas conservan la query en page_path', async () => {
    const router = makeRouter()
    await router.push('/soporte?utm_source=x')
    await settle()
    const views = window.dataLayer.filter((e) => (e as { event?: string }).event === 'page_view')
    expect((views[0] as { page_path: string }).page_path).toBe('/soporte?utm_source=x')
  })

  it('una URL pública inexistente resuelve la página 404 (not-found)', async () => {
    const router = makeRouter()
    await router.push('/no-existe/de-verdad')
    expect(router.currentRoute.value.name).toBe('not-found')
  })

  it('los enlaces antiguos tours/... redirigen (a /login sin sesión)', async () => {
    const router = makeRouter()
    await router.push('/tours/abc/activities/def')
    expect(router.currentRoute.value.path).toBe('/login')
  })

  it('/home carga DashboardView', async () => {
    const home = routes.flatMap((r) => r.children ?? []).find((c) => c.name === 'home')
    expect(home?.path).toBe('home')
    const loaded = await (home!.component as () => Promise<{ default: unknown }>)()
    const view = await import('@/views/DashboardView.vue')
    expect(loaded.default).toBe(view.default)
  })

  it('con sesión, /login redirige a /home', async () => {
    const original = useAuthStore.getMockImplementation()!
    useAuthStore.mockImplementation(() => ({
      accessToken: 'access',
      user: { email: 'me@x.es' } as never,
      isDemoMode: false,
      isLoggedIn: true,
      fetchMe,
    }))
    try {
      const router = makeRouter()
      await router.push('/login')
      expect(router.currentRoute.value.path).toBe('/home')
    } finally {
      useAuthStore.mockImplementation(original)
    }
  })
})

describe('ruta tour-import (F1)', () => {
  it('existe bajo AppLayout, requiere sesión y resuelve el uuid del job', () => {
    const router = makeRouter()
    const r = router.resolve('/tour/import/J1')
    expect(r.name).toBe('tour-import')
    expect(r.params.jobUuid).toBe('J1')
    expect(r.matched.some((m) => m.meta.requiresAuth)).toBe(true)
  })
})

describe('enlace mágico', () => {
  it('/auth/verify (enlace del email) resuelve la misma vista que /auth/magic-link', () => {
    const router = makeRouter()
    const r = router.resolve('/auth/verify?token=abc')
    expect(r.name).toBe('auth-magic-link')
    expect(r.query.token).toBe('abc')
  })
})

describe('rutas del day sheet', () => {
  it('/crew/<token>/dia/<fecha> resuelve crew-day sin tocar la sesión ni GTM', async () => {
    const router = makeRouter()
    await router.push(`/crew/${TOKEN}/dia/2026-12-04`)
    expect(router.currentRoute.value.name).toBe('crew-day')
    expect(router.currentRoute.value.params).toEqual({ token: TOKEN, date: '2026-12-04' })
    expect(useAuthStore).not.toHaveBeenCalled()
    expect(fetchMe).not.toHaveBeenCalled()
    expect(window.dataLayer).toEqual([])
  })

  it('/crew/<token>/dia/hoy cae en crew-portal-invalid', () => {
    expect(makeRouter().resolve(`/crew/${TOKEN}/dia/hoy`).name).toBe('crew-portal-invalid')
  })

  it('/tours/<uuid>/day-sheet/<fecha> resuelve tour-day-sheet; sin sesión, /login', async () => {
    const router = makeRouter()
    const r = router.resolve('/tours/T1/day-sheet/2026-12-04')
    expect(r.name).toBe('tour-day-sheet')
    expect(r.params).toEqual({ tourUuid: 'T1', date: '2026-12-04' })
    expect(r.meta.requiresAuth).toBe(true)
    await router.push('/tours/T1/day-sheet/2026-12-04')
    expect(router.currentRoute.value.path).toBe('/login')
  })

  it('con sesión, tour-day-sheet se queda en la vista (ya no redirige a /home)', async () => {
    const original = useAuthStore.getMockImplementation()!
    useAuthStore.mockImplementation(() => ({
      accessToken: 'access',
      user: { email: 'me@x.es' } as never,
      isDemoMode: false,
      isLoggedIn: true,
      fetchMe,
    }))
    try {
      const router = makeRouter()
      await router.push('/tours/T1/day-sheet/2026-12-04')
      expect(router.currentRoute.value.name).toBe('tour-day-sheet')
      // Los demás enlaces antiguos de /tours/ siguen yendo a /home.
      await router.push('/tours/T1/activities/x')
      expect(router.currentRoute.value.path).toBe('/home')
    } finally {
      useAuthStore.mockImplementation(original)
    }
  })

  it('las dos rutas cargan DaySheetView', async () => {
    const view = await import('@/views/DaySheetView.vue')
    for (const name of ['crew-day', 'tour-day-sheet']) {
      const route = routes.find((r) => r.name === name)
      const loaded = await (route!.component as () => Promise<{ default: unknown }>)()
      expect(loaded.default).toBe(view.default)
    }
  })
})

describe('intención de plan desde la landing (F7)', () => {
  function withAuth(state: { isLoggedIn: boolean; isDemoMode?: boolean }) {
    const original = useAuthStore.getMockImplementation()!
    useAuthStore.mockImplementation(() => ({
      accessToken: 'access',
      user: state.isLoggedIn ? ({ email: 'me@x.es' } as never) : null,
      isDemoMode: state.isDemoMode ?? false,
      isLoggedIn: state.isLoggedIn,
      fetchMe,
    }))
    return () => useAuthStore.mockImplementation(original)
  }

  beforeEach(() => {
    localStorage.clear()
  })

  it('sin sesión: guarda el plan y deja /login sin query', async () => {
    const restore = withAuth({ isLoggedIn: false })
    try {
      const router = makeRouter()
      await router.push('/login?plan=premium')
      expect(router.currentRoute.value.fullPath).toBe('/login')
      expect(peekPlanIntent()).toBe('premium')
      const views = window.dataLayer.filter((e) => (e as { event?: string }).event === 'page_view')
      expect(JSON.stringify(views)).not.toContain('plan=')
    } finally {
      restore()
    }
  })

  it('con sesión: guarda el plan y va a /home', async () => {
    const restore = withAuth({ isLoggedIn: true })
    try {
      const router = makeRouter()
      await router.push('/login?plan=starter')
      expect(router.currentRoute.value.fullPath).toBe('/home')
      expect(peekPlanIntent()).toBe('starter')
    } finally {
      restore()
    }
  })

  it.each(['/login?plan=foo', '/login?plan=free', '/login?plan=a&plan=b', '/login?plan='])(
    '%s no guarda nada y limpia la URL',
    async (path) => {
      const restore = withAuth({ isLoggedIn: false })
      try {
        const router = makeRouter()
        await router.push(path)
        expect(router.currentRoute.value.fullPath).toBe('/login')
        expect(peekPlanIntent()).toBeNull()
      } finally {
        restore()
      }
    }
  )

  it('en modo demo no guarda la intención', async () => {
    const restore = withAuth({ isLoggedIn: true, isDemoMode: true })
    try {
      const router = makeRouter()
      await router.push('/login?plan=premium')
      expect(router.currentRoute.value.fullPath).toBe('/home')
      expect(peekPlanIntent()).toBeNull()
    } finally {
      restore()
    }
  })
})

describe('acceso solo TM: cuentas crew-only', () => {
  function withAuth(state: { appAccess?: 'full' | 'crew_only'; isLoggedIn?: boolean }) {
    const original = useAuthStore.getMockImplementation()!
    const loggedIn = state.isLoggedIn ?? true
    useAuthStore.mockImplementation(() => ({
      accessToken: 'access',
      user: loggedIn ? ({ email: 'me@x.es', app_access: state.appAccess } as never) : null,
      isDemoMode: false,
      isLoggedIn: loggedIn,
      isCrewOnly: state.appAccess === 'crew_only',
      fetchMe,
    }))
    return () => useAuthStore.mockImplementation(original)
  }

  it.each(['/home', '/events', '/tour', '/settings', '/admin', '/tours/T1/day-sheet/2026-12-04'])(
    'crew-only: %s redirige a /crew-access',
    async (path) => {
      const restore = withAuth({ appAccess: 'crew_only' })
      try {
        const router = makeRouter()
        await router.push(path)
        expect(router.currentRoute.value.name).toBe('crew-access')
      } finally {
        restore()
      }
    }
  )

  it('crew-only: login y landing acaban en /crew-access (vía /home)', async () => {
    const restore = withAuth({ appAccess: 'crew_only' })
    try {
      const router = makeRouter()
      await router.push('/login')
      expect(router.currentRoute.value.path).toBe('/crew-access')
      await router.push('/')
      expect(router.currentRoute.value.path).toBe('/crew-access')
    } finally {
      restore()
    }
  })

  it('crew-only: las páginas públicas siguen abiertas', async () => {
    const restore = withAuth({ appAccess: 'crew_only' })
    try {
      const router = makeRouter()
      await router.push('/soporte')
      expect(router.currentRoute.value.name).toBe('support')
    } finally {
      restore()
    }
  })

  it('crew-only: /crew/:token no llama a fetchMe ni a la guarda de sesión', async () => {
    const restore = withAuth({ appAccess: 'crew_only' })
    try {
      const router = makeRouter()
      await router.push(`/crew/${TOKEN}`)
      expect(router.currentRoute.value.name).toBe('crew-portal')
      expect(fetchMe).not.toHaveBeenCalled()
      expect(useAuthStore).not.toHaveBeenCalled()
    } finally {
      restore()
    }
  })

  it.each([['full' as const], [undefined]])(
    'app_access %s: /crew-access redirige a /home y /home se queda',
    async (appAccess) => {
      const restore = withAuth({ appAccess })
      try {
        const router = makeRouter()
        await router.push('/crew-access')
        expect(router.currentRoute.value.path).toBe('/home')
        await router.push('/events')
        expect(router.currentRoute.value.path).toBe('/events')
      } finally {
        restore()
      }
    }
  )

  it('sin sesión, /crew-access va a /login', async () => {
    const restore = withAuth({ isLoggedIn: false })
    try {
      const router = makeRouter()
      await router.push('/crew-access')
      expect(router.currentRoute.value.path).toBe('/login')
    } finally {
      restore()
    }
  })

  it('/crew-access carga CrewAccessView fuera de AppLayout', async () => {
    const route = routes.find((r) => r.name === 'crew-access')
    expect(route?.path).toBe('/crew-access')
    expect(route?.meta).toEqual({ requiresAuth: true, crewOnly: true })
    const loaded = await (route!.component as () => Promise<{ default: unknown }>)()
    const view = await import('@/views/CrewAccessView.vue')
    expect(loaded.default).toBe(view.default)
  })
})
