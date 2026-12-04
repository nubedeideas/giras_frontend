import { describe, expect, it } from 'vitest'
import { DateTime } from 'luxon'
import { formatAdminInstant, formatTourDay, groupToursByOwner } from './adminTours'
import { adminTourItem } from '@/test/adminTours'

describe('groupToursByOwner', () => {
  it('agrupa los tramos seguidos del mismo dueño en el orden de la API', () => {
    const a = { uuid: 'U1', email: 'ana@x.es', full_name: 'Ana' }
    const b = { uuid: 'U2', email: 'bea@x.es', full_name: 'Bea' }
    const groups = groupToursByOwner([
      adminTourItem({ uuid: 'T1', owner: a }),
      adminTourItem({ uuid: 'T2', owner: a }),
      adminTourItem({ uuid: 'T3', owner: b }),
    ])
    expect(groups.map((g) => [g.owner.email, g.items.map((i) => i.uuid)])).toEqual([
      ['ana@x.es', ['T1', 'T2']],
      ['bea@x.es', ['T3']],
    ])
    expect(groupToursByOwner([])).toEqual([])
  })
})

describe('formatTourDay', () => {
  const now = DateTime.fromISO('2026-12-04T12:00:00Z')

  it('fecha corta sin año si es el año en curso, con año si no', () => {
    expect(formatTourDay('2026-12-07', 'es', now)).toMatch(/^7 dic/)
    expect(formatTourDay('2027-01-15', 'es', now)).toMatch(/2027/)
    expect(formatTourDay('2026-12-07', 'en', now)).toMatch(/^7 Dec/)
  })

  it('vacía sin fecha o con fecha no válida', () => {
    expect(formatTourDay(null, 'es', now)).toBe('')
    expect(formatTourDay('nope', 'es', now)).toBe('')
  })
})

describe('formatAdminInstant', () => {
  it('pasa el instante UTC a la zona de la gira', () => {
    expect(formatAdminInstant('2026-12-04T17:30:00Z', 'es', 'Europe/Madrid')).toContain('18:30')
    expect(formatAdminInstant(null, 'es')).toBe('')
  })
})
