import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createHead } from '@unhead/vue/client'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { DATE, TOKEN, dayActivity, daySheet } from '@/test/daySheet'
import type { CrewDaySheet } from '@/composables/useDaySheet'
import DaySheetView from './DaySheetView.vue'

// Avisos en el momento justo, F4 (spec 2026-12-19 §7.3): «Cambiado · antes 15:00H» en las
// actividades cambiadas y bloque de canceladas desde el último Day Sheet, en el portal y en el TM.

const route = vi.hoisted(() => ({
  current: { name: 'crew-day', params: {} as Record<string, string | undefined> },
}))
vi.mock('vue-router', () => ({ useRoute: () => route.current }))

beforeAll(() => {
  vi.stubEnv('TZ', 'Pacific/Auckland')
})
afterAll(() => {
  vi.unstubAllEnvs()
})

const CREW_PATH = `/api/crew/${TOKEN}/day/${DATE}/`
const TOUR_PATH = `/api/tours/T1/day-sheet/${DATE}/`

function stubApi(path: string, body: CrewDaySheet) {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input) =>
      new URL(String(input)).pathname === path
        ? jsonResponse(body)
        : jsonResponse({ detail: 'x' }, 404)
    )
  )
}

async function mountView() {
  const w = mount(DaySheetView, {
    global: { plugins: [i18n, createHead()], stubs: { RouterLink: RouterLinkStub } },
  })
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  route.current = { name: 'crew-day', params: { token: TOKEN, date: DATE } }
})

// Formas copiadas de `build_day_sheet` (apps/crew/tests/test_day_sheet_changes.py).
const TIME_CHANGE = {
  kind: 'changed',
  before_time: '21:00',
  before_date: DATE,
  fields: ['scheduled_at'],
}
const PLACE_CHANGE = {
  kind: 'changed',
  before_time: null,
  before_date: null,
  fields: ['location_name', 'location_address'],
}

