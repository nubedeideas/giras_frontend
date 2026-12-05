import { describe, expect, it } from 'vitest'
import { DateTime } from 'luxon'
import {
  defaultUsageRange,
  parseUsageQuery,
  sortUsageUsers,
  totalFailed,
  usageRangeError,
} from './adminUsage'
import { usageUserRow } from '@/test/adminUsage'

describe('adminUsage', () => {
  it('rango por defecto: últimos 30 días UTC con hoy incluido', () => {
    // 00:30 en Madrid del 15 de diciembre = 23:30 UTC del 14: manda el día UTC.
    const now = DateTime.fromISO('2026-12-14T23:30:00Z')
    expect(defaultUsageRange(now)).toEqual({ from: '2026-11-15', to: '2026-12-14' })
  })

  it('usageRangeError: invertido, más de 366 días y válido', () => {
    expect(usageRangeError('2026-12-02', '2026-12-01')).toBe('inverted')
    expect(usageRangeError('2026-01-01', '2026-12-31')).toBeNull() // 365 días
    expect(usageRangeError('2024-01-01', '2024-12-31')).toBeNull() // 366 días (bisiesto)
    expect(usageRangeError('2025-01-01', '2026-01-02')).toBe('tooLong') // 367 días
    expect(usageRangeError('2026-12-01', '2026-12-01')).toBeNull()
  })

  it('parseUsageQuery: valores válidos tal cual, el resto por defecto', () => {
    const defaults = { from: '2026-11-15', to: '2026-12-14' }
    expect(
      parseUsageQuery(
        { from: '2026-11-01', to: 'mal', channel: 'sms', origin: 'rule', user: 'U1', tour: ['T1'] },
        defaults
      )
    ).toEqual({
      from: '2026-11-01',
      to: '2026-12-14',
      channel: '',
      origin: 'rule',
      search: '',
      user: 'U1',
      tour: 'T1',
    })
    expect(parseUsageQuery({ from: '2026-02-30' }, defaults).from).toBe('2026-11-15')
  })

  it('sin from y con to válido: los 30 días que acaban en to (como parse_range)', () => {
    const defaults = { from: '2026-11-15', to: '2026-12-14' }
    expect(parseUsageQuery({ to: '2026-06-30' }, defaults)).toMatchObject({
      from: '2026-06-01',
      to: '2026-06-30',
    })
    expect(parseUsageQuery({ from: 'mal', to: '2026-06-30' }, defaults).from).toBe('2026-06-01')
  })

  it('sortUsageUsers: por columna en los dos sentidos; IA sin registro siempre al final', () => {
    const a = usageUserRow({
      user: { uuid: 'A', email: 'b@x.es', full_name: '' },
      sent: { whatsapp: 5, email: 0, in_app: 0 },
      ai_cost_usd: null,
    })
    const b = usageUserRow({
      user: { uuid: 'B', email: 'a@x.es', full_name: '' },
      sent: { whatsapp: 50, email: 0, in_app: 0 },
      ai_cost_usd: '0.10',
    })
    const c = usageUserRow({
      user: { uuid: 'C', email: 'c@x.es', full_name: '' },
      sent: { whatsapp: 1, email: 0, in_app: 0 },
      ai_cost_usd: '0.50',
    })
    const ids = (rows: ReturnType<typeof usageUserRow>[]) => rows.map((r) => r.user.uuid)
    expect(ids(sortUsageUsers([a, b, c], 'whatsapp', 'desc'))).toEqual(['B', 'A', 'C'])
    expect(ids(sortUsageUsers([a, b, c], 'whatsapp', 'asc'))).toEqual(['C', 'A', 'B'])
    expect(ids(sortUsageUsers([a, b, c], 'user', 'asc'))).toEqual(['B', 'A', 'C'])
    expect(ids(sortUsageUsers([a, b, c], 'ai', 'desc'))).toEqual(['C', 'B', 'A'])
    expect(ids(sortUsageUsers([a, b, c], 'ai', 'asc'))).toEqual(['B', 'C', 'A'])
  })

  it('totalFailed suma los tres canales', () => {
    expect(totalFailed(usageUserRow({ failed: { whatsapp: 2, email: 3, in_app: 1 } }))).toBe(6)
  })
})
