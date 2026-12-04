import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AdminStatCard from './AdminStatCard.vue'

describe('AdminStatCard', () => {
  it('eyebrow, valor en font-time tnum y línea secundaria', () => {
    const w = mount(AdminStatCard, {
      props: { label: 'Ingresos', value: '1.200,00 €', sub: 'Bruto 1.300,00 €' },
    })
    expect(w.text()).toContain('Ingresos')
    const value = w.get('[data-testid="stat-value"]')
    expect(value.text()).toBe('1.200,00 €')
    expect(value.classes()).toEqual(expect.arrayContaining(['font-time', 'tnum', 'text-ink']))
    expect(w.get('[data-testid="stat-sub"]').text()).toBe('Bruto 1.300,00 €')
  })

  it.each([
    ['default', 'text-ink'],
    ['positive', 'text-sent-fg'],
    ['negative', 'text-failed-fg'],
  ] as const)('tono %s → %s, sin otras clases de color', (tone, cls) => {
    const w = mount(AdminStatCard, { props: { label: 'Beneficio', value: 3, tone } })
    const classes = w.get('[data-testid="stat-value"]').classes()
    expect(classes).toContain(cls)
    const colours = classes.filter((c) => ['text-ink', 'text-sent-fg', 'text-failed-fg'].includes(c))
    expect(colours).toEqual([cls])
  })

  it('cargando: esqueleto en lugar del valor', () => {
    const w = mount(AdminStatCard, { props: { label: 'Costes', value: '—', loading: true } })
    expect(w.find('[data-testid="stat-loading"]').exists()).toBe(true)
    expect(w.find('[data-testid="stat-value"]').exists()).toBe(false)
  })

  it('sin sub no pinta la línea secundaria', () => {
    const w = mount(AdminStatCard, { props: { label: 'Mensajes', value: 12 } })
    expect(w.find('[data-testid="stat-sub"]').exists()).toBe(false)
  })
})
