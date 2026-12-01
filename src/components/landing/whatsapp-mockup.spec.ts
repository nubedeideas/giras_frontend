import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import WhatsappMockup from './whatsapp-mockup.vue'

describe('whatsapp mockup', () => {
  afterEach(() => {
    i18n.global.locale.value = 'es'
  })

  it('enseña el icono de Giras, las tres horas clave, el CTA y la respuesta del crew', () => {
    i18n.global.locale.value = 'es'
    const wrapper = mount(WhatsappMockup, { global: { plugins: [i18n] } })
    expect(wrapper.find('img[src="/assets/giras_icon.svg"]').exists()).toBe(true)
    const text = wrapper.text()
    for (const time of ['08:00', '11:35', '21:30']) expect(text).toContain(time)
    expect(text).toContain('Ver mi día')
    expect(text).toContain('✅ Leído')
    expect(text).toContain('16:15')
    const reply = wrapper.find('.ml-auto')
    expect(reply.text()).toContain('Leído')
    expect(text).not.toMatch(/google/i)
  })

  it('en inglés tampoco menciona a Google', () => {
    i18n.global.locale.value = 'en'
    const wrapper = mount(WhatsappMockup, { global: { plugins: [i18n] } })
    const text = wrapper.text()
    expect(text).toContain('View my day')
    expect(text).toContain('Read')
    expect(text).not.toMatch(/google/i)
  })
})
