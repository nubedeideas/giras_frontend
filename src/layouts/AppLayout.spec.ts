import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubMatchMedia } from '@/test/reminders'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
import { useUIState } from '@/composables/useUIState'
import { RESUME_KEY } from '@/utils/googleOAuth'
import { peekPlanIntent, savePlanIntent } from '@/utils/planIntent'
import { inboxItem } from '@/test/inbox'
import { useInboxStore } from '@/stores/inbox'
import AppLayout from './AppLayout.vue'

enableAutoUnmount(afterEach)

vi.mock('@/composables/usePageMeta', () => ({ useNoIndex: () => {} }))
vi.mock('@/composables/useInboxPolling', () => ({ useInboxPolling: () => {} }))

function tour(uuid: string) {
  return {
    uuid,
    name: `Gira ${uuid}`,
    artist_name: 'A',
    start_date: '2026-12-01',
    end_date: '2026-12-31',
    status: 'active',
    status_display: 'Activa',
    spotify_image_url: null,
    members_count: 1,
    events_count: 0,
    duration_days: 30,
    owner_email: 'me@x.es',
    timezone: 'Europe/Madrid',
    enable_notifications: true,
    notifications_paused_at: null,
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
  }
}

const WizardStub = {
  name: 'OnboardingWizard',
  props: ['initialStep', 'initialTourId'],
  template: '<div data-testid="wizard" />',
}

const ModalStub = {
  name: 'ChoosePlanModal',
  props: ['show', 'tourUuid', 'tourOptions', 'preselectedPlanCode'],
  template: '<div data-test="choose-plan-modal" />',
}

const openForTour = vi.fn()
const HostStub = {
  name: 'PlanIntentHost',
  props: ['toursLoaded', 'wizardVisible'],
  setup(_: unknown, { expose }: { expose: (e: Record<string, unknown>) => void }) {
    expose({ openForTour })
  },
  template: '<div data-testid="plan-intent-host" />',
}

async function mountLayout(opts: { realHost?: boolean } = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', name: 'home', component: { template: '<div />' } }],
  })
  await router.push('/home')
  await router.isReady()
  const w = mount(AppLayout, {
    global: {
      plugins: [router, i18n],
      stubs: {
        AppSidebar: true,
        MobileNav: true,
        DashboardHeader: true,
        SubscriptionUsageBanner: true,
        OnboardingWizard: WizardStub,
        ...(opts.realHost ? { ChoosePlanModal: ModalStub } : { PlanIntentHost: HostStub }),
      },
    },
  })
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
  useUIState().closeWizard()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AppLayout: vuelta del OAuth al asistente', () => {
  it('reabre el asistente con la gira guardada por uuid aunque cambie el orden de GET /tours/', async () => {
    // Tras la recarga, /tours/ trae primero otra gira: su id sintético es el "primero" de la
    // sesión, que antes del redirect era el de la gira del asistente.
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () =>
        jsonResponse({
          count: 2,
          next: null,
          previous: null,
          results: [tour('RESUME-OTRA'), tour('RESUME-MIA')],
        })
      )
    )
    sessionStorage.setItem(
      RESUME_KEY,
      JSON.stringify({ step: 'crew', tourUuid: 'RESUME-MIA', createdAt: Date.now() })
    )
    const w = await mountLayout()
    const wizard = w.findComponent(WizardStub)
    expect(wizard.exists()).toBe(true)
    expect(wizard.props('initialStep')).toBe('crew')
    const store = useToursStore()
    const id = wizard.props('initialTourId') as number
    expect(store.tours.find((t) => t.id === id)?.uuid).toBe('RESUME-MIA')
    expect(store.tours.find((t) => t.uuid === 'RESUME-OTRA')?.id).not.toBe(id)
  })

  it('un uuid que ya no está en la lista abre el asistente sin gira, nunca con otra', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () =>
        jsonResponse({ count: 1, next: null, previous: null, results: [tour('RESUME-X')] })
      )
    )
    sessionStorage.setItem(
      RESUME_KEY,
      JSON.stringify({ step: 'calendar', tourUuid: 'BORRADA', createdAt: Date.now() })
    )
    const w = await mountLayout()
    expect(w.findComponent(WizardStub).props('initialTourId')).toBeNull()
  })
})

