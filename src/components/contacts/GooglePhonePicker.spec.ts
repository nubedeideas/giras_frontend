import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import type { GooglePhone } from '@/composables/useGoogleContactsImport'
import GooglePhonePicker from './GooglePhonePicker.vue'

const PHONES: GooglePhone[] = [
  { phone: '+34915550000', label: 'work', status: 'not_mobile' },
  { phone: '+34600000001', label: 'mobile', status: 'valid' },
  { phone: '12', label: '', status: 'invalid' },
]

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('GooglePhonePicker', () => {
  it('preselecciona el modelValue y pinta el tipo de cada número', () => {
    const w = mount(GooglePhonePicker, {
      props: { phones: PHONES, modelValue: '+34600000001', name: 'p1' },
      global: { plugins: [i18n] },
    })
    const radios = w.findAll('input[type="radio"]')
    expect(radios.map((r) => (r.element as HTMLInputElement).checked)).toEqual([false, true, false])
    const options = w.findAll('[data-test="google-phone-option"]')
    expect(options[0].text()).toContain('Fijo: WhatsApp no llegará')
    expect(options[0].find('[data-status="pending"]').exists()).toBe(true)
    expect(options[1].text()).toContain('Móvil')
    expect(options[1].find('[data-status="sent"]').exists()).toBe(true)
    expect(options[2].find('[data-status="failed"]').text()).toBe('No válido')
    expect(w.text()).toContain('Teléfono para los avisos')
  })

  it('emite el número elegido', async () => {
    const w = mount(GooglePhonePicker, {
      props: { phones: PHONES, modelValue: '+34600000001', name: 'p1' },
      global: { plugins: [i18n] },
    })
    await w.findAll('input[type="radio"]')[0].setValue(true)
    expect(w.emitted('update:modelValue')).toEqual([['+34915550000']])
  })
})
