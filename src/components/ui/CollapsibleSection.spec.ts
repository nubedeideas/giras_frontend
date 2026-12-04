import { describe, expect, it, vi } from 'vitest'
import { defineComponent, onMounted } from 'vue'
import { mount } from '@vue/test-utils'
import CollapsibleSection from './CollapsibleSection.vue'

const mounted = vi.fn()
const Lazy = defineComponent({
  setup() {
    onMounted(mounted)
    return {}
  },
  template: '<p data-testid="lazy">contenido</p>',
})

function mountSection(props: Record<string, unknown> = {}) {
  return mount(CollapsibleSection, {
    props: { title: 'Discrepancias', ...props },
    slots: { default: Lazy },
  })
}

describe('CollapsibleSection', () => {
  it('cerrada por defecto: aria-expanded false y el slot sin montar', () => {
    mounted.mockClear()
    const w = mountSection()
    const btn = w.get('[data-testid="collapsible-toggle"]')
    expect(btn.attributes('aria-expanded')).toBe('false')
    expect(btn.attributes('aria-controls')).toBeUndefined()
    expect(w.find('[data-testid="lazy"]').exists()).toBe(false)
    expect(mounted).not.toHaveBeenCalled()
  })

  it('al abrir monta el slot, enlaza aria-controls y lo conserva al plegar', async () => {
    mounted.mockClear()
    const w = mountSection()
    const btn = w.get('[data-testid="collapsible-toggle"]')
    await btn.trigger('click')
    expect(btn.attributes('aria-expanded')).toBe('true')
    const panel = w.get('[data-testid="collapsible-panel"]')
    expect(btn.attributes('aria-controls')).toBe(panel.attributes('id'))
    expect(mounted).toHaveBeenCalledTimes(1)
    expect(w.emitted('update:open')).toEqual([[true]])

    await btn.trigger('click')
    expect(btn.attributes('aria-expanded')).toBe('false')
    expect(panel.isVisible()).toBe(false)
    // Plegada no se desmonta: al volver a abrir no se monta otra vez.
    await btn.trigger('click')
    expect(mounted).toHaveBeenCalledTimes(1)
  })

  it('defaultOpen la abre con el slot montado', () => {
    const w = mountSection({ defaultOpen: true })
    expect(w.get('[data-testid="collapsible-toggle"]').attributes('aria-expanded')).toBe('true')
    expect(w.find('[data-testid="lazy"]').exists()).toBe(true)
  })

  it('controlada con v-model:open', async () => {
    const w = mountSection({ open: false })
    expect(w.find('[data-testid="lazy"]').exists()).toBe(false)
    await w.setProps({ open: true })
    expect(w.find('[data-testid="lazy"]').exists()).toBe(true)
    expect(w.get('[data-testid="collapsible-toggle"]').attributes('aria-expanded')).toBe('true')
  })

  it('contador como badge solo si es mayor que 0', async () => {
    const w = mountSection({ count: 4 })
    const badge = w.get('[data-testid="collapsible-count"]')
    expect(badge.text()).toBe('4')
    expect(badge.classes()).toEqual(expect.arrayContaining(['bg-pending-bg', 'text-pending-fg']))
    await w.setProps({ count: 0 })
    expect(w.find('[data-testid="collapsible-count"]').exists()).toBe(false)
  })
})
