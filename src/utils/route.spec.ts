import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { hasDestinationOr, routeLabel, type RouteTranslate } from './route'

const t: RouteTranslate = (key, named) => i18n.global.t(key, named ?? {})

afterEach(() => {
  i18n.global.locale.value = 'es'
})

describe('routeLabel', () => {
  it.each([
    ['es', 'Hotel', 'Pabellón', true, 'Hotel → Pabellón'],
    ['es', 'Hotel', 'Pabellón', false, 'Hotel → Pabellón'],
    ['es', 'Hotel', '', true, 'Desde Hotel'],
    ['es', '', 'Pabellón', true, 'Hasta Pabellón'],
    ['es', 'Hotel', '', false, 'Hotel'],
    ['es', '', 'Pabellón', false, 'Pabellón'],
    ['es', '', '', true, ''],
    ['es', '', '', false, ''],
    ['en', 'Hotel', 'Arena', true, 'Hotel → Arena'],
    ['en', 'Hotel', '', true, 'From Hotel'],
    ['en', '', 'Arena', true, 'To Arena'],
    ['en', 'Hotel', '', false, 'Hotel'],
    ['en', '', 'Arena', false, 'Arena'],
    ['en', '', '', true, ''],
  ] as const)('%s: «%s» / «%s» (has_destination %s) → «%s»', (locale, from, to, has, out) => {
    i18n.global.locale.value = locale
    expect(routeLabel(t, from, to, has)).toBe(out)
  })

  it('recorta espacios y trata null/undefined como vacío', () => {
    expect(routeLabel(t, '  Hotel  ', '   ', true)).toBe('Desde Hotel')
    expect(routeLabel(t, null, ' Sala ', true)).toBe('Hasta Sala')
    expect(routeLabel(t, undefined, undefined, true)).toBe('')
    expect(routeLabel(t, ' A ', ' B ', false)).toBe('A → B')
  })
})

describe('hasDestinationOr', () => {
  it('usa el flag del backend si viene', () => {
    expect(hasDestinationOr(true, '')).toBe(true)
    expect(hasDestinationOr(false, 'Sala')).toBe(false)
  })

  it('sin flag (backend anterior), lo deduce del destino', () => {
    expect(hasDestinationOr(undefined, 'Sala')).toBe(true)
    expect(hasDestinationOr(undefined, '  ')).toBe(false)
    expect(hasDestinationOr(null, '')).toBe(false)
  })
})
