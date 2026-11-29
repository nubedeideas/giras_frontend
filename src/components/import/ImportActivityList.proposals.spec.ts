import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { activityRow, proposalRow } from '@/test/importJobs'
import { stubMatchMedia } from '@/test/reminders'
import type { ImportActivityRow } from '@/composables/useImportJobs'
import type { ProposalBulkBuilder } from '@/utils/importReview'
import ImportActivityList from './ImportActivityList.vue'

// Propuestas, fase 1 §4.3: sección "Propuestas de Giras" entre "Por resolver" y "Listas".

beforeEach(() => {
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
})

const flight = activityRow()
const pendingRow = activityRow({ client_id: 'a2', needs_action: true, title: 'Show sin hora' })
const transfer = proposalRow()
const departure = proposalRow({
  client_id: 'p:flight_departure_transfer:a1',
  title: 'Traslado Hotel Arts → BCN',
  scheduled_at: '2026-12-03T07:00:00Z',
})
const checkin = proposalRow({}, { checkin: true })

function mountList(rows: ImportActivityRow[], props: Record<string, unknown> = {}) {
  return mount(ImportActivityList, {
    props: { rows, tourTimezone: 'Europe/Madrid', saving: new Set<string>(), ...props },
    global: { plugins: [i18n] },
  })
}

/** Parches que saldrían de la n-ésima acción en bloque, calculados sobre `rows`. */
function bulkPatches(w: ReturnType<typeof mountList>, rows: ImportActivityRow[], n = 0) {
  const build = w.emitted('patchMany')?.[n]?.[0] as ProposalBulkBuilder
  return build(rows)
}

const idsIn = (w: ReturnType<typeof mountList>, section: string) =>
  w.findAll(`[data-test="${section}"] [data-test="import-activity-row"]`).map((r) => r.attributes('data-row'))

