import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import type { TmLinkCloseReason, TmLinkView } from '@/composables/useTmActions'
import { CIRIUM_CLOSE_REASON_KEYS, linkCopy, linkResultMessage } from './tmActionLink'

// C4 (plan 2026-12-20 §6.3): textos del enlace para `cirium_flight_notice`. Horas en la zona de
// la acción (Europe/Madrid, UTC+1 en diciembre), no en la del runner.

function view(overrides: Partial<TmLinkView> = {}): TmLinkView {
  return {
    purpose: 'approve',
    type: 'cirium_flight_notice',
    action_uuid: 'act-1',
    tour_uuid: 'tour-1',
    tour_name: 'Gira 2026',
    status: 'pending',
    deadline_at: '2099-12-12T09:55:00Z',
    tour_timezone: 'Europe/Madrid',
    timezone: 'Europe/Madrid',
    headline: 'Vuelo IB3100 retrasado 45 min',
    outcome: null,
    resolved_at: null,
    ...overrides,
  }
}

describe('linkCopy · Cirium', () => {
  it('claves propias del aviso de vuelo', () => {
    expect(linkCopy({ type: 'cirium_flight_notice' })).toEqual({
      approveTitle: 'tmActions.link.cirium.approveTitle',
      deadline: 'tmActions.link.cirium.deadline',
      approving: 'tmActions.link.cirium.approving',
      done: 'tmActions.link.cirium.done',
      alreadyDone: 'tmActions.link.cirium.alreadyDone',
    })
  })

  it('las genéricas no cambian', () => {
    expect(linkCopy({}).approveTitle).toBe('tmActions.link.approveTitle')
  })
})

describe('linkResultMessage · Cirium', () => {
  it('pendiente: null', () => {
    expect(linkResultMessage(view())).toBeNull()
  })

  it('OK: «hecho»; ya avisado: con la hora en la zona de la acción', () => {
    expect(linkResultMessage(view({ status: 'executed', outcome: 'executed' }))).toEqual({
      key: 'tmActions.link.cirium.done',
    })
    expect(
      linkResultMessage(view({ status: 'executed', resolved_at: '2099-12-12T09:40:00Z' }))
    ).toEqual({ key: 'tmActions.link.cirium.alreadyDone', params: { time: '10:40H' } })
  })

  const cases: [TmLinkCloseReason, string][] = [
    ['notice_sent', 'tmActions.link.cirium.noticeSent'],
    ['notice_discarded', 'tmActions.link.cirium.noticeDiscarded'],
    ['notice_expired', 'tmActions.link.cirium.noticeExpired'],
    ['notice_gone', 'tmActions.link.cirium.noticeExpired'],
    ['flight_departed', 'tmActions.link.cirium.flightDeparted'],
    ['no_longer_applies', 'tmActions.link.cirium.noLongerApplies'],
    ['no_recipients', 'tmActions.link.cirium.noRecipients'],
    ['tour_notifications_blocked', 'tmActions.link.cirium.notificationsPaused'],
    ['activity_gone', 'tmActions.link.cirium.activityGone'],
    ['mode_changed', 'tmActions.closeReason.modeChanged'],
    ['approver_lost', 'tmActions.closeReason.approverLost'],
  ]

  it.each(cases)('cerrada con %s → %s', (reason, key) => {
    expect(linkResultMessage(view({ status: 'dismissed', close_reason: reason }))).toEqual({ key })
    expect(
      linkResultMessage(view({ status: 'dismissed', outcome: 'stale', close_reason: reason }))
    ).toEqual({ key })
  })

  it('cerrada sin motivo: el texto neutro', () => {
    expect(linkResultMessage(view({ status: 'expired' }))).toEqual({ key: 'tmActions.link.stale' })
  })

  it('cada motivo de Cirium tiene texto en ES y EN', () => {
    for (const key of Object.values(CIRIUM_CLOSE_REASON_KEYS)) {
      expect(i18n.global.te(key, 'es'), key).toBe(true)
      expect(i18n.global.te(key, 'en'), key).toBe(true)
    }
  })
})
