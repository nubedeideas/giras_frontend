import { beforeEach, describe, expect, it } from 'vitest'
import {
  PENDING_KEY,
  PENDING_MAX_AGE_MS,
  isGooglePurpose,
  savePending,
  takePending,
  takePendingResult,
} from './googleOAuth'

beforeEach(() => {
  sessionStorage.clear()
})

describe('googleOAuth', () => {
  it('takePending acepta el propósito sheets (F4) y descarta los desconocidos', () => {
    const now = Date.now()
    savePending({ kind: 'connect', state: 'S', purpose: 'sheets', returnTo: '/tour', createdAt: now })
    expect(takePending(now)).toMatchObject({ purpose: 'sheets', returnTo: '/tour' })
    expect(sessionStorage.getItem(PENDING_KEY)).toBeNull()

    sessionStorage.setItem(
      PENDING_KEY,
      JSON.stringify({ kind: 'connect', state: 'S', purpose: 'drive', createdAt: now })
    )
    expect(takePending(now)?.purpose).toBeUndefined()
  })

  it('takePendingResult distingue el pending caducado del que no hay (F5b-1)', () => {
    const now = Date.now()
    savePending({ kind: 'connect', state: 'S', purpose: 'calendar', createdAt: now })
    expect(takePendingResult(now + PENDING_MAX_AGE_MS)).toMatchObject({
      pending: { kind: 'connect', state: 'S' },
      expired: false,
    })

    savePending({ kind: 'login', state: 'L', createdAt: now })
    expect(takePendingResult(now + PENDING_MAX_AGE_MS + 1)).toEqual({
      pending: null,
      expired: true,
      expiredKind: 'login',
    })
    expect(sessionStorage.getItem(PENDING_KEY)).toBeNull()

    // Sin pending, o con uno que no tiene la forma esperada: no es "caducado".
    expect(takePendingResult(now)).toEqual({ pending: null, expired: false, expiredKind: null })
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ kind: 'otro', state: 'S', createdAt: 0 }))
    expect(takePendingResult(now).expired).toBe(false)
    // `takePending` sigue devolviendo `null` con el caducado.
    savePending({ kind: 'connect', state: 'S', createdAt: now })
    expect(takePending(now + PENDING_MAX_AGE_MS + 1)).toBeNull()
  })

  it('isGooglePurpose', () => {
    expect(['calendar', 'contacts', 'sheets'].every(isGooglePurpose)).toBe(true)
    expect(isGooglePurpose('drive')).toBe(false)
    expect(isGooglePurpose(undefined)).toBe(false)
  })
})
