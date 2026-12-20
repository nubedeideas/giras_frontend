import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { routes, setupRouterGuards } from './index'
import { includedRoutesFor } from '@/prerenderRoutes'
import { peekPlanIntent } from '@/utils/planIntent'
import { TOKEN_KEY as SESSION_TOKEN_KEY } from '@/utils/sessionKeys'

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
// El mock también cubre el import() dinámico de la guarda. Como `defineStore`, la primera llamada
// registra el estado `auth` en la pinia activa: la guarda (`authStoreActive()`) reconoce así una
// store ya instanciada en esta sesión de la SPA, aunque no haya token (modo demo).
vi.mock('@/stores/auth', async () => {
  const { getActivePinia } = await import('pinia')
  return {
    useAuthStore: () => {
      const pinia = getActivePinia()
      if (pinia && pinia.state.value.auth === undefined) pinia.state.value.auth = {}
      return useAuthStore()
    },
  }
})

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

beforeEach(async () => {
  // Drena los page_view diferidos (nextTick + setTimeout) de la navegación del test anterior.
  await settle()
  setActivePinia(createPinia())
  fetchMe.mockReset()
  useAuthStore.mockClear()
  window.dataLayer = []
  // Sin sesión guardada por defecto: la guarda solo carga la store con token, store viva o ruta
  // con sesión.
  localStorage.clear()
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
    // Desde F1 la validación solo ocurre con sesión guardada.
    localStorage.setItem(SESSION_TOKEN_KEY, 'x')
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
  }, 15000)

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

