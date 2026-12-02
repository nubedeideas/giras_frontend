import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { poolSummary } from '@/test/customPools'
import type { Subscription } from '@/composables/useAdminSubscriptions'
import ChangeSubscriptionPlanModal from './ChangeSubscriptionPlanModal.vue'

function subscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    uuid: 'S1',
    tour: 'T1',
    tour_name: 'Gira Norte',
    user: 'U1',
    user_email: 'agencia@x.es',
    user_full_name: 'Agencia X',
    plan: {
      uuid: 'PL1',
      code: 'starter',
      name: 'Starter',
      notification_limit: 500,
      max_shows: 10,
      price: '179.00',
      currency: 'EUR',
      billing_period: 'tour',
    },
    status: 'active',
    notifications_used: 10,
    remaining_notifications: 490,
    usage_percentage: 2,
    shows_used: 1,
    shows_limit: 10,
    is_active: true,
    payments_count: 1,
    total_paid: '179.00',
    custom_pool: null,
    ...overrides,
  }
}

const CUSTOM_PLAN = { ...subscription().plan, code: 'custom' as const, name: 'Custom', billing_period: 'year' as const }

function mountModal(sub: Subscription) {
  return mount(ChangeSubscriptionPlanModal, {
    props: { show: true, subscription: sub },
    global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
  })
}


// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lastButton(w: { findAll(selector: string): any[] }) {
  const buttons = w.findAll('button')
  return buttons[buttons.length - 1]
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => vi.unstubAllGlobals())

describe('ChangeSubscriptionPlanModal', () => {
  it('sin bloque de asignación por gira (ni pools ni allocate)', () => {
    const fn = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fn)
    const w = mountModal(subscription({ plan: CUSTOM_PLAN, custom_pool: poolSummary() }))
    expect(w.text()).not.toMatch(/asignar|asignad/i)
    expect(w.findAll('input[type="number"]')).toHaveLength(0)
    // Ya no se cargan los cupos del cliente al abrir.
    expect(fn).not.toHaveBeenCalled()
  })

  it('Custom: resumen del cupo del cliente', () => {
    const w = mountModal(subscription({ plan: CUSTOM_PLAN, custom_pool: poolSummary() }))
    const block = w.get('[data-test="change-plan-custom-pool"]')
    expect(block.text()).toContain('Activo')
    expect(block.text()).toContain('Cupo del cliente: 250 de 1000, vence el 2 de diciembre de 2027')
  })

  it('Custom sin cupo: aviso y enlace a Cupos Custom', () => {
    const w = mountModal(subscription({ plan: CUSTOM_PLAN, custom_pool: null }))
    expect(w.get('[data-test="change-plan-no-pool"]').text()).toContain(
      'Este cliente no tiene cupo Custom activo'
    )
    expect(w.getComponent(RouterLinkStub).props('to')).toEqual({
      path: '/admin',
      query: { tab: 'pools' },
    })
  })

  it('cambiar a Custom enseña el cupo de la respuesta y no cierra', async () => {
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        message: 'Plan actualizado exitosamente',
        subscription: subscription({ plan: CUSTOM_PLAN, custom_pool: poolSummary({ valid_until: null }) }),
      })
    )
    vi.stubGlobal('fetch', fn)
    const w = mountModal(subscription())
    await w.get('select').setValue('custom')
    expect(w.find('[data-test="change-plan-custom-pool"]').exists()).toBe(false)
    await lastButton(w).trigger('click')
    await flushPromises()
    expect(String(fn.mock.calls[0][0])).toBe(
      'http://api.test/api/admin/subscriptions/S1/change-plan/'
    )
    expect(w.get('[data-test="change-plan-custom-pool"]').text()).toContain(
      'Cupo del cliente: 250 de 1000, sin vencimiento'
    )
    expect(w.emitted('saved')).toHaveLength(1)
    expect(w.emitted('close')).toBeUndefined()
  })
})
