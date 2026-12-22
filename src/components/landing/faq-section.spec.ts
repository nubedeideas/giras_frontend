import { describe, expect, it } from 'vitest'
import { RouterLinkStub, mount } from '@vue/test-utils'
import FaqSection from './faq-section.vue'
import source from './faq-section.vue?raw'

const items = [
  { q: '¿Primera?', a: 'Respuesta uno.' },
  { q: '¿Segunda?', a: 'Respuesta dos.', link: { to: '/soporte#agenda', label: 'Ver agenda' } },
  { q: '¿Tercera?', a: 'Respuesta <b>tres</b>.' },
]

const mountFaq = (props: Record<string, unknown> = {}) =>
  mount(FaqSection, {
    props: { id: 'preguntas', heading: 'Preguntas frecuentes', items, ...props },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })

describe('faq-section', () => {
  it('sección con id y H2 enlazado por aria-labelledby', () => {
    const w = mountFaq()
    const section = w.get('section')
    expect(section.attributes('id')).toBe('preguntas')
    const h2 = w.get('h2')
    expect(h2.text()).toBe('Preguntas frecuentes')
    expect(section.attributes('aria-labelledby')).toBe(h2.attributes('id'))
  })

  it('un <details> por pregunta, con la pregunta en un H3 dentro del <summary>', () => {
    const w = mountFaq()
    const details = w.findAll('details')
    expect(details).toHaveLength(3)
    expect(details.map((d) => d.get('summary h3').text())).toEqual([
      '¿Primera?',
      '¿Segunda?',
      '¿Tercera?',
    ])
    // Las respuestas están en el HTML aunque el <details> esté cerrado (funciona sin JS).
    expect(details[0].get('p').text()).toBe('Respuesta uno.')
  })

  it('el texto de la respuesta se escapa (sin v-html)', () => {
    const w = mountFaq()
    const p = w.findAll('details')[2].get('p')
    expect(p.text()).toBe('Respuesta <b>tres</b>.')
    expect(p.find('b').exists()).toBe(false)
    expect(source).not.toMatch(/\sv-html=/)
  })

  it('enlace opcional por item y enlace «más preguntas»', () => {
    const w = mountFaq({ moreLink: { to: '/soporte#faq', label: 'Más preguntas' } })
    const itemLinks = w.findAll('[data-testid="faq-item-link"]')
    expect(itemLinks).toHaveLength(1)
    const links = w.findAllComponents(RouterLinkStub)
    expect(links.map((l) => l.props('to'))).toEqual(['/soporte#agenda', '/soporte#faq'])
    expect(w.get('[data-testid="faq-more-link"]').text()).toContain('Más preguntas')
  })

  it('sin moreLink no pinta el enlace final', () => {
    expect(mountFaq().find('[data-testid="faq-more-link"]').exists()).toBe(false)
  })

  it('summary con objetivo táctil de 44 px', () => {
    expect(mountFaq().get('summary').classes()).toContain('min-h-[44px]')
  })
})
