import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import ImportReextractModal from './ImportReextractModal.vue'

// F5b-2 §4.5, §6.4: pistas, contador, ámbitos, botón desactivado sin pistas, error y cierre.

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

function mountModal(props: Record<string, unknown> = {}) {
  return mount(ImportReextractModal, {
    props: { show: true, scope: 'all', years: [2025, 2026, 2027], ...props },
    global: { plugins: [i18n] },
  })
}

describe('ImportReextractModal', () => {
  it('título, ámbito "Todo el documento" y nota de que se mantienen las correcciones', () => {
    const w = mountModal()
    expect(w.text()).toContain('¿Qué ha salido mal?')
    expect(w.get('[data-test="reextract-scope"]').text()).toBe('Todo el documento')
    expect(w.text()).toContain('Lo que ya has corregido se mantiene.')
  })

  it('ámbitos de fila y de día', () => {
    expect(mountModal({ scope: 'row', rowCount: 1 }).get('[data-test="reextract-scope"]').text()).toBe(
      'Solo esta fila'
    )
    expect(mountModal({ scope: 'day', rowCount: 4 }).get('[data-test="reextract-scope"]').text()).toBe(
      'Las 4 filas de este día'
    )
  })

  it('sin pistas el botón está desactivado (hints_required) y no envía', async () => {
    const w = mountModal()
    const submit = w.get('[data-test="reextract-submit"]')
    expect(submit.attributes('disabled')).toBeDefined()
    await w.get('form').trigger('submit')
    expect(w.emitted('submit')).toBeUndefined()
    // Solo espacios no cuenta como pista.
    await w.get('[data-test="reextract-place"]').setValue('   ')
    expect(submit.attributes('disabled')).toBeDefined()
  })

  it('envía solo las pistas indicadas, con el texto recortado', async () => {
    const w = mountModal()
    const years = w.findAll('[data-test="reextract-year"] option').map((o) => o.text())
    expect(years).toEqual(['Sin indicar', '2025', '2026', '2027'])
    await w.get('[data-test="reextract-year"]').setValue('2027')
    await w.get('[data-test="reextract-order"]').setValue('mdy')
    await w.get('[data-test="reextract-kind"]').setValue('flights_hotels')
    await w.get('[data-test="reextract-place"]').setValue('  Ciudad de México ')
    await w.get('[data-test="reextract-text"]').setValue('La columna B es la hora de salida')
    expect(w.get('[data-test="reextract-submit"]').attributes('disabled')).toBeUndefined()
    await w.get('form').trigger('submit')
    expect(w.emitted('submit')?.[0]).toEqual([
      {
        year: 2027,
        date_order: 'mdy',
        doc_kind: 'flights_hotels',
        place: 'Ciudad de México',
        text: 'La columna B es la hora de salida',
      },
    ])
  })

  it('contador de 200, ayuda sin teléfonos ni emails y topes de longitud', async () => {
    const w = mountModal()
    expect(w.get('[data-test="reextract-count"]').text()).toBe('0 / 200')
    await w.get('[data-test="reextract-text"]').setValue('hola')
    expect(w.get('[data-test="reextract-count"]').text()).toBe('4 / 200')
    expect(w.get('[data-test="reextract-count"]').classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))
    expect(w.text()).toContain('No incluyas teléfonos ni emails')
    expect(w.get('[data-test="reextract-text"]').attributes('maxlength')).toBe('200')
    expect(w.get('[data-test="reextract-place"]').attributes('maxlength')).toBe('80')
  })

  it('opciones de tipo y de orden traducidas', () => {
    const w = mountModal()
    expect(w.findAll('[data-test="reextract-kind"] option').map((o) => o.text())).toEqual([
      'Sin indicar',
      'itinerario',
      'lista del equipo',
      'vuelos y hoteles',
      'day sheet',
    ])
    expect(w.findAll('[data-test="reextract-order"] option').map((o) => o.text())).toEqual([
      'Sin indicar',
      'día/mes',
      'mes/día',
    ])
  })

  it('error en línea y botón bloqueado mientras envía', () => {
    const w = mountModal({ error: 'Espera un momento antes de volver a intentarlo', busy: true })
    expect(w.get('[data-test="reextract-error"]').text()).toBe('Espera un momento antes de volver a intentarlo')
    expect(w.get('[data-test="reextract-submit"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-test="reextract-submit"]').text()).toBe('Enviando…')
  })

  it('la X y Cancelar emiten close; al reabrir no quedan las pistas anteriores', async () => {
    const w = mountModal()
    await w.get('[data-test="reextract-close"]').trigger('click')
    await w.get('[data-test="reextract-cancel"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(2)
    expect(w.get('[data-test="reextract-close"]').attributes('aria-label')).toBe('Cerrar')
    await w.get('[data-test="reextract-place"]').setValue('Lima')
    await w.setProps({ show: false })
    await w.setProps({ show: true })
    expect((w.get('[data-test="reextract-place"]').element as HTMLInputElement).value).toBe('')
  })
})
