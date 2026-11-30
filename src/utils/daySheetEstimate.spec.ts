import { describe, expect, it } from 'vitest'
import { recipientRow, recipientsPayload } from '@/test/daySheetRecipients'
import type { DaySheetRecipients } from '@/composables/useDaySheetRecipients'
import {
  canReceive,
  effectiveChannels,
  estimateDaySheet,
  receives,
  selectedPeople,
  type DaySheetEstimateInput,
  type DaySheetEstimatePerson,
} from './daySheetEstimate'

function people(
  n: number,
  channels: DaySheetEstimatePerson['channels'] = ['email', 'whatsapp']
): DaySheetEstimatePerson[] {
  return Array.from({ length: n }, (_, i) => ({ uuid: `c${i}`, channels }))
}

function input(over: Partial<DaySheetEstimateInput> = {}): DaySheetEstimateInput {
  return {
    people: [],
    admins: { with_email: 0, with_phone: 0, contact_uuids: [] },
    whatsappEnabled: true,
    whatsappReady: true,
    schedule: { runs: true, nights: 10, whatsapp_nights: 10 },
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
      input({
        people: people(3),
        plan: plan(3),
        schedule: { runs: true, nights: 1, whatsapp_nights: 1 },
      })
    )
    expect(e.total.whatsapp).toBe(3)
    expect(e.fitsQuota).toBe(true)
    expect(e.nightsCovered).toBe(1)
  })

  it('Starter con 10 personas y 30 noches: 300 WhatsApp, 7,50 US$', () => {
    const e = estimateDaySheet(
      input({
        people: people(10),
        plan: plan(500),
        schedule: { runs: true, nights: 30, whatsapp_nights: 30 },
      })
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

  it('nights=10 y whatsapp_nights=6: el WhatsApp, el coste y el cupo solo cuentan 6 noches', () => {
    const schedule = { runs: true, nights: 10, whatsapp_nights: 6 }
    const e = estimateDaySheet(input({ people: people(5), plan: plan(30), schedule }))
    expect(e.perNight).toEqual({ email: 5, whatsapp: 5 })
    expect(e.total).toEqual({ email: 50, whatsapp: 30 })
    expect(e.nights).toBe(10)
    expect(e.whatsappNights).toBe(6)
    expect(e.costUsd).toBe(0.75)
    // 30 WhatsApp caben justo en 30 de cupo (con 10 noches serían 50 y no cabría).
    expect(e.fitsQuota).toBe(true)
    expect(e.nightsCovered).toBe(6)

    const tight = estimateDaySheet(input({ people: people(5), plan: plan(29), schedule }))
    expect(tight.fitsQuota).toBe(false)
    expect(tight.nightsCovered).toBe(5)
  })

  it('whatsapp_nights=0: ningún WhatsApp en total, los emails siguen', () => {
    const e = estimateDaySheet(
      input({
        people: people(4),
        plan: plan(0),
        schedule: { runs: true, nights: 3, whatsapp_nights: 0 },
      })
    )
    expect(e.total).toEqual({ email: 12, whatsapp: 0 })
    expect(e.costUsd).toBe(0)
    expect(e.fitsQuota).toBe(true)
  })

  it('runs=false: total 0', () => {
    const e = estimateDaySheet(
      input({
        people: people(4),
        plan: plan(3),
        schedule: { runs: false, nights: 10, whatsapp_nights: 10 },
      })
    )
    expect(e.perNight.whatsapp).toBe(4)
    expect(e.total.whatsapp).toBe(0)
    expect(e.fitsQuota).toBe(true)
  })

  it('email y teléfono por separado', () => {
    const e = estimateDaySheet(
      input({
        people: [
          { uuid: 'a', channels: ['whatsapp'] },
          { uuid: 'b', channels: ['email'] },
        ],
      })
    )
    expect(e.perNight).toEqual({ email: 1, whatsapp: 1 })
  })
})

describe('canReceive (paridad con will_receive)', () => {
  it('sin bloqueo y con algún canal guardado', () => {
    expect(canReceive(recipientRow('a'))).toBe(true)
    expect(canReceive(recipientRow('a', { channels: ['email'] }))).toBe(true)
  })

  it('sin canales (solo teléfono y WhatsApp sin plantilla) o bloqueado: no', () => {
    expect(canReceive(recipientRow('a', { channels: [] }, { has_email: false }))).toBe(false)
    expect(
      canReceive(recipientRow('a', { link_state: 'revoked', blocked_reason: 'link_revoked' }))
    ).toBe(false)
    expect(
      canReceive(recipientRow('a', { link_state: 'disabled', blocked_reason: 'portal_disabled' }))
    ).toBe(false)
  })
})

describe('effectiveChannels / receives (interruptor local)', () => {
  const on = { whatsappEnabled: true, whatsappReady: true, savedWhatsappEnabled: true }

  it('el WhatsApp se recalcula con el interruptor local, no con el guardado', () => {
    // Guardado apagado: el backend no lista whatsapp; encendido local → sí.
    const row = recipientRow('a', { channels: ['email'] })
    expect(effectiveChannels(row, on)).toEqual(['email', 'whatsapp'])
    // Guardado encendido; apagado local → solo email.
    expect(effectiveChannels(recipientRow('b'), { ...on, whatsappEnabled: false })).toEqual([
      'email',
    ])
  })

  it('sin plantilla lista no hay WhatsApp aunque esté encendido', () => {
    const phoneOnly = recipientRow('a', { channels: [] }, { has_email: false })
    expect(effectiveChannels(phoneOnly, { ...on, whatsappReady: false })).toEqual([])
    expect(receives(phoneOnly, { ...on, whatsappReady: false })).toBe(false)
    expect(receives(phoneOnly, on)).toBe(true)
  })

  it('bloqueado: no recibe aunque tenga canales', () => {
    const row = recipientRow('a', { blocked_reason: 'not_crew', link_state: 'not_crew' })
    expect(receives(row, on)).toBe(false)
  })
})

/**
 * Escenario mixto de `test_get_estimate_matches_engine_recipients` (backend c6f6236): owner, TM
 * sin ficha (tm.same@…) y un admin con ficha elegido; elegidos «both», «phone_only»,
 * «email_only», «nothing», «shared» (mismo email que el TM) y «revoked». Las filas reproducen lo
 * que devuelve el GET con el WhatsApp guardado encendido o apagado.
 */
function mixedScenario(whatsappEnabled: boolean): DaySheetRecipients {
  const wa = whatsappEnabled
  const ch = (email: boolean, phone: boolean) =>
    [...(email ? ['email' as const] : []), ...(phone && wa ? ['whatsapp' as const] : [])]
  const sel = { selected: true }
  return recipientsPayload({
    channels: { whatsapp_enabled: wa, whatsapp_ready: true },
    // owner + TM sin ficha + admin con ficha con email; solo el admin con ficha tiene teléfono.
    admins: { count: 3, with_email: 3, with_phone: 1, contact_uuids: ['admin_contact'] },
    results: [
      recipientRow('admin_contact', {
        ...sel,
        as_admin: true,
        channels: ch(true, true),
        will_receive: true,
      }),
      recipientRow('both', { ...sel, channels: ch(true, true), will_receive: true }),
      recipientRow(
        'phone_only',
        { ...sel, channels: ch(false, true), will_receive: wa },
        { has_email: false }
      ),
      recipientRow(
        'email_only',
        { ...sel, channels: ch(true, false), will_receive: true },
        { has_phone: false }
      ),
      recipientRow(
        'nothing',
        { ...sel, channels: [], will_receive: false },
        { has_phone: false, has_email: false }
      ),
      // Comparte email con el TM sin ficha: el motor le quita el email.
      recipientRow('shared', { ...sel, channels: ch(false, true), will_receive: wa }),
      recipientRow('revoked', {
        ...sel,
        link_state: 'revoked',
        blocked_reason: 'link_revoked',
        channels: ch(true, true),
        will_receive: false,
      }),
    ],
  })
}

function estimateOf(body: DaySheetRecipients, localWhatsapp = body.channels.whatsapp_enabled) {
  const opts = {
    whatsappEnabled: localWhatsapp,
    whatsappReady: body.channels.whatsapp_ready,
    savedWhatsappEnabled: body.channels.whatsapp_enabled,
  }
  const e = estimateDaySheet({
    people: selectedPeople(body.results, (r) => r.selected, opts),
    admins: body.admins,
    whatsappEnabled: localWhatsapp,
    whatsappReady: body.channels.whatsapp_ready,
    schedule: body.schedule,
    costPerWhatsappUsd: body.cost_per_whatsapp_usd,
    plan: body.plan,
  })
  return [e.perNight.email, e.perNight.whatsapp]
}

describe('estimateDaySheet: escenario mixto del motor (test_get_estimate_matches_engine_recipients)', () => {
  it('WhatsApp encendido: 5 emails y 4 WhatsApp', () => {
    expect(estimateOf(mixedScenario(true))).toEqual([5, 4])
  })

  it('WhatsApp apagado: 5 emails y 0 WhatsApp', () => {
    expect(estimateOf(mixedScenario(false))).toEqual([5, 0])
  })

  it('interruptor local distinto del guardado: lo mismo que daría el backend al guardarlo', () => {
    expect(estimateOf(mixedScenario(false), true)).toEqual([5, 4])
    expect(estimateOf(mixedScenario(true), false)).toEqual([5, 0])
  })

  it('la fila as_admin no cuenta doble aunque no se descontara por contact_uuids', () => {
    const body = mixedScenario(true)
    body.admins = { ...body.admins, contact_uuids: [] }
    expect(estimateOf(body)).toEqual([5, 4])
  })
})
