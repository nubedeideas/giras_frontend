import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import SocialProof from './social-proof.vue'
import Stat from './stat.vue'

describe('landing social proof', () => {
  it('cuatro iconos decorativos con el valor solo para lectores de pantalla', () => {
    const wrapper = mount(SocialProof, { global: { plugins: [i18n] } })
    const icons = wrapper.findAll('[data-testid="stat-icon"]')
    expect(icons).toHaveLength(4)
    for (const icon of icons) {
      expect(icon.attributes('aria-hidden')).toBe('true')
      expect(icon.find('svg').exists()).toBe(true)
    }
    const sr = wrapper.findAll('.sr-only').map((s) => s.text())
    expect(sr).toEqual(['3 minutos', 'Oficial', '1 toque', 'La víspera por la noche'])
    expect(wrapper.text()).toContain('Day sheet cada noche')
  })

  it('sin claims absolutos ni testimonio anónimo', () => {
    const text = mount(SocialProof, { global: { plugins: [i18n] } }).text()
    expect(text).toContain('API de WhatsApp Business')
    expect(text).not.toMatch(/100\s?%/)
    expect(text).not.toContain('nunca duerme')
  })

  it('sin slot de icono, stat sigue pintando el valor grande', () => {
    const wrapper = mount(Stat, { props: { value: '42', label: 'Etiqueta' } })
    expect(wrapper.find('[data-testid="stat-icon"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('42')
    expect(wrapper.text()).toContain('Etiqueta')
  })
})
