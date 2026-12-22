import { describe, expect, it } from 'vitest'
import { createSSRApp, h, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory, createRouter } from 'vue-router'
import { RouterLinkStub, mount } from '@vue/test-utils'
import FaqSection from './faq-section.vue'
import source from './faq-section.vue?raw'

const items = [
  { q: '¿Primera?', a: 'Respuesta uno.' },
  { q: '¿Segunda?', a: 'Respuesta dos.', link: { to: '/soporte#agenda', label: 'Ver agenda' } },
  { q: '¿Tercera?', a: 'Respuesta <b>tres</b>.' },
]

const baseProps = { id: 'preguntas', heading: 'Preguntas frecuentes', items }

const mountFaq = (props: Record<string, unknown> = {}) =>
  mount(FaqSection, {
    props: { ...baseProps, ...props },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })

const isShown = (el: Element) => (el as HTMLElement).style.display !== 'none'

describe('faq-section', () => {
  it('sección con id y H2 enlazado por aria-labelledby', () => {
    const w = mountFaq()
    const section = w.get('section')
    expect(section.attributes('id')).toBe('preguntas')
    const h2 = w.get('h2')
    expect(h2.text()).toBe('Preguntas frecuentes')
    expect(section.attributes('aria-labelledby')).toBe(h2.attributes('id'))
  })

  it('cada pregunta es un H3 con un botón dentro (acordeón), sin <details>/<summary>', () => {
    const w = mountFaq()
    expect(w.find('details').exists()).toBe(false)
    expect(w.find('summary').exists()).toBe(false)
    const buttons = w.findAll('h3 > button')
    expect(buttons.map((b) => b.text())).toEqual(['¿Primera?', '¿Segunda?', '¿Tercera?'])
    const answers = w.findAll('[data-testid="faq-answer"]')
    buttons.forEach((b, i) => {
      expect(b.attributes('aria-controls')).toBe(answers[i].attributes('id'))
    })
  })

  it('al montar se pliega y el botón abre y cierra la respuesta', async () => {
    const w = mountFaq()
    await nextTick()
    const button = w.findAll('h3 > button')[0]
    const answer = w.findAll('[data-testid="faq-answer"]')[0]
    // Plegada pero en el DOM.
    expect(button.attributes('aria-expanded')).toBe('false')
    expect(isShown(answer.element)).toBe(false)
    expect(answer.text()).toContain('Respuesta uno.')
    await button.trigger('click')
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(isShown(answer.element)).toBe(true)
    await button.trigger('click')
    expect(button.attributes('aria-expanded')).toBe('false')
    expect(isShown(answer.element)).toBe(false)
  })

  it('en el prerender (sin JS) todas las respuestas salen visibles, sin aria-expanded', async () => {
    const app = createSSRApp({ render: () => h(FaqSection, baseProps) })
    const routes = [{ path: '/:p(.*)*', component: { render: () => null } }]
    app.use(createRouter({ history: createMemoryHistory(), routes }))
    const html = await renderToString(app)
    for (const { q } of items) expect(html).toContain(q)
    expect(html).toContain('Respuesta uno.')
    expect(html).not.toContain('display:none')
    expect(html).not.toContain('aria-expanded')
    expect(html.match(/<h3\b[^>]*><button\b/g)).toHaveLength(3)
  })

  it('el texto de la respuesta se escapa (sin v-html)', () => {
    const w = mountFaq()
    const p = w.findAll('[data-testid="faq-answer"]')[2].get('p')
    expect(p.text()).toBe('Respuesta <b>tres</b>.')
    expect(p.find('b').exists()).toBe(false)
    expect(source).not.toMatch(/\sv-html=/)
  })

  it('enlace opcional por item y enlace «más preguntas»', () => {
    const w = mountFaq({ moreLink: { to: '/soporte#faq', label: 'Más preguntas' } })
    expect(w.findAll('[data-testid="faq-item-link"]')).toHaveLength(1)
    const links = w.findAllComponents(RouterLinkStub)
    expect(links.map((l) => l.props('to'))).toEqual(['/soporte#agenda', '/soporte#faq'])
    expect(w.get('[data-testid="faq-more-link"]').text()).toContain('Más preguntas')
  })

  it('sin moreLink no pinta el enlace final', () => {
    expect(mountFaq().find('[data-testid="faq-more-link"]').exists()).toBe(false)
  })

  it('botón con objetivo táctil de 44 px', () => {
    expect(mountFaq().get('h3 > button').classes()).toContain('min-h-[44px]')
  })
})
