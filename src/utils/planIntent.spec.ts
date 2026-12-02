import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PLAN_INTENT_KEY,
  PLAN_INTENT_MAX_AGE_MS,
  clearPlanIntent,
  parsePlanIntent,
  peekPlanIntent,
  savePlanIntent,
} from './planIntent'

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('planIntent', () => {
  it('guarda y lee sin consumir', () => {
    savePlanIntent('premium', 1000)
    expect(peekPlanIntent(2000)).toBe('premium')
    expect(peekPlanIntent(2000)).toBe('premium')
    clearPlanIntent()
    expect(peekPlanIntent(2000)).toBeNull()
  })

  it('caduca a las 24 h y la borra', () => {
    savePlanIntent('starter', 0)
    expect(peekPlanIntent(PLAN_INTENT_MAX_AGE_MS)).toBe('starter')
    expect(peekPlanIntent(PLAN_INTENT_MAX_AGE_MS + 1)).toBeNull()
    expect(localStorage.getItem(PLAN_INTENT_KEY)).toBeNull()
  })

  it('JSON corrupto o plan no válido → null y se borra', () => {
    localStorage.setItem(PLAN_INTENT_KEY, '{no json')
    expect(peekPlanIntent()).toBeNull()
    expect(localStorage.getItem(PLAN_INTENT_KEY)).toBeNull()
    localStorage.setItem(PLAN_INTENT_KEY, JSON.stringify({ plan: 'free', savedAt: Date.now() }))
    expect(peekPlanIntent()).toBeNull()
  })

  it.each([['free'], ['foo'], [''], ['Premium'], [['premium']], [undefined], [null]])(
    'código no válido %j → null',
    (value) => {
      expect(parsePlanIntent(value)).toBeNull()
    }
  )

  it('acepta starter, premium y custom', () => {
    expect(['starter', 'premium', 'custom'].map(parsePlanIntent)).toEqual([
      'starter',
      'premium',
      'custom',
    ])
  })

  it('sin localStorage (prerender) no lanza', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(() => savePlanIntent('premium')).not.toThrow()
    expect(peekPlanIntent()).toBeNull()
    expect(() => clearPlanIntent()).not.toThrow()
  })

  it('almacenamiento que lanza no rompe', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
    })
    expect(() => savePlanIntent('premium')).not.toThrow()
    expect(peekPlanIntent()).toBeNull()
  })
})
