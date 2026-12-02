import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { useToursStore } from '@/stores/tours'
import { usePlanUsageStore } from '@/stores/planUsage'
import { peekPlanIntent, savePlanIntent } from '@/utils/planIntent'
import type { Tour } from '@/types'
import PlanIntentHost from './PlanIntentHost.vue'

const ModalStub = {
  name: 'ChoosePlanModal',
  props: ['show', 'tourUuid', 'tourOptions', 'preselectedPlanCode', 'currentPlanCode'],
  emits: ['close', 'changed'],
  template: '<div data-test="modal" />',
}

function tour(uuid: string, overrides: Partial<Tour> = {}): Tour {
  return {
    id: Number(uuid.replace(/\D/g, '') || 1),
    uuid,
    name: `Gira ${uuid}`,
    artist_name: 'A',
    start_date: '2026-12-01',
    end_date: '2026-12-31',
    status: 'active',
    currency: 'EUR',
    color: '#a8d800',
    owner_email: 'me@x.es',
    current_user_is_admin: true,
    timezone: 'Europe/Madrid',
    enable_notifications: true,
    notifications_paused_at: null,
    default_calendar_id: null,
    default_notification_group_id: null,
    default_notification_group_name: null,
    ...overrides,
  } as Tour
}

async function setup(opts: {
  tours: Tour[]
  path?: string
  toursLoaded?: boolean
  wizardVisible?: boolean
  activeTourId?: number
}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/home', name: 'home', component: { template: '<div />' } },
      { path: '/events', name: 'events', component: { template: '<div />' } },
    ],
  })
  await router.push(opts.path ?? '/home')
  await router.isReady()
  const auth = useAuthStore()
  auth.user = { email: 'me@x.es' } as never
  const store = useToursStore()
  store.tours = opts.tours
  if (opts.activeTourId !== undefined) store.activeTourId = opts.activeTourId
  const w = mount(PlanIntentHost, {
    props: { toursLoaded: opts.toursLoaded ?? true, wizardVisible: opts.wizardVisible ?? false },
    global: { plugins: [router, i18n], stubs: { ChoosePlanModal: ModalStub } },
  })
  await flushPromises()
  return { w, router }
}

