import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { customPool } from '@/test/customPools'
import type { CustomPool } from '@/composables/useAdminCustomPools'
import CustomPoolCard from './CustomPoolCard.vue'

const copyText = vi.fn(async (v: string | Promise<string>) => String(await v))
vi.mock('@/utils/clipboard', () => ({ copyText: (v: string) => copyText(v) }))

beforeEach(() => {
  i18n.global.locale.value = 'es'
  copyText.mockClear()
})

function mountCard(overrides: Partial<CustomPool> = {}) {
  return mount(CustomPoolCard, {
    props: { pool: customPool(overrides) },
    global: { plugins: [i18n] },
  })
}

const visible = (w: ReturnType<typeof mountCard>) =>
  ['request-payment', 'mark-paid', 'renew', 'edit', 'deactivate', 'reactivate'].filter((a) =>
    w.find(`[data-test="pool-${a}"]`).exists()
  )

describe('CustomPoolCard', () => {
  it.each([
    ['active', 'sent', 'Activo'],
    ['scheduled', 'scheduled', 'Renovado'],
    ['pending_payment', 'pending', 'Pendiente de pago'],
    ['expired', 'failed', 'Vencido'],
    ['cancelled', 'off', 'Cancelado'],
  ] as const)('estado %s → badge %s', (state, badge, label) => {
    const badgeEl = mountCard({ state }).get('[data-test="pool-state"]')
    expect(badgeEl.attributes('data-status')).toBe(badge)
    expect(badgeEl.text()).toBe(label)
  })

  it('activo: periodo, uso, precio y giras; sin enlace de pago', () => {
    const w = mountCard()
    expect(w.get('[data-test="pool-period"]').text()).toBe(
      'Del 2 de diciembre de 2026 al 2 de diciembre de 2027'
    )
    expect(w.get('[data-test="pool-usage"]').text()).toContain('250 de 1000')
    expect(w.get('[data-test="pool-price"]').text().replace(/\s/g, ' ')).toContain('1200,00 €')
    expect(w.get('[data-test="pool-tours"]').text()).toBe('Giras: Gira Norte')
    expect(visible(w)).toEqual(['edit', 'deactivate'])
    expect(w.find('[data-test="pool-payment-url"]').exists()).toBe(false)
  })

  it('sin vencimiento (pool heredado)', () => {
    expect(mountCard({ valid_until: null }).get('[data-test="pool-period"]').text()).toBe(
      'Sin vencimiento'
    )
  })

  it('acciones según estado', () => {
    const pending = mountCard({ state: 'pending_payment', activated_at: null, valid_from: null })
    expect(visible(pending)).toEqual(['request-payment', 'mark-paid', 'edit', 'deactivate'])
    expect(pending.find('[data-test="pool-period"]').exists()).toBe(false)
    expect(visible(mountCard({ state: 'expired', renewal_available: true }))).toEqual([
      'renew',
      'edit',
      'deactivate',
    ])
    expect(visible(mountCard({ state: 'cancelled', is_active: false }))).toEqual(['reactivate'])
    // Precio 0 (catálogo Custom a 0): sin cobro en la plataforma, solo «Marcar como pagado».
    expect(
      visible(mountCard({ state: 'pending_payment', activated_at: null, price: '0.00' }))
    ).toEqual(['mark-paid', 'edit', 'deactivate'])
  })

  it('emite las acciones; desactivar pide confirmación', async () => {
    const w = mountCard({ state: 'pending_payment', activated_at: null })
    await w.get('[data-test="pool-request-payment"]').trigger('click')
    await w.get('[data-test="pool-mark-paid"]').trigger('click')
    expect(w.emitted('requestPayment')).toHaveLength(1)
    expect(w.emitted('markPaid')).toHaveLength(1)
    await w.get('[data-test="pool-deactivate"]').trigger('click')
    expect(w.emitted('deactivate')).toBeUndefined()
    await w.get('[data-test="pool-deactivate-confirm"]').trigger('click')
    expect(w.emitted('deactivate')).toHaveLength(1)
  })

  it('copia el enlace del pago pendiente', async () => {
    const w = mountCard({
      state: 'pending_payment',
      activated_at: null,
      last_payment: { uuid: 'PAY1', status: 'pending', payment_url: 'https://pay/x' },
    })
    expect(w.get('[data-test="pool-payment-url"]').attributes('href')).toBe('https://pay/x')
    await w.get('[data-test="pool-copy"]').trigger('click')
    await flushPromises()
    expect(copyText).toHaveBeenCalledWith('https://pay/x')
    expect(w.get('[data-test="pool-copy"]').text()).toBe('Copiado')
  })
})
