import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import es from '@/i18n/es'
import type { ReminderPlanUsage } from '@/composables/useReminderSettings'
import type { DaySheetEstimate } from '@/utils/daySheetEstimate'
import DaySheetRecipientsEstimate from './DaySheetRecipientsEstimate.vue'

const E = es.tourHub.crew.daySheetRecipients.estimate

function estimate(over: Partial<DaySheetEstimate> = {}): DaySheetEstimate {
  return {
    perNight: { email: 4, whatsapp: 3 },
    total: { email: 40, whatsapp: 30 },
    nights: 10,
    whatsappNights: 10,
    fitsQuota: true,
    nightsCovered: null,
    ...over,
  }
}

function plan(used: number, limit: number): ReminderPlanUsage {
  return { limit, used, remaining: limit - used, percentage: 0, is_unlimited: false }
}

function mountCard(props: {
  estimate?: DaySheetEstimate
  plan?: ReminderPlanUsage | null
  to?: string | null
  adminsGetWhatsapp?: boolean
}) {
  return mount(DaySheetRecipientsEstimate, {
    props: { estimate: estimate(), plan: null, to: '2026-12-10', adminsGetWhatsapp: true, ...props },
    global: { plugins: [i18n] },
  })
}

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('DaySheetRecipientsEstimate', () => {
  it('cuerpo con los números y la fecha, sin importes', () => {
    const w = mountCard({})
    expect(w.get('[data-testid="dsr-estimate-body"]').text()).toBe(
      'Cada noche: 4 emails y 3 WhatsApp. Hasta el 10 dic 2026: 30 WhatsApp.'
    )
    // El TM no ve costes en dinero.
    expect(w.text()).not.toMatch(/US\$|USD|\d+,\d{2}/)
    expect(w.text()).toContain(E.approx)
    expect(w.find('[data-testid="dsr-quota-bar"]').exists()).toBe(false)
    expect(w.find('[data-testid="dsr-over-quota"]').exists()).toBe(false)
  })

  it('todas las noches con actividades: sin la línea de solo email', () => {
    const w = mountCard({})
    expect(w.find('[data-testid="dsr-email-only-days"]').exists()).toBe(false)
  })

  it('alguna noche sin actividades: «Los días sin actividades solo se envía el email»', () => {
    const w = mountCard({
      estimate: estimate({ nights: 10, whatsappNights: 6, total: { email: 40, whatsapp: 18 } }),
    })
    expect(w.get('[data-testid="dsr-email-only-days"]').text()).toBe(E.emailOnlyDays)
    expect(w.get('[data-testid="dsr-estimate-body"]').text()).toContain('18 WhatsApp')
    // Sin WhatsApp por noche o sin envío, la línea no aporta nada.
    const noWa = mountCard({
      estimate: estimate({ perNight: { email: 4, whatsapp: 0 }, nights: 10, whatsappNights: 6 }),
    })
    expect(noWa.find('[data-testid="dsr-email-only-days"]').exists()).toBe(false)
    const none = mountCard({ to: null, estimate: estimate({ nights: 10, whatsappNights: 6 }) })
    expect(none.find('[data-testid="dsr-email-only-days"]').exists()).toBe(false)
    i18n.global.locale.value = 'en'
    const en = mountCard({ estimate: estimate({ nights: 10, whatsappNights: 6 }) })
    expect(en.get('[data-testid="dsr-email-only-days"]').text()).toBe(
      'On days with no activities only the email is sent.'
    )
  })

  it('en inglés, sin importes', () => {
    i18n.global.locale.value = 'en'
    const w = mountCard({})
    expect(w.get('[data-testid="dsr-estimate-body"]').text()).toBe(
      'Each night: 4 emails and 3 WhatsApp. Until 10 Dec 2026: 30 WhatsApp.'
    )
    expect(w.text()).not.toMatch(/US\$|USD|\d+\.\d{2}/)
  })

  it('1 email en singular', () => {
    const w = mountCard({ estimate: estimate({ perNight: { email: 1, whatsapp: 0 } }) })
    expect(w.get('[data-testid="dsr-estimate-body"]').text()).toContain('Cada noche: 1 email y 0')
    i18n.global.locale.value = 'en'
    const en = mountCard({ estimate: estimate({ perNight: { email: 1, whatsapp: 0 } }) })
    expect(en.get('[data-testid="dsr-estimate-body"]').text()).toContain('Each night: 1 email and')
  })

  it('sin envío ahora (to=null): ni «Cada noche» ni «Hasta el»', () => {
    const w = mountCard({ to: null })
    const body = w.get('[data-testid="dsr-estimate-body"]').text()
    expect(body).toBe(E.none)
    expect(w.text()).not.toContain('Cada noche')
    expect(w.text()).not.toContain(E.approx)
  })

  it('overQuota con las noches que cubre (plural)', () => {
    const w = mountCard({
      plan: plan(490, 500),
      estimate: estimate({ fitsQuota: false, nightsCovered: 3 }),
    })
    const box = w.get('[data-testid="dsr-over-quota"]')
    expect(box.find('[data-status="failed"]').exists()).toBe(true)
    expect(box.text()).toContain(
      'Con tu cupo (10 WhatsApp) alcanza para 3 noches con actividades.'
    )
    expect(box.text()).toContain('ni siquiera el tuyo')
  })

  it('overQuota en singular con 1 noche', () => {
    const w = mountCard({
      plan: plan(497, 500),
      estimate: estimate({ fitsQuota: false, nightsCovered: 1 }),
    })
    expect(w.get('[data-testid="dsr-over-quota"]').text()).toContain(
      'alcanza para 1 noche con actividades.'
    )
    i18n.global.locale.value = 'en'
    const en = mountCard({
      plan: plan(497, 500),
      estimate: estimate({ fitsQuota: false, nightsCovered: 1 }),
    })
    expect(en.get('[data-testid="dsr-over-quota"]').text()).toContain(
      'covers 1 night with activities.'
    )
  })

  it('noQuota si no cubre ninguna noche', () => {
    const w = mountCard({
      plan: plan(0, 3),
      estimate: estimate({ fitsQuota: false, nightsCovered: 0 }),
    })
    expect(w.get('[data-testid="dsr-over-quota"]').text()).toContain(
      'Tu cupo no alcanza para una noche: no saldrá ningún WhatsApp del day sheet, ni siquiera el tuyo; solo el email.'
    )
  })

  it('sin WhatsApp para los admins: no dice «ni siquiera el tuyo»', () => {
    const over = mountCard({
      plan: plan(490, 500),
      estimate: estimate({ fitsQuota: false, nightsCovered: 3 }),
      adminsGetWhatsapp: false,
    })
    expect(over.get('[data-testid="dsr-over-quota"]').text()).toContain('alcanza para 3 noches')
    expect(over.text()).not.toContain('ni siquiera')
    const none = mountCard({
      plan: plan(0, 3),
      estimate: estimate({ fitsQuota: false, nightsCovered: 0 }),
      adminsGetWhatsapp: false,
    })
    expect(none.get('[data-testid="dsr-over-quota"]').text()).toContain(E.noQuotaNoAdmin)
  })

  it.each([
    [10, 100, 'bg-acid', ['bg-pending-fg', 'bg-failed-fg']],
    [85, 100, 'bg-pending-fg', ['bg-acid', 'bg-failed-fg']],
    [100, 100, 'bg-failed-fg', ['bg-acid', 'bg-pending-fg']],
  ])('barra de cupo %i/%i → %s', (used, limit, cls, others) => {
    const w = mountCard({ plan: plan(used, limit) })
    const bar = w.get('[data-testid="dsr-quota-bar"]')
    expect(bar.classes()).toContain(cls)
    for (const o of others) expect(bar.classes()).not.toContain(o)
    expect(w.get('[data-testid="dsr-quota-text"]').text()).toBe(
      `WhatsApp del plan: ${used} de ${limit}`
    )
  })

  it('plan ilimitado: sin barra ni aviso', () => {
    const w = mountCard({
      plan: { ...plan(0, 0), is_unlimited: true },
      estimate: estimate({ fitsQuota: true }),
    })
    expect(w.find('[data-testid="dsr-quota-bar"]').exists()).toBe(false)
    expect(w.get('[data-testid="dsr-quota-unlimited"]').text()).toBe(E.unlimited)
  })
})
