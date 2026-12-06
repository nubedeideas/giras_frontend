import { describe, expect, it } from 'vitest'
import type { GooglePhone } from '@/composables/useGoogleContactsImport'
import {
  canPickPrimaryPhone,
  countPrimaryPhoneIgnored,
  defaultPrimaryPhone,
  googleImportItem,
  hasSeveralPhones,
} from './googlePhones'

const TWO: GooglePhone[] = [
  { phone: '+34915550000', label: 'work', status: 'not_mobile' },
  { phone: '+34600000001', label: 'mobile', status: 'valid' },
]

describe('googlePhones', () => {
  it('hasSeveralPhones y principal por defecto', () => {
    expect(hasSeveralPhones({ primary_phone: '', phones: TWO })).toBe(true)
    expect(hasSeveralPhones({ primary_phone: 'x', phones: [TWO[0]] })).toBe(false)
    expect(hasSeveralPhones({ primary_phone: 'x' })).toBe(false)
    expect(defaultPrimaryPhone({ primary_phone: '+34600000001', phones: TWO })).toBe('+34600000001')
    expect(defaultPrimaryPhone({ primary_phone: '', phones: TWO })).toBe('+34915550000')
  })

  it('primary_phone solo con más de un teléfono', () => {
    const c = { resource_name: 'people/c1', primary_phone: '+34600000001', phones: TWO }
    expect(googleImportItem(c, { roleUuid: 'R', primaryPhone: '+34915550000' })).toEqual({
      resource_name: 'people/c1',
      role_uuid: 'R',
      primary_phone: '+34915550000',
    })
    expect(googleImportItem({ ...c, phones: [TWO[1]] }, { roleUuid: '', primaryPhone: 'x' })).toEqual(
      { resource_name: 'people/c1', role_uuid: null }
    )
  })

  it('ya importado (contact_uuid, también sin vincular): ni selector ni primary_phone', () => {
    const c = { resource_name: 'people/c1', primary_phone: '+34600000001', phones: TWO }
    expect(canPickPrimaryPhone(c)).toBe(true)
    expect(canPickPrimaryPhone({ ...c, contact_uuid: null })).toBe(true)
    expect(canPickPrimaryPhone({ ...c, contact_uuid: 'C1' })).toBe(false)
    expect(
      googleImportItem({ ...c, contact_uuid: 'C1' }, { roleUuid: 'R', primaryPhone: '+34915550000' })
    ).toEqual({ resource_name: 'people/c1', role_uuid: 'R' })
  })

  it('cuenta los primary_phone_ignored', () => {
    expect(
      countPrimaryPhoneIgnored([
        { resource_name: 'a', contact_uuid: 'a', status: 'existing', primary_phone_ignored: true },
        { resource_name: 'b', contact_uuid: 'b', status: 'created', primary_phone_ignored: false },
        { resource_name: 'c', contact_uuid: 'c', status: 'created' },
      ])
    ).toBe(1)
  })
})
