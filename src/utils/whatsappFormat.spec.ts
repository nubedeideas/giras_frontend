import { describe, expect, it } from 'vitest'
import es from '@/i18n/es'
import en from '@/i18n/en'
import {
  WA_VARIABLE_KEYS,
  parseWhatsApp,
  variableLabelKey,
  type TextToken,
  type Token,
} from './whatsappFormat'

function txt(text: string, style: Partial<TextToken> = {}): TextToken {
  return { kind: 'text', text, bold: false, italic: false, strike: false, ...style }
}

const BR: Token = { kind: 'br' }

describe('parseWhatsApp', () => {
  it('texto plano en un solo token', () => {
    expect(parseWhatsApp('Hola equipo')).toEqual([txt('Hola equipo')])
  })

  it('negrita, cursiva y tachado', () => {
    expect(parseWhatsApp('Vuelo *IB3166* sale')).toEqual([
      txt('Vuelo '),
      txt('IB3166', { bold: true }),
      txt(' sale'),
    ])
    expect(parseWhatsApp('_aprox._')).toEqual([txt('aprox.', { italic: true })])
    expect(parseWhatsApp('~10:00~ 11:00')).toEqual([txt('10:00', { strike: true }), txt(' 11:00')])
  })

  it('anidados simples', () => {
    expect(parseWhatsApp('*Hola _tú_ ya*')).toEqual([
      txt('Hola ', { bold: true }),
      txt('tú', { bold: true, italic: true }),
      txt(' ya', { bold: true }),
    ])
  })

  it('asteriscos sueltos o sin pareja se quedan como texto', () => {
    expect(parseWhatsApp('2 * 3 * 4')).toEqual([txt('2 * 3 * 4')])
    expect(parseWhatsApp('*sin cerrar')).toEqual([txt('*sin cerrar')])
    expect(parseWhatsApp('**')).toEqual([txt('**')])
    expect(parseWhatsApp('a*b*c')).toEqual([txt('a*b*c')])
    expect(parseWhatsApp('nombre_de_archivo')).toEqual([txt('nombre_de_archivo')])
    expect(parseWhatsApp('*hola *')).toEqual([txt('*hola *')])
  })

  it('saltos de línea como tokens y el formato no cruza líneas', () => {
    expect(parseWhatsApp('Hola\n\n*Mañana*')).toEqual([
      txt('Hola'),
      BR,
      BR,
      txt('Mañana', { bold: true }),
    ])
    expect(parseWhatsApp('*uno\ndos*')).toEqual([txt('*uno'), BR, txt('dos*')])
    expect(parseWhatsApp('a\r\nb')).toEqual([txt('a'), BR, txt('b')])
  })

  it('no interpreta HTML: lo deja como texto', () => {
    expect(parseWhatsApp('<b>x</b>')).toEqual([txt('<b>x</b>')])
  })

  it('texto vacío → sin tokens', () => {
    expect(parseWhatsApp('')).toEqual([])
  })
})

describe('variableLabelKey', () => {
  it('claves conocidas → waPreview.vars.<clave>; desconocidas → null', () => {
    expect(variableLabelKey('recipient_name')).toBe('waPreview.vars.recipient_name')
    expect(variableLabelKey('otra_cosa')).toBeNull()
  })

  it('cada clave del mapa tiene texto en es y en', () => {
    const esVars = (es as { waPreview: { vars: Record<string, string> } }).waPreview.vars
    const enVars = (en as { waPreview: { vars: Record<string, string> } }).waPreview.vars
    for (const key of WA_VARIABLE_KEYS) {
      expect(esVars[key], key).toBeTruthy()
      expect(enVars[key], key).toBeTruthy()
    }
  })
})
