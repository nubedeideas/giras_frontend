import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router'
import { createHead } from '@unhead/vue/client'
import { jsonResponse } from '@/test/http'
import { stubMatchMedia } from '@/test/reminders'

// Arranque de la app autenticada con App.vue, las rutas y guardas reales, pinia, unhead e i18n
// (spec 2026-12-14-landing-ligera, §6.7). Red de seguridad para sacar la sesión y los textos de
// la app del entry: con token, /home tiene que seguir montando AppLayout y el dashboard.
//
// La app se importa dentro de los tests (nada de imports estáticos de App, el router, AppLayout o
// las vistas). El grafo de la app se calienta una vez en `beforeAll`: cargarlo en frío dentro de
// cada test tardaba ~4 s y rozaba el timeout con la suite completa en paralelo. Solo el caso
// anónimo necesita módulos en frío: hace `vi.resetModules()` y registra la factoría de
// `@/stores/auth` con `vi.doMock` (`resetModules` no vacía el registro de mocks: con `vi.mock`
// la factoría solo correría una vez por archivo), así el flag dice si *ese* arranque evaluó la
// store de sesión.

const storeLoaded = vi.hoisted(() => ({ value: false }))

enableAutoUnmount(afterEach)

const TOKEN_KEY = 'gs_access_token'

const ME = {
  uuid: '0b1f8a52-3c4d-4e5f-8a9b-1c2d3e4f5a6b',
  email: 'tm@giras.pro',
  first_name: 'Tour',
  last_name: 'Manager',
  full_name: 'Tour Manager',
  phone_number: null,
  avatar: null,
  bio: '',
  timezone: 'Europe/Madrid',
  language: 'es',
  google_id: null,
  telegram_id: null,
  is_verified: true,
  is_active: true,
  is_staff: false,
  is_superuser: false,
  app_access: 'full',
}

const EMPTY_PAGE = { count: 0, next: null, previous: null, results: [] }

/** `fetch` por URL: la app lanza varias peticiones en paralelo al montar el layout. */
function stubApi() {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const { pathname } = new URL(String(input), 'http://api.test')
    if (pathname.endsWith('/auth/me/')) return jsonResponse(ME)
    if (pathname.endsWith('/tours/')) return jsonResponse(EMPTY_PAGE)
    return jsonResponse([])
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

/** Textos o atributos que son una clave i18n sin traducir (misma regex que check-dist, §6.3). */
const RAW_KEY =
  /^(loginTagline|continueGoogle|loginNote|auth|consent|landing|tmLanding|notFound|termsPage|privacy|support|nav|common)(\.[\w]+)+$/

function rawKeys(root: Element): string[] {
  const found: string[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim() ?? ''
    if (RAW_KEY.test(text)) found.push(text)
  }
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const attr of ['content', 'aria-label', 'alt', 'title']) {
      const value = el.getAttribute(attr)?.trim()
      if (value && RAW_KEY.test(value)) found.push(`${attr}=${value}`)
    }
  }
  return found
}

const LandingStub = { name: 'LandingView', template: '<main data-test="landing-stub" />' }

async function boot(path: string) {
  const { default: App } = await import('@/App.vue')
  const { default: i18n } = await import('@/i18n')
  const { routes, setupRouterGuards } = await import('@/router')
  i18n.global.locale.value = 'es'
  // Landing como stub: su sección de planes llama a la API y aquí solo cuenta la sesión.
  const bootRoutes = routes.map((r) =>
    r.name === 'landing' ? ({ ...r, component: LandingStub } as RouteRecordRaw) : r
  )
  const router = createRouter({ history: createMemoryHistory(), routes: bootRoutes })
  setupRouterGuards(router)
  const pinia = createPinia()
  const wrapper = mount(App, {
    global: {
      plugins: [router, pinia, i18n, createHead()],
      // ClientOnly lo registra vite-ssg.
      stubs: { ClientOnly: true },
    },
  })
  await router.push(path)
  await router.isReady()
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await flushPromises()
  return { router, wrapper, i18n }
}

beforeAll(async () => {
  await import('@/App.vue')
  await import('@/router')
  await import('@/stores/auth')
  await import('@/layouts/AppLayout.vue')
  await import('@/views/DashboardView.vue')
}, 30000)

