import { describe, expect, it } from 'vitest'
import { formatAdminDay, parseUsersQuery } from './adminUsers'

describe('parseUsersQuery', () => {
  it('sin nada: clientes, sin plan, por email y sin «solo con pagos»', () => {
    expect(parseUsersQuery({})).toEqual({
      search: '',
      scope: 'clients',
      plan: '',
      ordering: 'email',
      hasPayments: false,
      user: '',
    })
  })

  it('lee valores válidos', () => {
    expect(
      parseUsersQuery({
        search: ' ana ',
        scope: 'all',
        plan: 'custom',
        ordering: '-last_payment',
        has_payments: 'true',
        user: 'U1',
      })
    ).toEqual({
      search: 'ana',
      scope: 'all',
      plan: 'custom',
      ordering: '-last_payment',
      hasPayments: true,
      user: 'U1',
    })
  })

  it('valores desconocidos o repetidos caen en el valor por defecto', () => {
    const q = parseUsersQuery({
      scope: 'nope',
      ordering: 'paid',
      has_payments: '1',
      user: ['a', 'b'],
    })
    expect(q).toMatchObject({
      scope: 'clients',
      ordering: 'email',
      hasPayments: false,
      user: '',
    })
  })
})

describe('parseUsersQuery: plan', () => {
  it('acepta cualquier código no vacío (planes nuevos incluidos); vacío o repetido, sin plan', () => {
    expect(parseUsersQuery({ plan: 'enterprise' }).plan).toBe('enterprise')
    expect(parseUsersQuery({ plan: 'starter' }).plan).toBe('starter')
    expect(parseUsersQuery({ plan: ' ' }).plan).toBe('')
    expect(parseUsersQuery({ plan: ['free', 'custom'] }).plan).toBe('')
  })
})

describe('formatAdminDay', () => {
  it('día UTC con año, vacío si no es válido', () => {
    // 23:30 UTC sigue siendo el día 2 aunque el runner esté en otra zona.
    expect(formatAdminDay('2026-12-02T23:30:00Z', 'es')).toMatch(/^2 dic 2026$/)
    expect(formatAdminDay('2026-12-02T23:30:00Z', 'en')).toBe('2 Dec 2026')
    expect(formatAdminDay(null, 'es')).toBe('')
    expect(formatAdminDay('nope', 'es')).toBe('')
  })
})
