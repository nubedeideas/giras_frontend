import { beforeEach, describe, expect, it } from 'vitest'
import {
  POST_LOGIN_REDIRECT_KEY,
  POST_LOGIN_REDIRECT_MAX_AGE_MS,
  consumePostLoginRedirect,
  isAllowedPostLoginPath,
  savePostLoginRedirect,
} from './postLoginRedirect'

const NOW = 1_800_000_000_000
const PATH = `/tours/acciones/${'a'.repeat(30)}_-Z9`

beforeEach(() => {
  localStorage.clear()
})

describe('postLoginRedirect', () => {
  it('guarda y consume la ruta una sola vez', () => {
    savePostLoginRedirect(PATH, NOW)
    expect(consumePostLoginRedirect(NOW + 1000)).toBe(PATH)
    expect(localStorage.getItem(POST_LOGIN_REDIRECT_KEY)).toBeNull()
    expect(consumePostLoginRedirect(NOW + 2000)).toBeNull()
  })

  it('caduca a los 30 min y la borra igualmente', () => {
    savePostLoginRedirect(PATH, NOW)
    expect(consumePostLoginRedirect(NOW + POST_LOGIN_REDIRECT_MAX_AGE_MS)).toBe(PATH)
    savePostLoginRedirect(PATH, NOW)
    expect(consumePostLoginRedirect(NOW + POST_LOGIN_REDIRECT_MAX_AGE_MS + 1)).toBeNull()
    expect(localStorage.getItem(POST_LOGIN_REDIRECT_KEY)).toBeNull()
  })

  it.each([
    '/settings',
    '//evil.com',
    'https://evil.com/tours/acciones/aaaaaaaaaaaaaaaaaaaaaaaa',
    '/tours/acciones/../x',
    `/tours/acciones/../${'a'.repeat(24)}`,
    '/tours/acciones/short',
    `/tours/acciones/${'a'.repeat(65)}`,
    `/tours/acciones/${'a'.repeat(24)}?next=/settings`,
    `/tours/acciones/${'a'.repeat(24)}/extra`,
  ])('lista blanca: rechaza %s', (path) => {
    expect(isAllowedPostLoginPath(path)).toBe(false)
    savePostLoginRedirect(path, NOW)
    expect(localStorage.getItem(POST_LOGIN_REDIRECT_KEY)).toBeNull()
  })

  it('rechaza al consumir una ruta manipulada en localStorage', () => {
    localStorage.setItem(
      POST_LOGIN_REDIRECT_KEY,
      JSON.stringify({ path: '//evil.com', exp: NOW + 60_000 })
    )
    expect(consumePostLoginRedirect(NOW)).toBeNull()
    expect(localStorage.getItem(POST_LOGIN_REDIRECT_KEY)).toBeNull()
  })

  it('JSON corrupto: null y lo borra', () => {
    localStorage.setItem(POST_LOGIN_REDIRECT_KEY, '{nope')
    expect(consumePostLoginRedirect(NOW)).toBeNull()
    expect(localStorage.getItem(POST_LOGIN_REDIRECT_KEY)).toBeNull()
  })
})
