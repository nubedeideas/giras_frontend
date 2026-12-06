import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import RouteRail from './RouteRail.vue'

function mountRail(props: { icon: string; middleLabel?: string; middleAria?: string }) {
  return mount(RouteRail, {
    props,
    slots: {
      start: '<p data-test="slot-start">Salida</p>',
      end: '<p data-test="slot-end">Llegada</p>',
    },
  })
}

describe('RouteRail', () => {
  it('pinta salida, etiqueta y llegada en ese orden, con el icono en el raíl', () => {
    const w = mountRail({
      icon: 'plane',
      middleLabel: '2 h 15 min',
      middleAria: 'Duración: 2 h 15 min',
    })
    const html = w.html()
    const start = html.indexOf('data-test="slot-start"')
    const label = html.indexOf('data-test="route-rail-label"')
    const end = html.indexOf('data-test="slot-end"')
    expect(start).toBeGreaterThan(-1)
    expect(start).toBeLessThan(label)
    expect(label).toBeLessThan(end)
    const middle = w.get('[data-test="route-rail-label"]')
    expect(middle.text()).toBe('2 h 15 min')
    expect(middle.classes()).toEqual(expect.arrayContaining(['font-time', 'tnum', 'text-ink-2']))
    // aria-label en un <span> sin rol no se lee: texto sr-only y el visible oculto.
    expect(middle.attributes('aria-label')).toBeUndefined()
    expect(middle.attributes('aria-hidden')).toBe('true')
    const sr = w.get('[data-test="route-rail-label-sr"]')
    expect(sr.text()).toBe('Duración: 2 h 15 min')
    expect(sr.classes()).toContain('sr-only')
    expect(w.find('[data-test="route-rail-line"] [data-test="activity-type-icon"]').exists()).toBe(
      true
    )
  })

  it('etiqueta sin texto accesible: visible para todos, sin sr-only', () => {
    const w = mountRail({ icon: 'bus', middleLabel: '6,4 km' })
    const middle = w.get('[data-test="route-rail-label"]')
    expect(middle.text()).toBe('6,4 km')
    expect(middle.attributes('aria-hidden')).toBeUndefined()
    expect(w.find('[data-test="route-rail-label-sr"]').exists()).toBe(false)
  })

  it('el raíl es decorativo y sin etiqueta no pinta texto en medio', () => {
    const w = mountRail({ icon: 'bus' })
    expect(w.get('[data-test="route-rail-line"]').attributes('aria-hidden')).toBe('true')
    expect(w.find('[data-test="route-rail-label"]').exists()).toBe(false)
    // Lima solo como relleno: el punto de llegada lleva anillo oliva.
    expect(w.html()).toContain('bg-acid ring-1 ring-olive')
    expect(w.html()).not.toContain('text-acid')
  })
})
