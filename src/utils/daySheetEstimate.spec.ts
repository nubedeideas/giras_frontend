import { describe, expect, it } from 'vitest'
import { recipientRow } from '@/test/daySheetRecipients'
import {
  canReceive,
  estimateDaySheet,
  type DaySheetEstimateInput,
  type DaySheetEstimatePerson,
} from './daySheetEstimate'

function people(n: number, over: Partial<DaySheetEstimatePerson> = {}): DaySheetEstimatePerson[] {
  return Array.from({ length: n }, (_, i) => ({
    uuid: `c${i}`,
    has_phone: true,
    has_email: true,
    ...over,
  }))
}

function input(over: Partial<DaySheetEstimateInput> = {}): DaySheetEstimateInput {
  return {
    people: [],
    admins: { with_email: 0, with_phone: 0, contact_uuids: [] },
    whatsappEnabled: true,
    whatsappReady: true,
    schedule: { runs: true, nights: 10 },
    costPerWhatsappUsd: 0.025,
    plan: null,
    ...over,
  }
}

const plan = (limit: number, used = 0) => ({
  limit,
  used,
  remaining: limit - used,
  percentage: 0,
  is_unlimited: false,
})

describe('estimateDaySheet', () => {
  it('sin plan: cabe siempre y no hay noches cubiertas', () => {
    const e = estimateDaySheet(input({ people: people(2), admins: { with_email: 1, with_phone: 1, contact_uuids: [] } }))
    expect(e.perNight).toEqual({ email: 3, whatsapp: 3 })
    expect(e.total.whatsapp).toBe(30)
    expect(e.costUsd).toBe(0.75)
    expect(e.fitsQuota).toBe(true)
    expect(e.nightsCovered).toBeNull()
  })

  it('plan ilimitado: cabe', () => {
    const e = estimateDaySheet(
      input({ people: people(50), plan: { ...plan(0), is_unlimited: true } })
    )
    expect(e.fitsQuota).toBe(true)
    expect(e.nightsCovered).toBeNull()
  })

  it('Free (3) con 4 personas con teléfono: no cabe y no cubre ninguna noche', () => {
    const e = estimateDaySheet(input({ people: people(4), plan: plan(3) }))
    expect(e.perNight.whatsapp).toBe(4)
    expect(e.fitsQuota).toBe(false)
    expect(e.nightsCovered).toBe(0)
  })

  it('Free (3) con 3 personas y 1 noche: cabe justo', () => {
    const e = estimateDaySheet(
      input({ people: people(3), plan: plan(3), schedule: { runs: true, nights: 1 } })
    )
    expect(e.total.whatsapp).toBe(3)
    expect(e.fitsQuota).toBe(true)
    expect(e.nightsCovered).toBe(1)
  })

  it('Starter con 10 personas y 30 noches: 300 WhatsApp, 7,50 US$', () => {
    const e = estimateDaySheet(
      input({ people: people(10), plan: plan(500), schedule: { runs: true, nights: 30 } })
    )
    expect(e.total.whatsapp).toBe(300)
    expect(e.costUsd).toBe(7.5)
    expect(e.fitsQuota).toBe(true)
    expect(e.nightsCovered).toBe(50)
  })

  it.each([
    ['whatsapp_enabled=false', { whatsappEnabled: false }],
    ['whatsapp_ready=false', { whatsappReady: false }],
  ])('%s: 0 WhatsApp, los emails siguen', (_name, over) => {
    const e = estimateDaySheet(input({ people: people(3), plan: plan(3), ...over }))
    expect(e.perNight).toEqual({ email: 3, whatsapp: 0 })
    expect(e.total.whatsapp).toBe(0)
    expect(e.costUsd).toBe(0)
    expect(e.fitsQuota).toBe(true)
    expect(e.nightsCovered).toBeNull()
  })

  it('un admin elegido no cuenta dos veces', () => {
    const e = estimateDaySheet(
      input({
        people: people(2),
        admins: { with_email: 1, with_phone: 1, contact_uuids: ['c0'] },
      })
    )
    expect(e.perNight).toEqual({ email: 2, whatsapp: 2 })
  })

  it('runs=false: total 0', () => {
    const e = estimateDaySheet(
      input({ people: people(4), plan: plan(3), schedule: { runs: false, nights: 10 } })
    )
    expect(e.perNight.whatsapp).toBe(4)
    expect(e.total.whatsapp).toBe(0)
    expect(e.fitsQuota).toBe(true)
  })

  it('email y teléfono por separado', () => {
    const e = estimateDaySheet(
      input({
        people: [
          { uuid: 'a', has_phone: true, has_email: false },
          { uuid: 'b', has_phone: false, has_email: true },
        ],
      })
    )
    expect(e.perNight).toEqual({ email: 1, whatsapp: 1 })
  })
})

describe('canReceive', () => {
  it('sin bloqueo, con enlace activo o por crear y con algún dato', () => {
    expect(canReceive(recipientRow('a'))).toBe(true)
    expect(canReceive(recipientRow('a', { link_state: 'active' }))).toBe(true)
    expect(canReceive(recipientRow('a', {}, { has_phone: false }))).toBe(true)
  })

  it('bloqueado, con enlace revocado o sin teléfono ni email: no', () => {
    expect(
      canReceive(recipientRow('a', { link_state: 'revoked', blocked_reason: 'link_revoked' }))
    ).toBe(false)
    expect(
      canReceive(recipientRow('a', { link_state: 'disabled', blocked_reason: 'portal_disabled' }))
    ).toBe(false)
    expect(canReceive(recipientRow('a', {}, { has_phone: false, has_email: false }))).toBe(false)
  })
})
