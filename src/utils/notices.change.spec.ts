import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { changeNotice, groupedNotice, notice } from '@/test/notices'
import {
  changedFieldLabels,
  editableKeyLabel,
  groupedItemLine,
  groupedItems,
  isChangeOrigin,
  isGroupedNotice,
  noticeConcernsActivity,
  noticeHeadline,
  noticeSummary,
  originLabel,
  originTone,
} from './notices'

// Avisos de cambio y cancelación de actividad (plantillas v2, F4 / §4.4).
const t = (key: string, named?: Record<string, unknown>) =>
  i18n.global.t(key, (named ?? {}) as Record<string, unknown>)

describe('avisos de cambio y cancelación', () => {
  it('etiquetas y tono de los orígenes nuevos', () => {
    i18n.global.locale.value = 'es'
    expect(originLabel('activity_changed', t)).toBe('Cambio de actividad')
    expect(originLabel('activity_cancelled', t)).toBe('Actividad cancelada')
    expect(originTone('activity_cancelled')).toBe('orange')
    expect(originTone('activity_changed')).toBe('acid')
    expect(isChangeOrigin('activity_changed')).toBe(true)
    expect(isChangeOrigin('cirium_delay')).toBe(false)
  })

  it('resumen «Antes / Ahora» del cambio y «Estaba prevista» de la cancelación', () => {
    expect(noticeSummary(changeNotice(), t)).toBe(
      'Antes: sáb 12 dic · 21:00H · Sala Apolo · Ahora: sáb 12 dic · 22:00H · Sala Apolo'
    )
    const cancelled = changeNotice({
      origin: 'activity_cancelled',
      params: { before_line: 'sáb 12 dic · 21:00H', source: 'app' },
    })
    expect(noticeSummary(cancelled, t)).toBe('Cancelada. Estaba prevista: sáb 12 dic · 21:00H')
    // Sin líneas (backend distinto): texto genérico, nunca vacío ni el código.
    expect(noticeSummary(changeNotice({ params: {} }), t)).toBe('Ha cambiado la hora o el lugar.')
  })

  it('campos cambiados con nombre, sin repetir y sin los desconocidos', () => {
    expect(changedFieldLabels(['scheduled_at', 'end_at', 'raro', 'scheduled_at'], t)).toEqual([
      'hora de inicio',
      'hora de fin',
    ])
    expect(changedFieldLabels(undefined, t)).toEqual([])
  })

  it('agrupado: detección, filas, título del backend como cabecera y resumen del día', () => {
    const g = groupedNotice()
    expect(isGroupedNotice(g)).toBe(true)
    expect(isGroupedNotice(changeNotice())).toBe(false)
    expect(groupedItems(g).map((i) => i.activity_uuid)).toEqual(['A1', 'A2'])
    // El ancla (`activity`) no es la cabecera: se usa el título «Cambios en la agenda del dd/mm».
    expect(noticeHeadline(g)).toBe('Cambios en la agenda del 12/12')
    expect(noticeSummary(g, t)).toBe('2 cambios en la agenda del 12/12')
    const items = groupedItems(g)
    expect(groupedItemLine(items[0], t)).toBe('antes 21:00H → ahora 22:00H')
    expect(groupedItemLine(items[1], t)).toBe('cancelada (estaba prevista 12:00H · Hotel)')
  })

  it('un agrupado afecta a cada actividad de items[]; uno suelto, solo a la suya', () => {
    const g = groupedNotice()
    expect(noticeConcernsActivity(g, 'A1')).toBe(true)
    expect(noticeConcernsActivity(g, 'A2')).toBe(true)
    expect(noticeConcernsActivity(g, 'A3')).toBe(false)
    expect(noticeConcernsActivity(changeNotice(), 'A1')).toBe(true)
    expect(noticeConcernsActivity(changeNotice(), 'A2')).toBe(false)
    expect(noticeConcernsActivity(notice({ activity: null }), 'A1')).toBe(false)
  })

  it('etiquetas de las claves editables nuevas', () => {
    expect(editableKeyLabel('activity_note_line', t)).toBe('Nota para el equipo')
    expect(editableKeyLabel('activity_place_line', t)).toBe('Lugar')
    expect(editableKeyLabel('flight_change_summary', t)).toBe('Estado del vuelo')
  })
})
