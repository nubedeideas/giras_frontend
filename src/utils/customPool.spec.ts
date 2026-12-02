import { describe, expect, it } from 'vitest'
import { DateTime } from 'luxon'
import { poolSummary } from '@/test/customPools'
import {
  customPoolProblem,
  daysUntil,
  formatPoolDate,
  isRenewalDue,
  poolDateFromInput,
  poolDateInputValue,
} from './customPool'
import { customPoolBadge } from './statusBadge'

describe('customPool utils', () => {
  it('fecha del plan en hora de Madrid, es y en', () => {
    expect(formatPoolDate('2027-12-02T12:00:00Z', 'es')).toBe('2 de diciembre de 2027')
    expect(formatPoolDate('2027-12-02T12:00:00Z', 'en')).toBe('2 December 2027')
    // 23:30 UTC ya es el día siguiente en Madrid.
    expect(formatPoolDate('2027-12-02T23:30:00Z', 'es')).toBe('3 de diciembre de 2027')
    expect(formatPoolDate(null, 'es')).toBe('')
  })

  it('input de fecha: conserva la hora del vencimiento anterior', () => {
    expect(poolDateInputValue('2027-12-02T12:00:00Z')).toBe('2027-12-02')
    expect(poolDateFromInput('2028-01-15', '2027-12-02T12:00:00Z')).toBe('2028-01-15T12:00:00Z')
    expect(poolDateFromInput('2028-01-15', null)).toBe('2028-01-15T22:59:59Z')
    expect(poolDateFromInput('', null)).toBeNull()
  })

  it('días hasta el vencimiento y ventana de renovación de 30 días', () => {
    const now = DateTime.fromISO('2027-11-25T12:00:00Z')
    expect(daysUntil('2027-12-02T12:00:00Z', now)).toBe(7)
    expect(daysUntil('2027-01-01T12:00:00Z', now)).toBe(0)
    // Días naturales en Madrid: a las 23:30 del 1 de diciembre, el 2 es «mañana».
    expect(daysUntil('2027-12-02T08:00:00Z', DateTime.fromISO('2027-12-01T22:30:00Z'))).toBe(1)
    expect(daysUntil('2027-12-02T22:00:00Z', DateTime.fromISO('2027-12-02T06:00:00Z'))).toBe(0)
    expect(isRenewalDue(poolSummary(), now)).toBe(true)
    expect(isRenewalDue(poolSummary(), DateTime.fromISO('2027-06-01T12:00:00Z'))).toBe(false)
    expect(isRenewalDue(poolSummary({ state: 'expired' }), now)).toBe(false)
    expect(isRenewalDue(poolSummary({ valid_until: null }), now)).toBe(false)
  })

  it('motivo de bloqueo de una gira Custom', () => {
    expect(customPoolProblem({ plan_code: 'starter', custom_pool: null })).toBeNull()
    expect(customPoolProblem({ plan_code: 'custom', custom_pool: poolSummary() })).toBeNull()
    expect(customPoolProblem({ plan_code: 'custom', custom_pool: null })).toBe('no_pool')
    expect(
      customPoolProblem({ plan_code: 'custom', custom_pool: poolSummary({ state: 'expired' }) })
    ).toBe('expired')
    expect(
      customPoolProblem({
        plan_code: 'custom',
        custom_pool: poolSummary({ state: 'pending_payment' }),
      })
    ).toBe('pending_payment')
  })

  it('badge por estado del pool', () => {
    expect(customPoolBadge('active')).toBe('sent')
    expect(customPoolBadge('scheduled')).toBe('scheduled')
    expect(customPoolBadge('pending_payment')).toBe('pending')
    expect(customPoolBadge('expired')).toBe('failed')
    expect(customPoolBadge('cancelled')).toBe('off')
  })
})
