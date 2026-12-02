import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import Showcase from './showcase.vue'

const mountShowcase = () => mount(Showcase, { global: { plugins: [i18n] } })

describe('landing showcase', () => {
  afterEach(() => {
    i18n.global.locale.value = 'es'
  })

  it('el paso 1 reutiliza el mockup de WhatsApp del hero', () => {
    const wrapper = mountShowcase()
    expect(wrapper.findComponent({ name: 'WhatsappMockup' }).exists()).toBe(true)
    expect(wrapper.text()).toContain('Ver mi día')
  })

  it('el paso 2 enseña las fuentes de importación y las actividades del día', async () => {
    const wrapper = mountShowcase()
    await wrapper.findAll('button[aria-pressed]')[1].trigger('click')
    const text = wrapper.text()
    for (const source of ['Excel', 'PDF', 'Foto', 'iCal', 'Calendario']) expect(text).toContain(source)
    expect(text).toContain('Diciembre 2026')
    expect(text).toContain('Show · Palau Sant Jordi')
    expect(wrapper.findAll('.bg-\\[\\#d4f25a\\]').length).toBe(1)
  })

  it('el paso 3 enseña regla, grupos, canales y envíos, y en inglés no deja texto en español', async () => {
    i18n.global.locale.value = 'en'
    const wrapper = mountShowcase()
    await wrapper.findAll('button[aria-pressed]')[2].trigger('click')
    const text = wrapper.text()
    expect(text).toContain('Rule · Soundcheck')
    for (const group of ['Technicians · 6', 'Musicians · 8']) expect(text).toContain(group)
    expect(text).toContain('WhatsApp')
    expect(text).toContain('Day sheet')
    expect(text).not.toMatch(/Prueba de sonido|Técnicos|google/i)
  })
})
