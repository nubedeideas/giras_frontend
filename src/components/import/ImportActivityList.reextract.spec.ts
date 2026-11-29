import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { activityRow } from '@/test/importJobs'
import { calendarActivityRow } from '@/test/importActivities'
import { stubMatchMedia } from '@/test/reminders'
import ImportActivityList from './ImportActivityList.vue'

// F5b-2 §4.5: "Volver a leer esta fila" y "Volver a leer las de este día" (C7: sin derivadas).

beforeEach(() => {
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
})

const checkout = activityRow({
  client_id: 'a2o',
  activity_type_code: 'hotel_checkout',
  type_name: 'Check-out',
  pair_id: 'p1',
  title: 'Salida Hotel',
})

function mountList(rows = [activityRow(), activityRow({ client_id: 'a2', needs_action: true }), checkout], enabled = true) {
  return mount(ImportActivityList, {
    props: { rows, tourTimezone: 'Europe/Madrid', saving: new Set<string>(), reextractEnabled: enabled },
    global: { plugins: [i18n] },
  })
}

describe('ImportActivityList · volver a leer', () => {
  it('por fila: solo en las filas propias del documento, no en el check-out derivado', async () => {
    const w = mountList()
    expect(w.find('[data-row="a1"] [data-test="import-activity-reextract"]').exists()).toBe(true)
    expect(w.find('[data-row="a2o"] [data-test="import-activity-reextract"]').exists()).toBe(false)
    const btn = w.get('[data-row="a1"] [data-test="import-activity-reextract"]')
    expect(btn.text()).toBe('Volver a leer esta fila')
    await btn.trigger('click')
    expect(w.emitted('reextract')?.[0]).toEqual([{ scope: 'row', clientIds: ['a1'] }])
  })

  it('por día: todas las filas que se pueden releer del día, de "Por resolver" y de "Listas"', async () => {
    const w = mountList()
    // El día sale en las dos partes (a2 por resolver; a1 lista): las dos ofrecen el día entero.
    const actions = w.findAll('[data-test="import-day-reextract"]')
    expect(actions).toHaveLength(2)
    expect(actions[0].text()).toBe('Volver a leer las de este día')
    await actions[0].trigger('click')
    const [payload] = w.emitted('reextract')?.[0] as [{ scope: string; clientIds: string[] }]
    expect(payload.scope).toBe('day')
    expect([...payload.clientIds].sort()).toEqual(['a1', 'a2'])
  })

  it('sin acción de día con una sola fila que releer, ni en calendarios ni sin permiso', () => {
    expect(mountList([activityRow(), checkout]).find('[data-test="import-day-reextract"]').exists()).toBe(false)
    const cal = mountList([calendarActivityRow(), calendarActivityRow({ client_id: 'a6' })])
    expect(cal.find('[data-test="import-activity-reextract"]').exists()).toBe(false)
    expect(cal.find('[data-test="import-day-reextract"]').exists()).toBe(false)
    const off = mountList(undefined, false)
    expect(off.find('[data-test="import-activity-reextract"]').exists()).toBe(false)
    expect(off.find('[data-test="import-day-reextract"]').exists()).toBe(false)
  })
})
