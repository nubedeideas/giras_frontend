import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { myCustomPlan, poolSummary } from '@/test/customPools'
import { useToursStore } from '@/stores/tours'
import { usePlanUsageStore } from '@/stores/planUsage'
import ChoosePlanModal from '@/components/modals/ChoosePlanModal.vue'
import CustomPlanSummary from './CustomPlanSummary.vue'
import SubscriptionManager from './SubscriptionManager.vue'

const TOUR_BASE = {
  artist_name: 'A',
  start_date: '2026-11-01',
  end_date: '2026-11-30',
  status: 'active',
  currency: 'EUR',
  color: 'var(--acid)',
  owner_email: 'a@b.es',
  timezone: 'Europe/Madrid',
  enable_notifications: true,
  notifications_paused_at: null,
} as const

function usage(planCode: string, planName: string, extra: Record<string, unknown> = {}) {
  return {
    plan_code: planCode,
    plan_name: planName,
    notifications_used: 10,
    notification_limit: 500,
    remaining: 490,
    usage_percentage: 2,
    is_unlimited: false,
    shows_used: 1,
    shows_limit: 10,
    is_active: true,
    ...extra,
  }
}

function subscription(status = 'active') {
  return { uuid: 'S', status, plan: { code: 'starter' }, custom_pool: null }
}

type Routes = Record<string, () => Promise<Response> | Response>

/** Mock por URL (las cinco peticiones salen en paralelo). */
function stubByUrl(routes: Routes) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = String(input)
    const key = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((k) => url.includes(k))
    if (key) return routes[key]()
    if (url.includes('/history/') || url.includes('/payments/')) return jsonResponse([])
    if (url.includes('/subscriptions/custom-plan/')) return jsonResponse({ pool: null })
    if (url.includes('/subscriptions/plans/')) return jsonResponse([])
    return jsonResponse(subscription())
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function setTours() {
  const tours = useToursStore()
  tours.tours = [
    { id: 1, uuid: 'T1', name: 'Uno', ...TOUR_BASE },
    { id: 2, uuid: 'T2', name: 'Dos', ...TOUR_BASE },
  ]
  tours.setActiveTour(1)
  return tours
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => vi.unstubAllGlobals())

describe('SubscriptionManager', () => {
  it('cambio de gira a mitad de carga: no pinta la respuesta de la gira anterior', async () => {
    let resolveOld: (r: Response) => void = () => {}
    stubByUrl({
      '/tours/T1/subscription/usage/': () => new Promise<Response>((r) => (resolveOld = r)),
      '/tours/T2/subscription/usage/': () => jsonResponse(usage('premium', 'Premium')),
    })
    const tours = setTours()
    const w = mount(SubscriptionManager, { global: { plugins: [i18n] } })
    await flushPromises()
    tours.setActiveTour(2)
    await flushPromises()
    expect(w.text()).toContain('Premium')
    resolveOld(jsonResponse(usage('starter', 'Starter')))
    await flushPromises()
    expect(w.text()).toContain('Premium')
    expect(w.text()).not.toContain('Starter')
  })

  it('gira Custom: bloque del plan anual con el cupo del cliente (titular)', async () => {
    stubByUrl({
      '/tours/T1/subscription/usage/': () =>
        jsonResponse(usage('custom', 'Custom', { custom_pool: poolSummary() })),
      '/subscriptions/custom-plan/': () => jsonResponse({ pool: myCustomPlan() }),
    })
    setTours()
    const w = mount(SubscriptionManager, { global: { plugins: [i18n] } })
    await flushPromises()
    const summary = w.getComponent(CustomPlanSummary)
    expect(summary.props('summary')?.uuid).toBe('POOL1')
    expect(summary.props('mine')?.uuid).toBe('POOL1')
    expect(w.get('[data-test="custom-plan-usage"]').text()).toBe(
      'Cupo anual compartido: 250 de 1000'
    )
    expect(w.find('[data-test="custom-plan-only-owner"]').exists()).toBe(false)
    // Con Custom no se pinta la barra de la gira (el cupo es el del cliente).
    expect(w.text()).not.toContain('10 / 500 notificaciones')
  })

  it('changed recarga sin cerrar el modal; close recarga y avisa al banner', async () => {
    const fn = stubByUrl({
      '/tours/T1/subscription/usage/': () => jsonResponse(usage('starter', 'Starter')),
    })
    setTours()
    const planUsage = usePlanUsageStore()
    const w = mount(SubscriptionManager, { global: { plugins: [i18n] } })
    await flushPromises()
    await w.findAll('button').find((b) => b.text() === 'Cambiar plan')!.trigger('click')
    const modal = w.getComponent(ChoosePlanModal)
    const usageCalls = () => fn.mock.calls.filter(([u]) => String(u).includes('/usage/')).length
    expect(usageCalls()).toBe(1)

    modal.vm.$emit('changed')
    await flushPromises()
    expect(usageCalls()).toBe(2)
    expect(w.getComponent(ChoosePlanModal).props('show')).toBe(true)
    expect(planUsage.version).toBe(1)

    w.getComponent(ChoosePlanModal).vm.$emit('close')
    await flushPromises()
    expect(usageCalls()).toBe(3)
    expect(w.getComponent(ChoosePlanModal).props('show')).toBe(false)
    expect(planUsage.version).toBe(2)
  })
})