// La señal de intención es de módulo: un host de un test anterior aún montado la oiría.
enableAutoUnmount(afterEach)

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('PlanIntentHost', () => {
  it('con giras administrables abre el modal una vez y borra la intención', async () => {
    savePlanIntent('premium')
    const { w } = await setup({ tours: [tour('T1')] })
    const modal = w.getComponent(ModalStub)
    expect(modal.props('tourUuid')).toBe('T1')
    expect(modal.props('preselectedPlanCode')).toBe('premium')
    expect(modal.props('tourOptions')).toBeUndefined()
    expect(modal.props('currentPlanCode')).toBeUndefined()
    expect(peekPlanIntent()).toBeNull()

    const invalidate = vi.spyOn(usePlanUsageStore(), 'invalidate')
    modal.vm.$emit('close')
    await flushPromises()
    expect(w.findComponent(ModalStub).exists()).toBe(false)
    expect(invalidate).toHaveBeenCalled()
  })

  it('recarga (segundo montaje) no vuelve a abrir el modal', async () => {
    savePlanIntent('premium')
    const first = await setup({ tours: [tour('T1')] })
    expect(first.w.findComponent(ModalStub).exists()).toBe(true)
    first.w.unmount()
    setActivePinia(createPinia())
    const second = await setup({ tours: [tour('T1')] })
    expect(second.w.findComponent(ModalStub).exists()).toBe(false)
  })

  it('sin intención o con intención caducada no abre', async () => {
    savePlanIntent('premium', Date.now() - 25 * 60 * 60 * 1000)
    const { w } = await setup({ tours: [tour('T1')] })
    expect(w.findComponent(ModalStub).exists()).toBe(false)
  })

  it('sin giras no abre ni borra (lo resuelve el asistente)', async () => {
    savePlanIntent('starter')
    const { w } = await setup({ tours: [] })
    expect(w.findComponent(ModalStub).exists()).toBe(false)
    expect(peekPlanIntent()).toBe('starter')
  })

  it('con giras pero ninguna administrable: borra sin abrir', async () => {
    savePlanIntent('starter')
    const { w } = await setup({ tours: [tour('T1', { current_user_is_admin: false })] })
    expect(w.findComponent(ModalStub).exists()).toBe(false)
    expect(peekPlanIntent()).toBeNull()
    expect(console.info).toHaveBeenCalledWith('[PlanIntent] sin giras elegibles')
  })

  it('Custom solo ofrece giras propias', async () => {
    savePlanIntent('custom')
    const { w } = await setup({
      tours: [
        tour('T1', { owner_email: 'otro@x.es' }),
        tour('T2', { owner_email: 'ME@x.es' }),
        tour('T3'),
      ],
    })
    const modal = w.getComponent(ModalStub)
    expect(modal.props('tourOptions')).toEqual([
      { uuid: 'T2', name: 'Gira T2' },
      { uuid: 'T3', name: 'Gira T3' },
    ])
    expect(modal.props('tourUuid')).toBe('T2')
  })

  it('varias elegibles: selector y por defecto la activa si es elegible', async () => {
    savePlanIntent('starter')
    const { w } = await setup({
      tours: [tour('T1'), tour('T2'), tour('T3', { current_user_is_admin: false })],
      activeTourId: 2,
    })
    const modal = w.getComponent(ModalStub)
    expect(modal.props('tourUuid')).toBe('T2')
    expect(modal.props('tourOptions')).toHaveLength(2)
  })

  it('fuera de /home espera y abre al llegar', async () => {
    savePlanIntent('premium')
    const { w, router } = await setup({ tours: [tour('T1')], path: '/events' })
    expect(w.findComponent(ModalStub).exists()).toBe(false)
    expect(peekPlanIntent()).toBe('premium')
    await router.push('/home')
    await flushPromises()
    expect(w.findComponent(ModalStub).exists()).toBe(true)
  })

  it('espera a que carguen las giras y a que se cierre el asistente', async () => {
    savePlanIntent('premium')
    const { w } = await setup({ tours: [tour('T1')], toursLoaded: false, wizardVisible: true })
    expect(w.findComponent(ModalStub).exists()).toBe(false)
    await w.setProps({ toursLoaded: true })
    await flushPromises()
    expect(w.findComponent(ModalStub).exists()).toBe(false)
    await w.setProps({ wizardVisible: false })
    await flushPromises()
    expect(w.findComponent(ModalStub).exists()).toBe(true)
  })

  it('modo demo: nada', async () => {
    savePlanIntent('premium')
    useAuthStore().isDemoMode = true
    const { w } = await setup({ tours: [tour('T1')] })
    expect(w.findComponent(ModalStub).exists()).toBe(false)
  })

  it('openForTour tras el asistente abre para esa gira (también Custom)', async () => {
    const { w } = await setup({ tours: [] })
    useToursStore().tours = [tour('T9', { owner_email: '' })]
    savePlanIntent('custom')
    const exposed = w.vm as unknown as { openForTour: (uuid: string) => boolean }
    expect(exposed.openForTour('T9')).toBe(true)
    await flushPromises()
    const modal = w.getComponent(ModalStub)
    expect(modal.props('tourUuid')).toBe('T9')
    expect(modal.props('preselectedPlanCode')).toBe('custom')
    expect(peekPlanIntent()).toBeNull()
  })

  it('/login?plan=… estando ya en /home: abre al guardar la intención sin cambiar de ruta', async () => {
    const { w } = await setup({ tours: [tour('T1')] })
    expect(w.findComponent(ModalStub).exists()).toBe(false)
    savePlanIntent('starter')
    await flushPromises()
    expect(w.getComponent(ModalStub).props('preselectedPlanCode')).toBe('starter')
    expect(peekPlanIntent()).toBeNull()
  })
})
