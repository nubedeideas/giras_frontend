import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { adminTourBilling, adminTourCosts } from '@/test/adminTours'
import type { AdminTourBilling, AdminTourCosts } from '@/composables/useAdminTours'
import { formatMoney } from '@/utils/money'
import AdminTourMoneyCards from './AdminTourMoneyCards.vue'

const eur = (a: string) => formatMoney(a, 'EUR', 'es')
const usd = (a: string) => formatMoney(a, 'USD', 'es')

function mountCards(
  billing: AdminTourBilling | null = adminTourBilling(),
  costs: AdminTourCosts | null = adminTourCosts(),
  loading = false
) {
  return mount(AdminTourMoneyCards, {
    props: { billing, costs, loading },
    global: { plugins: [i18n] },
  })
}

const paidCard = (w: ReturnType<typeof mountCards>) =>
  w.get('[data-testid="admin-tour-money-paid"]')
const costsCard = (w: ReturnType<typeof mountCards>) =>
  w.get('[data-testid="admin-tour-money-costs"]')

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('AdminTourMoneyCards', () => {
  it.each([
    [
      'paid',
      { status: 'paid', payments: 2, paid_net_eur: '350.00' },
      eur('350.00'),
      'Premium · 2 pagos',
    ],
    ['free', { status: 'free', paid_net_eur: '0.00', payments: 0 }, eur('0'), 'Plan gratuito'],
    ['unpaid', { status: 'unpaid', paid_net_eur: '0.00', payments: 0 }, '—', 'Sin pagos'],
    [
      'custom_no_pool',
      { status: 'custom_no_pool', paid_net_eur: '0.00' },
      '—',
      'Sin periodo Custom vigente',
    ],
    [
      'no_subscription',
      { status: 'no_subscription', paid_net_eur: '0.00', plan: null },
      '—',
      'Sin suscripción',
    ],
  ] as const)('status %s: valor y sub', (_s, over, value, sub) => {
    const w = mountCards(adminTourBilling(over as Partial<AdminTourBilling>))
    expect(paidCard(w).get('[data-testid="stat-value"]').text()).toBe(value)
    expect(paidCard(w).get('[data-testid="stat-sub"]').text()).toBe(sub)
  })

  it('custom_pool: pagado del periodo vigente, compartido entre N giras', () => {
    const w = mountCards(
      adminTourBilling({
        status: 'custom_pool',
        paid_net_eur: '1200.00',
        plan: { code: 'custom', name: 'Custom', price: '0.00', currency: 'EUR' },
        custom_pool: {
          uuid: 'CP1',
          state: 'active',
          valid_from: '2026-01-01',
          valid_until: '2026-12-31',
          price: '1200.00',
          currency: 'EUR',
          tours_sharing: 3,
        },
      })
    )
    expect(paidCard(w).get('[data-testid="stat-value"]').text()).toBe(eur('1200.00'))
    expect(paidCard(w).get('[data-testid="stat-sub"]').text()).toBe(
      'Plan Custom anual · compartido entre 3 giras'
    )
  })

  it('reembolsado, pagos de prueba y monedas sin convertir', () => {
    const w = mountCards(
      adminTourBilling({
        refunded_eur: '50.00',
        test_payments_excluded: 2,
        unconverted: [{ currency: 'USD', amount: '99.00' }],
      })
    )
    expect(paidCard(w).get('[data-testid="stat-sub"]').text()).toBe(
      `Premium · 1 pago · Reembolsado ${eur('50.00')}`
    )
    expect(paidCard(w).get('[data-testid="stat-note"]').text()).toBe(
      `2 pagos de prueba no cuentan · Fuera del total: ${usd('99.00')}`
    )
  })

  it('paid con 0 pagos en EUR y solo pagos en otra divisa: sin «0 pagos»', () => {
    const w = mountCards(
      adminTourBilling({
        status: 'paid',
        payments: 0,
        paid_net_eur: '0.00',
        unconverted: [{ currency: 'USD', amount: '99.00' }],
      })
    )
    expect(paidCard(w).get('[data-testid="stat-sub"]').text()).toBe('Premium')
    expect(paidCard(w).text()).not.toContain('0 pagos')
    expect(paidCard(w).get('[data-testid="stat-note"]').text()).toBe(
      `Fuera del total: ${usd('99.00')}`
    )
  })

  it('paid con 0 pagos y sin plan: «—» en la línea secundaria', () => {
    const w = mountCards(
      adminTourBilling({
        status: 'paid',
        payments: 0,
        plan: null,
        unconverted: [{ currency: 'USD', amount: '99.00' }],
      })
    )
    expect(paidCard(w).get('[data-testid="stat-sub"]').text()).toBe('—')
  })

  it('unpaid con reembolso: «Sin pagos · Reembolsado X»', () => {
    const w = mountCards(
      adminTourBilling({
        status: 'unpaid',
        payments: 0,
        paid_net_eur: '0.00',
        refunded_eur: '300.00',
      })
    )
    expect(paidCard(w).get('[data-testid="stat-value"]').text()).toBe('—')
    expect(paidCard(w).get('[data-testid="stat-sub"]').text()).toBe(
      `Sin pagos · Reembolsado ${eur('300.00')}`
    )
  })

  it('costes: total en USD, desglose, excludes en el title y sin nota por defecto', () => {
    const w = mountCards()
    const card = costsCard(w)
    expect(card.get('[data-testid="stat-value"]').text()).toBe(usd('8.5041'))
    expect(card.get('[data-testid="stat-sub"]').text()).toBe(
      `WhatsApp ${usd('8.5000')} · IA ${usd('0.0041')}`
    )
    expect(card.attributes('title')).toBe('No incluye Chartmetric ni infraestructura (cuotas fijas)')
    expect(card.find('[data-testid="stat-note"]').exists()).toBe(false)
  })

  it('costes con mensajes pendientes de precio y sin registro de IA', () => {
    const w = mountCards(
      adminTourBilling(),
      adminTourCosts({ pending_price_messages: 4, ai_tracking_since: null })
    )
    expect(costsCard(w).get('[data-testid="stat-note"]').text()).toBe(
      '4 mensajes pendientes de precio · IA sin registro todavía'
    )
  })

  it('ninguna card lleva tono', () => {
    const w = mountCards()
    for (const v of w.findAll('[data-testid="stat-value"]')) {
      expect(v.attributes('data-tone')).toBe('default')
    }
  })

  it('bloques ausentes: «—» sin línea secundaria', () => {
    const w = mountCards(null, null)
    for (const card of [paidCard(w), costsCard(w)]) {
      expect(card.get('[data-testid="stat-value"]').text()).toBe('—')
      expect(card.find('[data-testid="stat-sub"]').exists()).toBe(false)
    }
  })

  it('cargando: esqueleto en las dos cards', () => {
    const w = mountCards(adminTourBilling(), adminTourCosts(), true)
    expect(w.findAll('[data-testid="stat-loading"]')).toHaveLength(2)
  })
})