describe('AppLayout: safe-area en iPhone', () => {
  it('en móvil el contenido deja sitio a la MobileNav y a los insets; en escritorio, ninguno', async () => {
    const w = await mountLayout()
    const content = w.get('[data-test="app-content"]')
    expect(content.classes()).toEqual(
      expect.arrayContaining([
        'pb-[var(--mobile-nav-clearance)]',
        'pl-[env(safe-area-inset-left)]',
        'pr-[env(safe-area-inset-right)]',
        'lg:p-0',
      ])
    )
    // Alto visible real (100dvh con 100vh de respaldo, utilidad de main.css)
    expect(w.get('div').classes()).toContain('h-viewport')
  })
})

describe('AppLayout: intención de plan y asistente (F7)', () => {
  function stubTours(results: unknown[]) {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse({ count: results.length, next: null, previous: null, results }))
    )
  }

  beforeEach(() => {
    openForTour.mockReset()
    // `dismissWizard` es de módulo: se deshace para que el asistente vuelva a salir.
    const ui = useUIState()
    ui.openWizard()
    ui.closeWizard()
  })

  it('el host recibe giras cargadas y visibilidad del asistente', async () => {
    stubTours([])
    const w = await mountLayout()
    const host = w.findComponent(HostStub)
    expect(host.props('toursLoaded')).toBe(true)
    expect(host.props('wizardVisible')).toBe(true)
  })

  it('descartar el asistente borra la intención', async () => {
    stubTours([])
    savePlanIntent('premium')
    const w = await mountLayout()
    w.findComponent(WizardStub).vm.$emit('close')
    await flushPromises()
    expect(peekPlanIntent()).toBeNull()
    expect(openForTour).not.toHaveBeenCalled()
  })

  it('completar el asistente con gira llama a openForTour con su uuid', async () => {
    stubTours([])
    savePlanIntent('starter')
    const w = await mountLayout()
    // La gira se crea dentro del asistente: el store ya la tiene cuando emite `complete`.
    const wizard = w.findComponent(WizardStub)
    const store = useToursStore()
    store.tours = [{ ...tour('NUEVA'), id: 777 } as never]
    wizard.vm.$emit('complete', 777)
    await flushPromises()
    expect(openForTour).toHaveBeenCalledWith('NUEVA')
    expect(store.activeTourId).toBe(777)
  })

  it('completar sin intención no abre nada', async () => {
    stubTours([])
    const w = await mountLayout()
    const wizard = w.findComponent(WizardStub)
    useToursStore().tours = [{ ...tour('NUEVA'), id: 778 } as never]
    wizard.vm.$emit('complete', 778)
    await flushPromises()
    expect(openForTour).not.toHaveBeenCalled()
  })
})

describe('AppLayout: 0 giras → asistente → gira creada → modal de planes (F7)', () => {
  beforeEach(() => {
    const ui = useUIState()
    ui.openWizard()
    ui.closeWizard()
  })

  /** GET /tours/ vacío; POST /tours/ como `TourCreateSerializer`: sin owner_email ni admin. */
  function stubCreate() {
    const created: Partial<ReturnType<typeof tour>> = tour('NUEVA')
    delete created.owner_email
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (_input, init) =>
        init?.method === 'POST'
          ? jsonResponse(created)
          : jsonResponse({ count: 0, next: null, previous: null, results: [] })
      )
    )
  }

  async function createInWizard() {
    useAuthStore().user = { email: 'me@x.es' } as never
    const created = await useToursStore().createTour({
      name: 'Gira NUEVA',
      artist_name: 'A',
      start_date: '2026-12-01',
      end_date: '2026-12-31',
    })
    await flushPromises()
    return created
  }

  it('el asistente sigue abierto tras crear la gira y al completarlo abre el modal con el plan', async () => {
    stubCreate()
    savePlanIntent('premium')
    const w = await mountLayout({ realHost: true })
    expect(w.findComponent(WizardStub).exists()).toBe(true)
    const created = await createInWizard()
    // Ni se desmonta el asistente ni el host abre el modal por su cuenta.
    expect(w.findComponent(WizardStub).exists()).toBe(true)
    expect(w.findComponent(ModalStub).exists()).toBe(false)
    expect(peekPlanIntent()).toBe('premium')

    w.findComponent(WizardStub).vm.$emit('complete', created.id)
    await flushPromises()
    expect(w.findComponent(WizardStub).exists()).toBe(false)
    const modal = w.getComponent(ModalStub)
    expect(modal.props('tourUuid')).toBe('NUEVA')
    expect(modal.props('preselectedPlanCode')).toBe('premium')
    expect(peekPlanIntent()).toBeNull()
  })

  it('X del asistente con la gira ya creada: conserva la intención y abre el modal', async () => {
    stubCreate()
    savePlanIntent('starter')
    const w = await mountLayout({ realHost: true })
    await createInWizard()
    w.findComponent(WizardStub).vm.$emit('close')
    await flushPromises()
    expect(w.findComponent(WizardStub).exists()).toBe(false)
    expect(w.getComponent(ModalStub).props('preselectedPlanCode')).toBe('starter')
    expect(peekPlanIntent()).toBeNull()
  })

  it('X del asistente sin gira: borra la intención y no abre nada', async () => {
    stubCreate()
    savePlanIntent('starter')
    const w = await mountLayout({ realHost: true })
    w.findComponent(WizardStub).vm.$emit('close')
    await flushPromises()
    expect(peekPlanIntent()).toBeNull()
    expect(w.findComponent(ModalStub).exists()).toBe(false)
  })
})

