import { beforeEach, describe, expect, it } from 'vitest'
import {
  LOGIN_PENDING_KEY,
  normalizeLoginCode,
  readLoginPending,
  saveLoginPending,
} from './loginPending'

const NOW = Date.parse('2026-12-21T10:00:00Z')

beforeEach(() => localStorage.clear())

describe('gs_login_pending', () => {
  it('vigente durante 10 minutos', () => {
    saveLoginPending('tm@giras.pro', NOW)
    expect(readLoginPending(NOW + 9 * 60 * 1000)).toEqual({ email: 'tm@giras.pro', at: NOW })
  })

  it('caducado a los 10 minutos: null y se borra', () => {
    saveLoginPending('tm@giras.pro', NOW)
    expect(readLoginPending(NOW + 10 * 60 * 1000)).toBeNull()
    expect(localStorage.getItem(LOGIN_PENDING_KEY)).toBeNull()
  })

  it('roto o del futuro: null', () => {
    localStorage.setItem(LOGIN_PENDING_KEY, '{nope')
    expect(readLoginPending(NOW)).toBeNull()
    saveLoginPending('tm@giras.pro', NOW + 60_000)
    expect(readLoginPending(NOW)).toBeNull()
  })
})

describe('normalizeLoginCode', () => {
  it.each([
    ['123456', '123456'],
    ['123 456', '123456'],
    [' 123456 ', '123456'],
    ['12345', null],
    ['1234567', null],
    ['12a456', null],
    ['１２３４５６', null],
  ])('%j → %j', (input, expected) => {
    expect(normalizeLoginCode(input)).toBe(expected)
  })
})