describe('ImportActivityList · propuestas', () => {
  it('parte en Por resolver / Propuestas / Listas; la propuesta pendiente va en Por resolver', () => {
    const w = mountList([flight, pendingRow, transfer, departure, checkin])
    expect(idsIn(w, 'import-activities-pending')).toEqual(['a2', checkin.client_id])
    expect(idsIn(w, 'import-proposals')).toEqual([departure.client_id, transfer.client_id])
    expect(idsIn(w, 'import-activities-ready')).toEqual(['a1'])
    // n = propuestas sin `skip`, también la pendiente.
    expect(w.get('[data-test="import-proposals-toggle"]').text()).toBe('Propuestas de Giras (3)')
    expect(w.get('[data-test="import-proposals"]').text()).toContain(
      'Las hemos deducido de tus vuelos, pruebas y shows.'
    )
    expect(w.get('[data-test="import-activities-ready-toggle"]').text()).toBe('Listas (1)')
  })

  it('section="pending" no pinta Propuestas; section="ready" sí; onlyPending la oculta', () => {
    const rows = [flight, transfer, checkin]
    const pending = mountList(rows, { section: 'pending' })
    expect(pending.find('[data-test="import-proposals"]').exists()).toBe(false)
    expect(idsIn(pending, 'import-activities-pending')).toEqual([checkin.client_id])
    const ready = mountList(rows, { section: 'ready' })
    expect(ready.find('[data-test="import-proposals"]').exists()).toBe(true)
    expect(ready.find('[data-test="import-activities-pending"]').exists()).toBe(false)
    const only = mountList(rows, { onlyPending: true })
    expect(only.find('[data-test="import-proposals"]').exists()).toBe(false)
    expect(only.find('[data-test="import-activities-ready"]').exists()).toBe(false)
    expect(idsIn(only, 'import-activities-pending')).toEqual([checkin.client_id])
  })

  it('sin propuestas no hay sección', () => {
    const w = mountList([flight, pendingRow])
    expect(w.find('[data-test="import-proposals"]').exists()).toBe(false)
    expect(w.find('[data-test="import-skip-undefined-checkins"]').exists()).toBe(false)
  })

  it('"Descartar todas" emite patchMany con todas las p: sin skip (también la pendiente)', async () => {
    const skippedOne = proposalRow({ client_id: 'p:venue_return_transfer:a5', action: 'skip' })
    const rows = [flight, transfer, checkin, skippedOne]
    const w = mountList(rows)
    const btn = w.get('[data-test="import-proposals-discard-all"]')
    expect(btn.text()).toBe('Descartar todas (2)')
    expect(w.find('[data-test="import-proposals-restore-all"]').exists()).toBe(false)
    await btn.trigger('click')
    expect(bulkPatches(w, rows)).toEqual([
      { client_id: transfer.client_id, action: 'skip' },
      { client_id: checkin.client_id, action: 'skip' },
    ])
    // Se emite el cálculo, no la lista: con otras filas (las del job al enviar) salen otros ids.
    expect(bulkPatches(w, [flight, departure])).toEqual([
      { client_id: departure.client_id, action: 'skip' },
    ])
  })

  it('con todas omitidas aparece "Recuperar todas", y las omitidas siguen en la sección', async () => {
    const rows = [
      flight,
      { ...transfer, action: 'skip' as const },
      { ...departure, action: 'skip' as const },
    ]
    const w = mountList(rows)
    expect(w.find('[data-test="import-proposals-discard-all"]').exists()).toBe(false)
    expect(idsIn(w, 'import-proposals')).toHaveLength(2)
    expect(w.get('[data-test="import-proposals-toggle"]').text()).toBe('Propuestas de Giras (0)')
    const btn = w.get('[data-test="import-proposals-restore-all"]')
    expect(btn.text()).toBe('Recuperar todas (2)')
    await btn.trigger('click')
    expect(bulkPatches(w, rows)).toEqual([
      { client_id: transfer.client_id, action: 'create' },
      { client_id: departure.client_id, action: 'create' },
    ])
  })

  it('"Omitir los check-ins por definir" emite solo los check-ins y está también en Por resolver', async () => {
    const rows = [flight, transfer, checkin]
    const w = mountList(rows)
    expect(w.get('[data-test="import-proposals-undefined-hint"]').text()).toBe(
      'Tienes 1 check-in por definir en «Por resolver»: escribe el hotel u omítelo.'
    )
    const inSection = w.get('[data-test="import-proposals-skip-undefined"]')
    expect(inSection.text()).toBe('Omitir los check-ins por definir (1)')
    await inSection.trigger('click')
    const inPending = w.get(
      '[data-test="import-activities-pending"] [data-test="import-skip-undefined-checkins"]'
    )
    await inPending.trigger('click')
    const expected = [{ client_id: checkin.client_id, action: 'skip' }]
    expect(w.emitted('patchMany')).toHaveLength(2)
    expect(bulkPatches(w, rows, 0)).toEqual(expected)
    expect(bulkPatches(w, rows, 1)).toEqual(expected)

    // Con section="pending" (móvil) el botón sigue en la cabecera de Por resolver.
    const mobile = mountList([flight, transfer, checkin], { section: 'pending' })
    expect(mobile.find('[data-test="import-skip-undefined-checkins"]').exists()).toBe(true)
  })

  it('las acciones en bloque se desactivan mientras se guarda cualquier fila', () => {
    const w = mountList([flight, transfer, checkin], { saving: new Set([transfer.client_id]) })
    expect(w.get('[data-test="import-proposals-discard-all"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-test="import-proposals-skip-undefined"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-test="import-skip-undefined-checkins"]').attributes('disabled')).toBeDefined()
    // También una fila que no es propuesta: omitir un vuelo cambia sus propuestas.
    const other = mountList([flight, transfer], { saving: new Set(['a1']) })
    expect(other.get('[data-test="import-proposals-discard-all"]').attributes('disabled')).toBeDefined()
    const idle = mountList([flight, transfer])
    expect(idle.get('[data-test="import-proposals-discard-all"]').attributes('disabled')).toBeUndefined()
  })

  it('el error del envío en bloque se pinta como alerta en la cabecera', () => {
    const w = mountList([flight, transfer], { proposalsError: 'No hemos podido guardar' })
    const alert = w.get('[data-test="import-proposals-error"]')
    expect(alert.attributes('role')).toBe('alert')
    expect(alert.classes()).toEqual(expect.arrayContaining(['text-failed-fg', 'bg-failed-bg']))
  })

  it('en móvil (pending + ready) la alerta del bloque sale una sola vez', () => {
    const error = { proposalsError: 'No hemos podido guardar' }
    const alerts = (rows: ImportActivityRow[]) => {
      const pending = mountList(rows, { ...error, section: 'pending' })
      const ready = mountList(rows, { ...error, section: 'ready' })
      return [pending, ready].flatMap((w) => w.findAll('[role="alert"]'))
    }
    // Con check-ins por definir, en "Por resolver" (junto a su botón).
    const withCheckin = alerts([flight, transfer, checkin])
    expect(withCheckin).toHaveLength(1)
    expect(withCheckin[0].attributes('data-test')).toBe('import-pending-proposals-error')
    // Sin ellos, en la sección de propuestas.
    const withoutCheckin = alerts([flight, pendingRow, transfer])
    expect(withoutCheckin).toHaveLength(1)
    expect(withoutCheckin[0].attributes('data-test')).toBe('import-proposals-error')
  })

  it('las cabeceras de día de Propuestas no ofrecen "Volver a leer las de este día"', () => {
    // Mismo día: el vuelo y su traslado. En Listas sí se ofrece; en Propuestas, no.
    const flight2 = activityRow({ client_id: 'a3', title: 'Vuelo MAD → BCN' })
    const w = mountList([flight, flight2, transfer], { reextractEnabled: true })
    const dayAction = '[data-test="import-day-reextract"]'
    expect(w.find(`[data-test="import-activities-ready"] ${dayAction}`).exists()).toBe(true)
    expect(w.find(`[data-test="import-proposals"] ${dayAction}`).exists()).toBe(false)
  })

  it('en móvil va plegada mientras quede algo por resolver', async () => {
    stubMatchMedia(true)
    const w = mountList([flight, transfer, checkin])
    const toggle = w.get('[data-test="import-proposals-toggle"]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(idsIn(w, 'import-proposals')).toEqual([])
    await toggle.trigger('click')
    expect(idsIn(w, 'import-proposals')).toEqual([transfer.client_id])
  })
})
