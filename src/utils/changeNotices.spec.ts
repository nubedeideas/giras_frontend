import { describe, expect, it } from 'vitest'
import { DateTime } from 'luxon'
import i18n from '@/i18n'
import { ApiError } from '@/utils/apiClient'
import { changeNotice } from '@/test/changeNotices'
import { wrappedError } from '@/test/changeNotices'
import { changeNoticeBadge, changePersonBadge } from '@/utils/statusBadge'
import {
  activityNotStarted,
  changeNoticeErrorMessage,
  changeNoticeLine,
  channelCountsLabel,
  latestBannerNotice,
  latestNotifiableChange,
  zonedClock,
} from './changeNotices'

const t = i18n.global.t as unknown as (k: string, n?: Record<string, unknown>, p?: number) => string

describe('changeNoticeBadge', () => {
  it.each([
    ['held', 'pending'],
    ['pending', 'scheduled'],
    ['sent', 'sent'],
    ['partial', 'failed'],
    ['day_sheet', 'scheduled'],
    ['cancelled', 'off'],
    ['none', 'off'],
    ['raro', 'off'],
  ])('%s → %s', (status, badge) => {
    expect(changeNoticeBadge(status)).toBe(badge)
  })

  it('personas: preparado, en espera, enviado, fallido y quitado', () => {
    expect(changePersonBadge('held')).toBe('pending')
    expect(changePersonBadge('open')).toBe('scheduled')
    expect(changePersonBadge('sent')).toBe('sent')
    expect(changePersonBadge('failed')).toBe('failed')
    expect(changePersonBadge('excluded')).toBe('off')
  })
})

describe('utilidades de avisos de cambios', () => {
  it('banner: el más reciente que no sea `none`', () => {
    const a = changeNotice({ uuid: 'a', created_at: '2099-01-01T10:00:00Z', status: 'sent' })
    const b = changeNotice({ uuid: 'b', created_at: '2099-01-01T11:00:00Z', status: 'none' })
    expect(latestBannerNotice([a, b])?.uuid).toBe('a')
    expect(latestBannerNotice([b])).toBeNull()
  })

  it('último cambio notificable: ignora los de personas', () => {
    const a = changeNotice({ uuid: 'a', created_at: '2099-01-01T10:00:00Z' })
    const b = changeNotice({ uuid: 'b', created_at: '2099-01-01T11:00:00Z', kind: 'audience' })
    expect(latestNotifiableChange([a, b])?.uuid).toBe('a')
    expect(latestNotifiableChange([b])).toBeNull()
  })

  it('sin empezar según el reloj dado', () => {
    const now = DateTime.fromISO('2099-12-11T17:00:00Z')
    expect(activityNotStarted('2099-12-11T17:01:00Z', now)).toBe(true)
    expect(activityNotStarted('2099-12-11T16:59:00Z', now)).toBe(false)
    expect(activityNotStarted(null, now)).toBe(false)
  })

  it('hora en la zona de la actividad (sin abreviaturas de Intl)', () => {
    expect(zonedClock('2099-12-11T17:10:00Z', 'Europe/Madrid')).toBe('18:10H')
    expect(zonedClock('2099-07-11T17:10:00Z', 'America/New_York')).toBe('13:10H')
    expect(zonedClock(null, 'Europe/Madrid')).toBe('')
  })

  it('línea antes/ahora y cancelación', () => {
    i18n.global.locale.value = 'es'
    expect(changeNoticeLine({ kind: 'changed', before_line: 'A', after_line: 'B' }, t)).toBe(
      'Antes: A · Ahora: B'
    )
    expect(changeNoticeLine({ kind: 'cancelled', before_line: 'A', after_line: 'X' }, t)).toBe(
      'Cancelada. Estaba prevista: A'
    )
  })

  it('canales: solo los que tienen avisos', () => {
    i18n.global.locale.value = 'es'
    expect(channelCountsLabel({ whatsapp: 1, email: 0, in_app: 2 }, t)).toBe(
      '1 WhatsApp · 2 en la app'
    )
  })
})

describe('changeNoticeErrorMessage', () => {
  it.each([
    ['nothing_held', 'Ya no hay nada pendiente'],
    ['nothing_pending', 'Ya no hay nada pendiente'],
    ['notice_already_sent', 'Este aviso ya ha salido: no se pueden cambiar sus destinatarios'],
    ['no_change_recorded', 'Esta actividad no tiene cambios registrados que avisar'],
    ['activity_started', 'La actividad ya ha empezado'],
    ['notice_not_addable', 'A este aviso no se le pueden añadir personas'],
  ])('%s', (code, text) => {
    i18n.global.locale.value = 'es'
    const e = new ApiError(409, wrappedError(code))
    expect(changeNoticeErrorMessage(e, t, 'notices.changes.errors.action')).toBe(text)
  })

  it('403 tm_only y 400 sin código: textos propios', () => {
    i18n.global.locale.value = 'es'
    const tm = new ApiError(403, {
      success: false,
      error: { message: 'x', details: { code: ['tm_only'] } },
    })
    expect(changeNoticeErrorMessage(tm, t, 'notices.changes.errors.action')).toBe(
      t('errors.tm_only')
    )
    const drf = new ApiError(400, { contacts: ['This list may not be empty.'] })
    expect(changeNoticeErrorMessage(drf, t, 'notices.changes.errors.action')).toBe(
      'No se ha podido completar la acción. Inténtalo de nuevo.'
    )
  })
})