beforeEach(() => {
  // El dashboard «Hoy» no puede depender del día del runner.
  vi.useFakeTimers({ now: new Date('2026-12-14T10:00:00Z'), toFake: ['Date'] })
  localStorage.clear()
  sessionStorage.clear()
  window.dataLayer = []
  stubMatchMedia(false)
})

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

describe('arranque de la app (landing ligera, §6.7)', () => {
  it('con token, /home monta AppLayout y DashboardView tras validar la sesión', async () => {
    localStorage.setItem(TOKEN_KEY, 'x')
    const fetchSpy = stubApi()
    const { router, wrapper } = await boot('/home')
    // Mismo registro de módulos que el arranque: son los componentes que montó el router.
    const { default: AppLayout } = await import('@/layouts/AppLayout.vue')
    const { default: DashboardView } = await import('@/views/DashboardView.vue')

    expect(router.currentRoute.value.name).toBe('home')
    expect(fetchSpy.mock.calls.some(([url]) => String(url).endsWith('/auth/me/'))).toBe(true)
    expect(wrapper.findComponent(AppLayout).exists()).toBe(true)
    expect(wrapper.findComponent(DashboardView).exists()).toBe(true)
    expect(wrapper.get('[data-test="sidebar-nav-events"]').text()).toBe('Actividades')
    expect(wrapper.get('[data-test="sidebar-nav-home"]').text()).toBe('Inicio')
  }, 15000)

  it('sin token, /home acaba en /login y no monta AppLayout', async () => {
    const fetchSpy = stubApi()
    const { router, wrapper } = await boot('/home')

    expect(router.currentRoute.value.fullPath).toBe('/login')
    expect(wrapper.find('[data-test="sidebar-nav-home"]').exists()).toBe(false)
    expect(fetchSpy.mock.calls.some(([url]) => String(url).endsWith('/auth/me/'))).toBe(false)
  }, 15000)
})

describe('arranque anónimo con módulos en frío (landing ligera, §6.7)', () => {
  beforeEach(() => {
    vi.resetModules()
    storeLoaded.value = false
    vi.doMock('@/stores/auth', async (importOriginal) => {
      storeLoaded.value = true
      return importOriginal()
    })
  })

  afterEach(() => {
    vi.doUnmock('@/stores/auth')
  })

  it('anónimo, / pinta la landing sin llamar a la API ni evaluar la store de sesión', async () => {
    const fetchSpy = stubApi()
    const { router, wrapper, i18n } = await boot('/')

    expect(router.currentRoute.value.name).toBe('landing')
    expect(wrapper.find('[data-test="landing-stub"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="sidebar-nav-home"]').exists()).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
    // F1: la store (y con ella luxon y las stores de la app) no se carga para un anónimo.
    expect(storeLoaded.value).toBe(false)
    // F2: el i18n en frío solo tiene los textos públicos; los de la app no se descargan.
    expect(i18n.global.te('landing.hero.headlinePart1', 'es')).toBe(true)
    expect(i18n.global.te('nav.home', 'es')).toBe(false)
  }, 15000)

  it('con token, la guarda evalúa la store y /home se pinta con los textos de la app', async () => {
    localStorage.setItem(TOKEN_KEY, 'x')
    stubApi()
    const { router, wrapper } = await boot('/home')

    expect(router.currentRoute.value.name).toBe('home')
    expect(storeLoaded.value).toBe(true)
    // F2: i18n en frío (sin la precarga de setupI18n): el bloque `app` llega por la guarda
    // antes de pintar, así que la barra lateral sale traducida y no hay claves crudas.
    expect(wrapper.get('[data-test="sidebar-nav-home"]').text()).toBe('Inicio')
    // App.vue tiene varias raíces: se analiza el HTML renderizado completo.
    const root = document.createElement('div')
    root.innerHTML = wrapper.html()
    expect(root.querySelector('[data-test="sidebar-nav-home"]')).not.toBeNull()
    expect(rawKeys(root)).toEqual([])
    // Control: el detector sí ve una clave cruda en texto y en atributos.
    const probe = document.createElement('div')
    probe.innerHTML = '<p>nav.home</p><button aria-label="common.close"></button>'
    expect(rawKeys(probe)).toEqual(['nav.home', 'aria-label=common.close'])
  }, 15000)
})
