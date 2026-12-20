import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { calendarChangedRow } from '@/test/importActivities'
import ImportAutoAppliedBlock from './ImportAutoAppliedBlock.vue'

// Sincronización F3 (spec 2026-12-19, §6.3): bloque plegado y de solo lectura.

const auto = (o: Parameters<typeof calendarChangedRow>[0] = {}) =>
  calendarChangedRow({
    action: 'skip',
    auto_applied: true,
    auto_applied_at: '2026-12-02T10:00:00Z',
    ...o,
  })

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('ImportAutoAppliedBlock', () => {
  it('plegado por defecto con el recuento; al abrir, ayuda y filas sin acciones', async () => {
    const w = mount(ImportAutoAppliedBlock, {
      props: {
        rows: [
          auto(),
          auto({ client_id: 'a7', title: 'Hotel', all_day: true, location_name: '', destination_name: 'NH' }),
        ],
      },
      global: { plugins: [i18n] },
    })
    const toggle = w.get('[data-test="import-auto-applied-toggle"]')
    expect(toggle.text()).toContain('Aplicado automáticamente (2)')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(w.get('[data-test="import-auto-applied-panel"]').isVisible()).toBe(false)

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const panel = w.get('[data-test="import-auto-applied-panel"]')
    expect(panel.attributes('id')).toBe(toggle.attributes('aria-controls'))
    expect(panel.text()).toContain(
      'Cambios de hora o lugar de actividades ya vinculadas. El equipo recibe el aviso según tus reglas.'
    )
    const rows = w.findAll('[data-test="import-auto-applied-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('21:00H')
    expect(rows[0].text()).toContain('Show Madrid')
    expect(rows[0].text()).toContain('WiZink Center')
    expect(rows[1].text()).toContain('Todo el día')
    expect(rows[1].text()).toContain('NH')
    // Solo lectura: el único botón es el de plegar.
    expect(w.findAll('button')).toHaveLength(1)
    expect(w.findAll('input, select')).toHaveLength(0)
  })

  it('count del job manda sobre el número de filas (borrador purgado)', () => {
    const w = mount(ImportAutoAppliedBlock, {
      props: { rows: [], count: 3 },
      global: { plugins: [i18n] },
    })
    expect(w.get('[data-test="import-auto-applied-toggle"]').text()).toContain(
      'Aplicado automáticamente (3)'
    )
  })

  it('en inglés', () => {
    i18n.global.locale.value = 'en'
    const w = mount(ImportAutoAppliedBlock, { props: { rows: [auto()] }, global: { plugins: [i18n] } })
    expect(w.text()).toContain('Applied automatically (1)')
    i18n.global.locale.value = 'es'
  })
})