describe('DaySheetView: cambios desde el último Day Sheet', () => {
  it('marca la actividad cambiada con «Cambiado» y «antes», y no las demás', async () => {
    stubApi(
      CREW_PATH,
      daySheet({
        activities: [
          dayActivity({ uuid: 'a1', title: 'Prueba de sonido', change: null }),
          dayActivity({ uuid: 'a2', change: TIME_CHANGE }),
        ],
        cancelled_since_last: [],
      })
    )
    const w = await mountView()
    expect(w.findAll('[data-testid="day-activity-change"]')).toHaveLength(1)
    const mark = w.get('[data-activity-uuid="a2"] [data-testid="day-activity-change"]')
    expect(mark.attributes('data-kind')).toBe('changed')
    expect(mark.get('[data-status]').attributes('data-status')).toBe('pending')
    expect(mark.get('[data-status]').text()).toBe('Cambiado')
    const before = mark.get('[data-testid="day-activity-before"]')
    expect(before.text()).toBe('antes 21:00H')
    expect(before.classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))
    const plain = w.get('[data-activity-uuid="a1"]')
    expect(plain.find('[data-testid="day-activity-change"]').exists()).toBe(false)
  })

  it('hora anterior de otro día: «antes» con la fecha corta', async () => {
    stubApi(
      CREW_PATH,
      daySheet({
        activities: [
          dayActivity({
            uuid: 'a2',
            change: { ...TIME_CHANGE, before_time: '12:00', before_date: '2026-12-03' },
          }),
        ],
        cancelled_since_last: [],
      })
    )
    const w = await mountView()
    expect(w.get('[data-testid="day-activity-before"]').text()).toBe('antes jue 03/12 12:00H')
  })

  it('before_time ISO (tolerancia): la hora en la zona de la actividad', async () => {
    stubApi(
      CREW_PATH,
      daySheet({
        activities: [
          dayActivity({
            uuid: 'a2',
            change: { kind: 'changed', before_time: '2026-12-04T14:00:00Z', fields: [] },
          }),
        ],
      })
    )
    const w = await mountView()
    expect(w.get('[data-testid="day-activity-before"]').text()).toBe('antes 15:00H')
  })

  it('cambio de lugar y reactivada sin hora: solo «Changed»; con hora, «was»', async () => {
    i18n.global.locale.value = 'en'
    stubApi(
      CREW_PATH,
      daySheet({
        activities: [
          dayActivity({ uuid: 'a2', change: PLACE_CHANGE }),
          dayActivity({
            uuid: 'a3',
            change: { kind: 'reactivated', before_time: null, before_date: null, fields: [] },
          }),
          dayActivity({
            uuid: 'a4',
            change: {
              kind: 'reactivated',
              before_time: '09:05',
              before_date: DATE,
              fields: ['scheduled_at'],
            },
          }),
        ],
        cancelled_since_last: [],
      })
    )
    const w = await mountView()
    for (const uuid of ['a2', 'a3']) {
      const mark = w.get(`[data-activity-uuid="${uuid}"] [data-testid="day-activity-change"]`)
      expect(mark.text()).toBe('Changed')
      expect(mark.find('[data-testid="day-activity-before"]').exists()).toBe(false)
    }
    expect(w.get('[data-activity-uuid="a4"] [data-testid="day-activity-before"]').text()).toBe(
      'was 09:05H'
    )
  })

  it('canceladas: bloque off con su hora; en la timeline, sin «Cambiado» duplicado', async () => {
    stubApi(
      CREW_PATH,
      daySheet({
        activities: [
          dayActivity({ uuid: 'a1', change: null }),
          dayActivity({
            uuid: 'talk',
            title: 'Entrevista Radio 3',
            status: 'cancelled',
            change: { kind: 'cancelled', before_time: '12:30', before_date: DATE, fields: [] },
          }),
          dayActivity({
            uuid: 'lunch',
            title: 'Comida con promotor',
            all_day: true,
            status: 'cancelled',
            change: { kind: 'cancelled', before_time: null, before_date: null, fields: [] },
          }),
        ],
        cancelled_since_last: [
          { activity_uuid: 'talk', title: 'Entrevista Radio 3', before_time: '12:30' },
          { activity_uuid: 'lunch', title: 'Comida con promotor', before_time: null },
        ],
      })
    )
    const w = await mountView()
    expect(w.find('[data-testid="day-activity-change"]').exists()).toBe(false)
    expect(
      w.get('[data-activity-uuid="talk"] [data-testid="day-activity-status"]').text()
    ).toBe('Cancelada')
    const block = w.get('[data-testid="day-cancelled"]')
    expect(block.classes()).toEqual(expect.arrayContaining(['bg-off-bg', 'text-off-fg']))
    expect(block.text()).toContain('Canceladas desde el último Day Sheet')
    const items = block.findAll('[data-testid="day-cancelled-item"]')
    expect(items).toHaveLength(2)
    expect(items[0].get('[data-testid="day-cancelled-time"]').text()).toBe('12:30H')
    expect(items[0].text()).toContain('Entrevista Radio 3')
    expect(items[1].find('[data-testid="day-cancelled-time"]').exists()).toBe(false)
    const schedule = w.get('[data-testid="day-schedule"]')
    expect(schedule.find('[data-testid="day-cancelled"]').exists()).toBe(true)
    expect(w.html()).not.toMatch(/opacity-/)
  })

  it('día libre con canceladas: también aparece el bloque', async () => {
    stubApi(
      CREW_PATH,
      daySheet({
        day_kind: 'day_off',
        key_times: { departure: null, flight: null, show: null },
        activities: [],
        cancelled_since_last: [{ activity_uuid: 'x', title: 'Concierto', before_time: '21:30' }],
      })
    )
    const w = await mountView()
    expect(w.get('[data-testid="day-cancelled-time"]').text()).toBe('21:30H')
  })

  it('sin cambios: lista vacía y change null no pintan nada', async () => {
    stubApi(
      CREW_PATH,
      daySheet({ activities: [dayActivity({ change: null })], cancelled_since_last: [] })
    )
    const w = await mountView()
    expect(w.find('[data-testid="day-activity-change"]').exists()).toBe(false)
    expect(w.find('[data-testid="day-cancelled"]').exists()).toBe(false)
  })

  it('backend anterior a F4 (campos ausentes): sin marcas ni bloque, sin romper', async () => {
    const sheet = daySheet()
    delete sheet.cancelled_since_last
    sheet.activities.forEach((a) => delete a.change)
    stubApi(CREW_PATH, sheet)
    const w = await mountView()
    expect(w.findAll('[data-testid="day-activity"]').length).toBeGreaterThan(0)
    expect(w.find('[data-testid="day-activity-change"]').exists()).toBe(false)
    expect(w.find('[data-testid="day-cancelled"]').exists()).toBe(false)
  })

  it('modo tour (TM): mismas marcas y bloque', async () => {
    localStorage.setItem('gs_access_token', 'access')
    route.current = { name: 'tour-day-sheet', params: { tourUuid: 'T1', date: DATE } }
    stubApi(
      TOUR_PATH,
      daySheet({
        viewer: 'member',
        contact: null,
        portal_range: null,
        activities: [dayActivity({ change: TIME_CHANGE })],
        cancelled_since_last: [
          { activity_uuid: 'sign', title: 'Firma de discos', before_time: '18:00' },
        ],
      })
    )
    const w = await mountView()
    expect(w.get('[data-testid="day-activity-before"]').text()).toBe('antes 21:00H')
    expect(w.get('[data-testid="day-cancelled"]').text()).toContain('Firma de discos')
  })
})
