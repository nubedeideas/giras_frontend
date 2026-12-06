import { describe, expect, it } from 'vitest'
import type { Contact } from '@/types'
import { ApiError } from './apiClient'
import {
  buildEmailRows,
  buildPhoneRows,
  phonesPayload,
  samePhone,
  setPrimaryPhoneErrorKey,
} from './contactForm'

function c(over: Partial<Contact>): Contact {
  return {
    uuid: 'u',
    contact_type: 'person',
    first_name: 'A',
    last_name: 'B',
    full_name: 'A B',
    primary_email: '',
    primary_phone: '',
    is_favorite: false,
    is_emergency: false,
    ...over,
  }
}

describe('contactForm', () => {
  it('samePhone reconoce el mismo número con espacios o con 00', () => {
    expect(samePhone('+34 600 000 001', '+34600000001')).toBe(true)
    expect(samePhone('0034600000001', '+34600000001')).toBe(true)
    expect(samePhone('+34600000002', '+34600000001')).toBe(false)
    expect(samePhone('', '')).toBe(false)
  })

  it('sin principal y con filas, la primera fila pasa a principal', () => {
    const rows = buildPhoneRows(
      c({ phones: [{ id: 1, phone: '+34600000002', label: 'home', is_primary: false }] })
    )
    expect(rows.map((r) => [r.phone, r.is_primary])).toEqual([['+34600000002', true]])
  })

  it('sin teléfonos ni emails deja una fila vacía marcada como principal', () => {
    expect(buildPhoneRows(c({})).map((r) => [r.phone, r.is_primary])).toEqual([['', true]])
    expect(buildEmailRows(c({})).map((r) => [r.email, r.is_primary])).toEqual([['', true]])
  })

  it('el payload quita los vacíos y deja un único principal', () => {
    const rows = buildPhoneRows(c({ primary_phone: '+34600000001' }))
    rows.push({ id: -99, phone: '  ', label: 'mobile', is_primary: false })
    rows[0].phone = ''
    rows.push({ id: -98, phone: '+34600000003', label: 'other', is_primary: false })
    expect(phonesPayload(rows)).toEqual([
      { phone: '+34600000003', label: 'other', is_primary: true },
    ])
  })
})

describe('setPrimaryPhoneErrorKey', () => {
  const wrapped = (details: Record<string, unknown>) =>
    new ApiError(400, { success: false, error: { message: 'x', status_code: 400, details } })

  it('código en details.code (lista)', () => {
    expect(setPrimaryPhoneErrorKey(wrapped({ phone: ['m'], code: ['invalid_phone'] }))).toBe(
      'contacts.phones.errors.invalid_phone'
    )
    expect(setPrimaryPhoneErrorKey(wrapped({ phone: ['m'], code: ['phone_not_found'] }))).toBe(
      'contacts.phones.errors.phone_not_found'
    )
  })

  it('solo el mensaje en details.phone: se deduce por el estado del teléfono elegido', () => {
    expect(setPrimaryPhoneErrorKey(wrapped({ phone: ['m'] }), 'valid')).toBe(
      'contacts.phones.errors.phone_not_found'
    )
    expect(setPrimaryPhoneErrorKey(wrapped({ phone: ['m'] }), 'invalid')).toBe(
      'contacts.phones.errors.invalid_phone'
    )
  })

  it('el resto, genérico', () => {
    expect(setPrimaryPhoneErrorKey(new ApiError(500, { detail: 'x' }))).toBe(
      'contacts.phones.errors.generic'
    )
    expect(setPrimaryPhoneErrorKey(new Error('x'))).toBe('contacts.phones.errors.generic')
  })
})
