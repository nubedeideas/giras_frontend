import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import CrewHeader from './CrewHeader.vue'

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

function mountHeader(props: Record<string, unknown> = {}, slot = '') {
  return mount(CrewHeader, {
    props: {
      brand: 'GIRAS · TU AGENDA',
      imageUrl: 'https://i.scdn.co/image/abc',
      greeting: 'Hola, Ana',
      title: 'Gira Otoño',
      dateLine: 'jueves, 4 de diciembre',
      ...props,
    },
    slots: slot ? { default: slot } : {},
    global: { plugins: [i18n] },
  })
}

describe('CrewHeader', () => {
  it('tarjeta nocturna con marca, icono, avatar de 56 px sin Referer, saludo y título', () => {
    const w = mountHeader({ subtitle: 'Artista', pill: 'En gira', zoneText: 'Hora local · Malta' })
    expect(w.classes()).toContain('sidebar-dark')
    expect(w.get('[data-testid="header-brand"]').text()).toBe('GIRAS · TU AGENDA')
    expect(w.get('[data-testid="header-logo"]').attributes('aria-hidden')).toBe('true')
    const img = w.get('[data-testid="header-avatar"]')
    expect(img.attributes('src')).toBe('https://i.scdn.co/image/abc')
    expect(img.attributes('referrerpolicy')).toBe('no-referrer')
    expect(img.attributes('alt')).toBe('')
    expect(img.attributes('width')).toBe('56')
    expect(img.classes()).toEqual(
      expect.arrayContaining(['w-14', 'h-14', 'rounded-full', 'object-cover'])
    )
    expect(w.get('[data-testid="header-greeting"]').text()).toBe('Hola, Ana')
    expect(w.get('h1').text()).toBe('Gira Otoño')
    expect(w.get('[data-testid="header-subtitle"]').text()).toBe('Artista')
    expect(w.get('[data-testid="header-date"]').classes()).toEqual(
      expect.arrayContaining(['font-time', 'tnum'])
    )
    expect(w.get('[data-testid="header-pill"]').text()).toBe('En gira')
    expect(w.get('[data-testid="header-zone"]').text()).toBe('Hora local · Malta')
  })

  it('sin foto no pinta <img> de avatar ni saludo vacío', () => {
    const w = mountHeader({ imageUrl: null, greeting: '' })
    expect(w.find('[data-testid="header-avatar"]').exists()).toBe(false)
    expect(w.find('[data-testid="header-greeting"]').exists()).toBe(false)
    expect(w.find('[data-testid="header-subtitle"]').exists()).toBe(false)
  })

  it('si la foto falla, se oculta; vuelve con otra URL', async () => {
    const w = mountHeader()
    await w.get('[data-testid="header-avatar"]').trigger('error')
    expect(w.find('[data-testid="header-avatar"]').exists()).toBe(false)
    await w.setProps({ imageUrl: 'https://i.scdn.co/image/def' })
    expect(w.get('[data-testid="header-avatar"]').attributes('src')).toBe(
      'https://i.scdn.co/image/def'
    )
  })

  it('«Hoy» solo con isToday', async () => {
    const w = mountHeader()
    expect(w.find('[data-testid="header-today"]').exists()).toBe(false)
    await w.setProps({ isToday: true })
    expect(w.get('[data-testid="header-today"]').text()).toBe('Hoy')
  })

  it('segunda pill solo con extraPill', async () => {
    const w = mountHeader({ pill: '', zoneText: '' })
    expect(w.find('[data-testid="header-extra-pill"]').exists()).toBe(false)
    await w.setProps({ extraPill: 'Fin de gira' })
    expect(w.get('[data-testid="header-extra-pill"]').text()).toBe('Fin de gira')
  })

  it('pinta el slot al final', () => {
    const w = mountHeader({}, '<p data-testid="slot-content">Aviso</p>')
    expect(w.get('[data-testid="slot-content"]').text()).toBe('Aviso')
  })
})