describe('rutas del blog', () => {
  it('/blog y un artículo publicado resuelven sus rutas; un slug inexistente o un borrador, la 404', () => {
    const router = makeRouter()
    expect(router.resolve('/blog').name).toBe('blog')
    expect(router.resolve('/blog/primer-articulo').name).toBe('blog-post-primer-articulo')
    expect(router.resolve('/blog/segundo-articulo').name).toBe('blog-post-segundo-articulo')
    expect(router.resolve('/blog/no-existe').name).toBe('not-found')
    expect(router.resolve('/blog/borrador').name).toBe('not-found')
  })

  it('/blog/autor/eddy resuelve la página del autor (antes del comodín); un autor sin página, la 404', () => {
    const router = makeRouter()
    const eddy = router.resolve('/blog/autor/eddy')
    expect(eddy.name).toBe('blog-author-eddy')
    expect(eddy.matched[0].props.default).toEqual({ authorKey: 'eddy' })
    expect(router.resolve('/blog/autor/giras').name).toBe('not-found')
    expect(router.resolve('/blog/autor').name).toBe('not-found')
  })

  it('la página del autor se prerenderiza (includedRoutesFor con las rutas del router)', () => {
    const paths = routes.map((r) => r.path)
    expect(paths.indexOf('/blog/autor/eddy')).toBeLessThan(paths.indexOf('/:pathMatch(.*)*'))
    expect(includedRoutesFor(paths)).toContain('/blog/autor/eddy')
  })

  it('las rutas del blog son públicas y cargan los textos `pages`', () => {
    const router = makeRouter()
    for (const path of ['/blog', '/blog/primer-articulo', '/blog/autor/eddy']) {
      expect(router.resolve(path).meta).toMatchObject({ public: true, messages: ['pages'] })
    }
  })

  it('con sesión, /blog no redirige a /home', async () => {
    localStorage.setItem(SESSION_TOKEN_KEY, 'x')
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
      await router.push('/blog')
      expect(router.currentRoute.value.path).toBe('/blog')
      await router.push('/blog/primer-articulo')
      expect(router.currentRoute.value.name).toBe('blog-post-primer-articulo')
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

describe('enlace de acción del TM (conector C2)', () => {
  const ACTION_TOKEN = 'Abc_def-123456789012345678901234'

  it('/tours/acciones/<token> resuelve la vista sin sesión, sin fetchMe ni page_view', async () => {
    const router = makeRouter()
    await router.push(`/tours/acciones/${ACTION_TOKEN}`)
    await settle()
    expect(router.currentRoute.value.name).toBe('tm-action-link')
    expect(router.currentRoute.value.meta.tokenLink).toBe(true)
    expect(router.currentRoute.value.meta.requiresAuth).toBeUndefined()
    expect(fetchMe).not.toHaveBeenCalled()
    expect(pageViews()).toEqual([])
    expect(JSON.stringify(window.dataLayer)).not.toContain(ACTION_TOKEN)
  })

  it('con sesión guardada carga la store (fetchMe) y no redirige ni manda page_view', async () => {
    localStorage.setItem(SESSION_TOKEN_KEY, 'access')
    const router = makeRouter()
    await router.push(`/tours/acciones/${ACTION_TOKEN}`)
    await settle()
    expect(router.currentRoute.value.name).toBe('tm-action-link')
    expect(fetchMe).toHaveBeenCalled()
    expect(pageViews()).toEqual([])
  })

  it('va antes del catch-all de /tours/ y no se prerenderiza', () => {
    const router = makeRouter()
    expect(router.resolve(`/tours/acciones/${ACTION_TOKEN}`).name).toBe('tm-action-link')
    expect(router.resolve('/tours/abc/notifications').name).not.toBe('tm-action-link')
    expect(includedRoutesFor(routes.map((r) => r.path))).not.toContain('/tours/acciones/:token')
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

// ─── Sesión realista (spec 2026-12-14-landing-ligera, §6.4 y §6.5) ──────────────────────────
// A diferencia del mock por defecto (siempre con `accessToken`), aquí la store se comporta como
// la real: el token sale de localStorage, `isLoggedIn` arranca como `!!token` y `fetchMe` rellena
// el usuario o limpia la sesión. Los casos fijan el comportamiento de hoy para que F1 (la store
// fuera del entry, cargada solo con sesión guardada) no lo cambie.

const TOKEN_KEY = 'gs_access_token'
const FULL_USER = { uuid: 'u-full', email: 'tm@x.es', is_superuser: false, app_access: 'full' }
const SUPER_USER = { ...FULL_USER, uuid: 'u-super', is_superuser: true }
const CREW_USER = { ...FULL_USER, uuid: 'u-crew', app_access: 'crew_only' }
const DEMO_USER = {
  uuid: 'demo-user',
  email: 'demo@giras.pro',
  is_superuser: false,
  app_access: 'full',
}

type FakeUser = typeof FULL_USER
interface FakeStore {
  accessToken: string | null
  user: FakeUser | null
  isDemoMode: boolean
  isLoggedIn: boolean
  readonly isCrewOnly: boolean
  fetchMe: typeof fetchMe
}

/**
 * `me`: lo que devuelve `/auth/me/` (un usuario, o `null` = 401 y sesión limpiada). `demo`: store
 * ya instanciada en modo demo (sin token), con su estado registrado en pinia como hace
 * `defineStore`, para que la guarda de F1 (`authStoreActive()`) la detecte.
 */
function fakeSession(opts: { token?: boolean; me?: FakeUser | null; demo?: boolean } = {}) {
  if (opts.token) localStorage.setItem(TOKEN_KEY, 'x')
  const stored = localStorage.getItem(TOKEN_KEY)
  const store: FakeStore = {
    accessToken: stored,
    user: opts.demo ? DEMO_USER : null,
    isDemoMode: Boolean(opts.demo),
    isLoggedIn: Boolean(stored) || Boolean(opts.demo),
    get isCrewOnly() {
      return this.user?.app_access === 'crew_only'
    },
    fetchMe,
  }
  fetchMe.mockImplementation(async () => {
    if (!store.accessToken || store.isDemoMode) return store.isDemoMode
    if (!opts.me) {
      store.user = null
      store.accessToken = null
      store.isLoggedIn = false
      localStorage.removeItem(TOKEN_KEY)
      return false
    }
    store.user = opts.me
    return true
  })
  if (opts.demo) {
    const pinia = createPinia()
    pinia.state.value.auth = { isDemoMode: true, isLoggedIn: true, user: DEMO_USER }
    setActivePinia(pinia)
  }
  useAuthStore.mockImplementation(() => store as never)
  return store
}

describe('guardas con sesión realista (landing ligera, §6.4)', () => {
  const original = useAuthStore.getMockImplementation()!

  beforeEach(async () => {
    // Los page_view pendientes de tests anteriores (sin `settle`) no pueden caer en este.
    await settle()
    window.dataLayer = []
    localStorage.clear()
  })

  afterEach(async () => {
    await settle()
    useAuthStore.mockImplementation(original)
    localStorage.clear()
  })

  it.each([
    ['/', 'landing'],
    ['/tour-managers', 'tour-managers'],
    ['/soporte', 'support'],
    ['/terms', 'terms'],
    ['/privacy', 'privacy'],
    ['/no-existe', 'not-found'],
  ])('anónimo: %s resuelve %s sin store, sin fetchMe y con un page_view', async (path, name) => {
    fakeSession()
    const router = makeRouter()
    await router.push(path)
    await settle()
    expect(router.currentRoute.value.name).toBe(name)
    expect(router.currentRoute.value.fullPath).toBe(path)
    expect(useAuthStore).not.toHaveBeenCalled()
    expect(fetchMe).not.toHaveBeenCalled()
    expect(pageViews().map((v) => v.page_path)).toEqual([path])
  })

  it.each(['/home', '/events', '/admin', '/crew-access', '/tours/X/day-sheet/2026-12-04'])(
    'anónimo: %s acaba en /login',
    async (path) => {
      fakeSession()
      const router = makeRouter()
      await router.push(path)
      expect(router.currentRoute.value.fullPath).toBe('/login')
      expect(fetchMe).not.toHaveBeenCalled()
    }
  )

  it.each(['/', '/login'])(
    'token guardado y fetchMe OK: %s redirige a /home con un solo fetchMe',
    async (path) => {
      fakeSession({ token: true, me: FULL_USER })
      const router = makeRouter()
      await router.push(path)
      expect(router.currentRoute.value.fullPath).toBe('/home')
      expect(fetchMe).toHaveBeenCalledTimes(1)
    }
  )

  it('token guardado y fetchMe falla: / se queda en la landing', async () => {
    const store = fakeSession({ token: true, me: null })
    const router = makeRouter()
    await router.push('/')
    expect(fetchMe).toHaveBeenCalledTimes(1)
    expect(store.isLoggedIn).toBe(false)
    expect(router.currentRoute.value.name).toBe('landing')
  })

  it('token guardado y fetchMe falla: /home acaba en /login', async () => {
    fakeSession({ token: true, me: null })
    const router = makeRouter()
    await router.push('/home')
    expect(router.currentRoute.value.fullPath).toBe('/login')
  })

  it('crew_only: /home → /crew-access, /soporte se queda, /crew/<token> sin store', async () => {
    fakeSession({ token: true, me: CREW_USER })
    const router = makeRouter()
    await router.push('/home')
    expect(router.currentRoute.value.name).toBe('crew-access')
    await router.push('/soporte')
    expect(router.currentRoute.value.name).toBe('support')
    useAuthStore.mockClear()
    fetchMe.mockClear()
    await router.push(`/crew/${TOKEN}`)
    expect(router.currentRoute.value.name).toBe('crew-portal')
    expect(useAuthStore).not.toHaveBeenCalled()
    expect(fetchMe).not.toHaveBeenCalled()
  })

  it('usuario full sin superusuario: /admin → /home', async () => {
    fakeSession({ token: true, me: FULL_USER })
    const router = makeRouter()
    await router.push('/admin')
    expect(router.currentRoute.value.fullPath).toBe('/home')
  })

  it('superusuario: /admin se queda en admin', async () => {
    fakeSession({ token: true, me: SUPER_USER })
    const router = makeRouter()
    await router.push('/admin')
    expect(router.currentRoute.value.name).toBe('admin')
  })

  it('modo demo (store instanciada sin token): / → /home sin fetchMe a la API', async () => {
    fakeSession({ demo: true })
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
    const router = makeRouter()
    await router.push('/')
    expect(router.currentRoute.value.fullPath).toBe('/home')
    expect(fetchMe).not.toHaveBeenCalled()
  })

  it('/login?plan=premium anónimo: guarda el plan y deja /login sin query', async () => {
    fakeSession()
    const router = makeRouter()
    await router.push('/login?plan=premium')
    await settle()
    expect(router.currentRoute.value.fullPath).toBe('/login')
    expect(peekPlanIntent()).toBe('premium')
    expect(pageViews().map((v) => v.page_path)).toEqual(['/login'])
  })

  it('/login?plan=premium con sesión: guarda el plan y va a /home', async () => {
    fakeSession({ token: true, me: FULL_USER })
    const router = makeRouter()
    await router.push('/login?plan=premium')
    expect(router.currentRoute.value.fullPath).toBe('/home')
    expect(peekPlanIntent()).toBe('premium')
  })

  it('/login?plan=premium en modo demo: no guarda y va a /home', async () => {
    fakeSession({ demo: true })
    const router = makeRouter()
    await router.push('/login?plan=premium')
    expect(router.currentRoute.value.fullPath).toBe('/home')
    expect(peekPlanIntent()).toBeNull()
  })

  it('/login?plan=desconocido: no guarda y deja /login sin query', async () => {
    fakeSession()
    const router = makeRouter()
    await router.push('/login?plan=desconocido')
    expect(router.currentRoute.value.fullPath).toBe('/login')
    expect(peekPlanIntent()).toBeNull()
  })
})

describe('page_view en el recorrido de login (landing ligera, §6.5)', () => {
  const original = useAuthStore.getMockImplementation()!

  beforeEach(async () => {
    await settle()
    window.dataLayer = []
    localStorage.clear()
    document.title = 'Inicial'
  })

  afterEach(async () => {
    await settle()
    useAuthStore.mockImplementation(original)
    localStorage.clear()
  })

  it('/ → /login → /home: tres page_view sin duplicados y con el título nuevo', async () => {
    const store = fakeSession()
    const router = makeRouter()
    router.beforeResolve((to) => {
      // Simula unhead: el título cambia en un setTimeout(0) programado durante el montaje.
      void Promise.resolve().then(() => setTimeout(() => (document.title = `T ${to.path}`), 0))
    })

    await router.push('/')
    await settle()
    await router.push('/login')
    await settle()

    // El login guarda el token; la guarda valida la sesión con fetchMe al entrar en /home.
    localStorage.setItem(SESSION_TOKEN_KEY, 'x')
    store.accessToken = 'x'
    store.isLoggedIn = true
    fetchMe.mockImplementation(async () => {
      store.user = FULL_USER
      return true
    })

    await router.push('/home')
    await settle()

    expect(router.currentRoute.value.name).toBe('home')
    expect(fetchMe).toHaveBeenCalledTimes(1)
    expect(pageViews()).toEqual([
      { event: 'page_view', page_path: '/', page_title: 'T /' },
      { event: 'page_view', page_path: '/login', page_title: 'T /login' },
      { event: 'page_view', page_path: '/home', page_title: 'T /home' },
    ])
  })
})

describe('textos por ruta (F2, §6.4)', () => {
  // Router e i18n en frío (`vi.resetModules()`): instancia de i18n sin la precarga de setupI18n,
  // con solo `es.public`, como en el navegador. El mock de la store sigue activo (`vi.mock`).
  async function freshRouter() {
    vi.resetModules()
    const mod = await import('./index')
    const { default: i18n } = await import('@/i18n')
    const stubbed = mod.routes.map((r) => ({
      ...r,
      component: { template: '<div />' },
      children: r.children?.map((c) => ({ ...c, component: { template: '<div />' } })),
    }))
    const router = createRouter({
      history: createMemoryHistory(),
      routes: stubbed as typeof mod.routes,
    })
    mod.setupRouterGuards(router)
    return { router, te: (key: string) => i18n.global.te(key, 'es') }
  }

  const original = useAuthStore.getMockImplementation()!

  afterEach(async () => {
    await settle()
    useAuthStore.mockImplementation(original)
    vi.unstubAllEnvs()
  })

  it('/ anónimo: solo public, ni pages ni app', async () => {
    const { router, te } = await freshRouter()
    await router.push('/')
    expect(router.currentRoute.value.name).toBe('landing')
    expect(te('landing.hero.headlinePart1')).toBe(true)
    expect(te('privacy.metaTitle')).toBe(false)
    expect(te('nav.home')).toBe(false)
  })

  it('/home anónimo acaba en /login: carga pages (del login) pero no app', async () => {
    const { router, te } = await freshRouter()
    await router.push('/home')
    expect(router.currentRoute.value.fullPath).toBe('/login')
    expect(te('privacy.loginAnd')).toBe(true)
    expect(te('nav.home')).toBe(false)
  })

  it('/home con sesión carga app antes de resolver', async () => {
    useAuthStore.mockImplementation(() => ({
      accessToken: 'x',
      user: { app_access: 'full', is_superuser: false } as never,
      isDemoMode: false,
      isLoggedIn: true,
      isCrewOnly: false,
      fetchMe,
    }))
    localStorage.setItem(SESSION_TOKEN_KEY, 'x')
    const { router, te } = await freshRouter()
    await router.push('/home')
    expect(router.currentRoute.value.name).toBe('home')
    expect(te('nav.home')).toBe(true)
  })

  it('el portal del crew carga app (sin tocar la sesión)', async () => {
    const { router, te } = await freshRouter()
    await router.push(`/crew/${TOKEN}`)
    expect(router.currentRoute.value.name).toBe('crew-portal')
    expect(te('nav.home')).toBe(true)
    expect(useAuthStore).not.toHaveBeenCalled()
  })

  it('/privacy al prerenderizar (SSR): la guarda de textos corre y carga pages', async () => {
    vi.stubEnv('SSR', true)
    const { router, te } = await freshRouter()
    await router.push('/privacy')
    expect(router.currentRoute.value.name).toBe('privacy')
    expect(te('privacy.metaTitle')).toBe(true)
    // El resto de la guarda sí se corta en SSR: ni store ni page_view.
    expect(useAuthStore).not.toHaveBeenCalled()
  })

  it('si el bloque de textos no carga, la navegación falla (sin claves crudas en pantalla)', async () => {
    vi.doMock('@/i18n/es.pages', () => {
      throw new Error('chunk no disponible')
    })
    try {
      const { router } = await freshRouter()
      // Sin manejador, vue-router lo escribe en consola; aquí el error es el esperado.
      router.onError(() => {})
      await router.push('/')
      await expect(router.push('/privacy')).rejects.toThrow()
      expect(router.currentRoute.value.name).toBe('landing')
    } finally {
      vi.doUnmock('@/i18n/es.pages')
    }
  })

  it('chunk con hash viejo tras un deploy: recarga el destino una sola vez', async () => {
    // El navegador rechaza el import() con este TypeError. Un throw en la factoría llegaría
    // envuelto por vitest con otro mensaje, así que el error sale al leer el export.
    vi.doMock('@/i18n/es.pages', () => ({
      get default() {
        throw new TypeError(
          'Failed to fetch dynamically imported module: https://giras.pro/assets/es.pages-old.js'
        )
      },
    }))
    const original = window.location
    const assign = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, assign },
    })
    sessionStorage.clear()
    try {
      const { router } = await freshRouter()
      await router.push('/')
      await expect(router.push('/privacy?x=1')).rejects.toThrow()
      expect(assign).toHaveBeenCalledTimes(1)
      expect(assign).toHaveBeenCalledWith('/privacy?x=1')
      // Si tras recargar vuelve a fallar (404 real), no entra en bucle.
      await expect(router.push('/privacy?x=1')).rejects.toThrow()
      expect(assign).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
      sessionStorage.clear()
      vi.doUnmock('@/i18n/es.pages')
    }
  })

  it('un error que no es de carga de chunk no recarga', async () => {
    vi.doMock('@/i18n/es.pages', () => {
      throw new Error('chunk no disponible')
    })
    const original = window.location
    const assign = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, assign },
    })
    try {
      const { router } = await freshRouter()
      await router.push('/')
      await expect(router.push('/privacy')).rejects.toThrow()
      expect(assign).not.toHaveBeenCalled()
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
      vi.doUnmock('@/i18n/es.pages')
    }
  })
})
