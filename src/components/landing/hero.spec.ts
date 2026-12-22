import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import esPublic from '@/i18n/es.public'
import LandingHero from './hero.vue'

describe('hero «Ver cómo funciona»', () => {
  it('pide abrir el vídeo demo sin navegar; sin JS el enlace lleva a #funcionalidades', async () => {
    const i18n = createI18n({ legacy: false, locale: 'es', messages: { es: esPublic } })
    const wrapper = mount(LandingHero, { global: { plugins: [i18n] } })
    const link = wrapper.get('[data-testid="home-hero-demo"]')
    expect(link.attributes('href')).toBe('#funcionalidades')
    expect(link.attributes('aria-haspopup')).toBe('dialog')

    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.element.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    const emitted = wrapper.emitted('openDemo')
    expect(emitted).toHaveLength(1)
    expect(emitted![0][0]).toBe(event)
  })
})
