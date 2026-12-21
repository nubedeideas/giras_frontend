import { describe, expect, it } from 'vitest'
import { isAsciiEmail } from './asciiEmail'

describe('isAsciiEmail', () => {
  it('acepta emails ASCII con formato básico', () => {
    expect(isAsciiEmail('tm@giras.pro')).toBe(true)
    expect(isAsciiEmail('nombre.apellido+gira@sub.dominio.es')).toBe(true)
    expect(isAsciiEmail('TM@GIRAS.PRO')).toBe(true)
  })

  it('ignora los espacios de los extremos', () => {
    expect(isAsciiEmail('  tm@giras.pro \n')).toBe(true)
  })

  it('rechaza tildes, eñes y otros caracteres no ASCII', () => {
    expect(isAsciiEmail('josé@giras.pro')).toBe(false)
    expect(isAsciiEmail('tm@españa.es')).toBe(false)
    expect(isAsciiEmail('tm@giras.pró')).toBe(false)
    expect(isAsciiEmail('tm＠giras.pro')).toBe(false)
    expect(isAsciiEmail('tm@giras.pro\u200b')).toBe(false)
  })

  it('rechaza formatos incompletos o con espacios internos', () => {
    expect(isAsciiEmail('')).toBe(false)
    expect(isAsciiEmail('tm')).toBe(false)
    expect(isAsciiEmail('tm@giras')).toBe(false)
    expect(isAsciiEmail('@giras.pro')).toBe(false)
    expect(isAsciiEmail('tm@.pro')).toBe(false)
    expect(isAsciiEmail('tm@@giras.pro')).toBe(false)
    expect(isAsciiEmail('t m@giras.pro')).toBe(false)
    expect(isAsciiEmail('tm@giras.p')).toBe(false)
  })
})
