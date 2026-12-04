import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ActivityTypeBadge from './ActivityTypeBadge.vue'
import ActivityTypeIcon from './ActivityTypeIcon.vue'
import { ACTIVITY_TYPE_ICONS } from '@/utils/activityTypeIcons'

// El DOM serializa `<path/>` como `<path></path>`: se normaliza para comparar con el registro.
function inner(el: Element): string {
  return el.innerHTML.replace(/><\/(path|circle|rect|polyline|polygon|line)>/g, '/>')
}

describe('ActivityTypeBadge', () => {
  it('pinta el icono del tipo y el punto con el color', () => {
    const w = mount(ActivityTypeBadge, {
      props: { icon: 'plane', category: 'logistics', color: '#1a8fff' },
    })
    const svg = w.get('[data-test="activity-type-icon"]')
    expect(inner(svg.element)).toBe(ACTIVITY_TYPE_ICONS.plane)
    const dot = w.get('[data-test="activity-type-dot"]')
    expect(dot.attributes('style')).toMatch(/background:\s*(#1a8fff|rgb\(26, 143, 255\))/)
  })

  it('el icono no lleva estilo de color: hereda text-ink-2 del cuadrado', () => {
    const w = mount(ActivityTypeBadge, {
      props: { icon: 'music-2', category: 'production', color: '#e91e8c' },
    })
    const svg = w.get('[data-test="activity-type-icon"]')
    expect(svg.attributes('style')).toBeUndefined()
    expect(svg.attributes('stroke')).toBe('currentColor')
    expect(svg.html()).not.toContain('e91e8c')
    expect(w.get('[data-test="activity-type-badge"]').classes()).toContain('text-ink-2')
  })

  it('truck se dibuja como autobús y un icono desconocido usa el de su categoría', () => {
    const truck = mount(ActivityTypeIcon, { props: { icon: 'truck', category: 'logistics' } })
    expect(inner(truck.element)).toBe(ACTIVITY_TYPE_ICONS.bus)
    const custom = mount(ActivityTypeIcon, { props: { icon: 'calendar', category: 'media' } })
    expect(inner(custom.element)).toBe(ACTIVITY_TYPE_ICONS.mic)
  })

  it('tamaños: md 16 px y sm 14 px', () => {
    const md = mount(ActivityTypeBadge, { props: { icon: 'plane' } })
    expect(md.get('svg').attributes('width')).toBe('16')
    const sm = mount(ActivityTypeBadge, { props: { icon: 'plane', size: 'sm' } })
    expect(sm.get('svg').attributes('width')).toBe('14')
  })
})