describe('AppLayout: aviso abierto desde un push (?inbox=<uuid>, PWA G4)', () => {
  function stubApi(items: unknown[]) {
    const fn = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input)
      if (url.includes('/notifications/inbox/unread-count/'))
        return jsonResponse({ unread: 1, latest_occurred_at: '2026-12-21T10:00:00Z' })
      if (url.includes('/notifications/inbox/') && url.endsWith('/read/') && init?.method === 'POST')
        return jsonResponse({ unread: 0 })
      if (url.includes('/notifications/inbox/'))
        return jsonResponse({ count: items.length, next: null, previous: null, results: items })
      if (url.includes('/tours/'))
        return jsonResponse({ count: 1, next: null, previous: null, results: [tour('T1')] })
      throw new Error(`fetch inesperado: ${url}`)
    })
    vi.stubGlobal('fetch', fn)
    return fn
  }

  async function mountAt(path: string) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:p(.*)*', name: 'home', component: { template: '<div />' } }],
    })
    await router.push(path)
    await router.isReady()
    const w = mount(AppLayout, {
      global: {
        plugins: [router, i18n],
        stubs: {
          AppSidebar: true,
          MobileNav: true,
          DashboardHeader: true,
          SubscriptionUsageBanner: true,
          OnboardingWizard: WizardStub,
          PlanIntentHost: HostStub,
        },
      },
    })
    await flushPromises()
    await flushPromises()
    return { w, router }
  }

  it('abre el panel, marca leído, navega al destino del ítem con su gira activa y limpia la query', async () => {
    const item = inboxItem({
      uuid: 'PUSH-1',
      kind: 'schedule_conflict',
      target: { type: 'conflict', tour_uuid: 'T1', activity_uuid: null, conflict_uuid: 'C1' },
    })
    const fn = stubApi([item])
    const { router } = await mountAt('/home?inbox=PUSH-1&x=1')

    const list = fn.mock.calls.filter(([u]) => /\/notifications\/inbox\/\?/.test(String(u)))
    expect(list.length).toBeGreaterThan(0)
    const read = fn.mock.calls.filter(([u]) => String(u).endsWith('/inbox/PUSH-1/read/'))
    expect(read).toHaveLength(1)
    expect(router.currentRoute.value.path).toBe('/tour')
    expect(router.currentRoute.value.query).toEqual({ tab: 'conflicts' })
    expect(useToursStore().activeTour?.uuid).toBe('T1')
    expect(useInboxStore().isOpen).toBe(false)
    // Volver atrás no reabre el aviso: la entrada de /home ya no lleva `inbox`.
    router.back()
    await flushPromises()
    expect(router.currentRoute.value.query.inbox).toBeUndefined()
  })

  it('si el ítem no está en la primera página, el panel queda abierto y la query se limpia', async () => {
    stubApi([inboxItem({ uuid: 'OTRO' })])
    const { router } = await mountAt('/home?inbox=NO-ESTA')
    expect(useInboxStore().isOpen).toBe(true)
    expect(router.currentRoute.value.path).toBe('/home')
    expect(router.currentRoute.value.query).toEqual({})
  })
})
