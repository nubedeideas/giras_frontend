import { afterEach, describe, expect, it } from 'vitest'
import { RouterLinkStub, mount } from '@vue/test-utils'
import i18n from '@/i18n'
import Showcase from './showcase.vue'

const mountShowcase = () =>
  mount(Showcase, { global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } } })

describe('landing showcase', () => {
  afterEach(() => {
    i18n.global.locale.value = 'es'
  })

  it('los pasos van en orden: agenda, notificación y day sheet', () => {
    const titles = mountShowcase()
      .findAll('button[aria-pressed] h3')
      .map((h) => h.text())
    expect(titles).toEqual([
      'Tu agenda, de cualquier fuente',
      'Notificación automática',
      'Day sheet cada noche',
    ])
  })

  it('el H2 nombra los tres pasos y enlaza al artículo del day sheet', () => {
    const wrapper = mountShowcase()
    expect(wrapper.find('h2').text().replace(/\s+/g, ' ')).toBe(
      'Importa, avisa y envía el day sheet cada día'
    )
    const link = wrapper
      .findAllComponents(RouterLinkStub)
      .find((l) => l.attributes('data-testid') === 'showcase-day-sheet-link')!
    expect(link.props('to')).toBe('/blog/que-es-un-day-sheet')
    expect(link.text()).toContain('Qué es un day sheet')
  })

  it('el aria-label y el aria-current del paso van en el botón, no en el envoltorio', async () => {
    const wrapper = mountShowcase()
    const buttons = wrapper.findAll('button[aria-pressed]')
    expect(buttons[0].attributes('aria-current')).toBe('step')
    expect(buttons[0].attributes('aria-label')).toBe(
      'Paso 1 de 3: Tu agenda, de cualquier fuente'
    )
    expect(buttons[1].attributes('aria-current')).toBeUndefined()
    for (const button of buttons) {
      const wrapperDiv = button.element.parentElement!
      expect(wrapperDiv.tagName).toBe('DIV')
      expect(wrapperDiv.hasAttribute('aria-label')).toBe(false)
      expect(wrapperDiv.hasAttribute('aria-current')).toBe(false)
    }
    await buttons[2].trigger('click')
    expect(wrapper.findAll('button[aria-pressed]')[2].attributes('aria-current')).toBe('step')
  })

  it('cada paso enlaza a su página de funcionalidad («Cómo funciona»)', () => {
    const links = mountShowcase()
      .findAllComponents(RouterLinkStub)
      .filter((l) => l.attributes('data-testid') === 'showcase-how-link')
    expect(links.map((l) => l.props('to'))).toEqual([
      '/funcionalidades/importar-itinerario-con-ia',
      '/funcionalidades/avisos-whatsapp-equipo',
      '/funcionalidades/day-sheet',
    ])
    expect(links.map((l) => l.text())).toEqual(Array(3).fill('Cómo funciona →'))
    expect(links[2].attributes('aria-label')).toBe('Cómo funciona: Day sheet cada noche')
  })

  it('el paso 1 enseña las fuentes de importación y las actividades del día', () => {
    const wrapper = mountShowcase()
    const text = wrapper.text()
    for (const source of ['Excel', 'PDF', 'Foto', 'iCal', 'Calendario']) expect(text).toContain(source)
    expect(text).toContain('Diciembre 2026')
    expect(text).toContain('Show · Palau Sant Jordi')
    expect(wrapper.findAll('.bg-\\[\\#d4f25a\\]').length).toBe(1)
    expect(wrapper.findComponent({ name: 'WhatsappMockup' }).exists()).toBe(false)
  })

  it('el paso 2 reutiliza el mockup de WhatsApp del hero', async () => {
    const wrapper = mountShowcase()
    await wrapper.findAll('button[aria-pressed]')[1].trigger('click')
    expect(wrapper.findComponent({ name: 'WhatsappMockup' }).exists()).toBe(true)
    expect(wrapper.text()).toContain('Ver mi día')
  })

  it('el paso 3 enseña el mockup del day sheet con el mismo día', async () => {
    const wrapper = mountShowcase()
    await wrapper.findAll('button[aria-pressed]')[2].trigger('click')
    const mockup = wrapper.findComponent({ name: 'DaySheetMockup' })
    expect(mockup.exists()).toBe(true)
    const text = mockup.text()
    for (const piece of [
      'Day Sheet · Giras',
      'Viernes 4 · Barcelona',
      '08:00',
      '11:35',
      '21:30',
      'Prueba de sonido',
      'Hotel → Palau · 25 min',
      'Llamar',
      'WhatsApp',
      'Horario',
    ])
      expect(text).toContain(piece)
    expect(mockup.find('img[src="/assets/giras_icon.svg"]').exists()).toBe(true)
  })

  it('en inglés el day sheet no deja texto en español', async () => {
    i18n.global.locale.value = 'en'
    const wrapper = mountShowcase()
    await wrapper.findAll('button[aria-pressed]')[2].trigger('click')
    const text = wrapper.text()
    expect(text).toContain('Day sheet every night')
    expect(text).toContain('Friday 4 · Barcelona')
    expect(text).toContain('Soundcheck')
    expect(text).not.toMatch(/Prueba de sonido|Llamar|Horario|Contactos|Viernes/)
  })
})
