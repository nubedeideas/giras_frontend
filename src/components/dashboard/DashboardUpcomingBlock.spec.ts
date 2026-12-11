import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { DateTime } from 'luxon'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { useActivitiesStore } from '@/stores/activities'
import { useToursStore } from '@/stores/tours'
import type { ActivityListItem } from '@/composables/useActivities'
import DashboardUpcomingBlock from './DashboardUpcomingBlock.vue'

const NOW = DateTime.fromISO('2026-12-10T08:00:00+01:00', { setZone: true })

function item(over: Partial<ActivityListItem> = {}): ActivityListItem {
  return {
    uuid: 'A1',
    title: 'Traslado al recinto',
    scheduled_at: '2026-12-10T09:00:00Z',
    end_at: null,
    timezone: 'Europe/Madrid',
    local_start_time: null,
    status: 'scheduled',
    priority: 'normal',
    all_day: false,
    location_name: '',
    destination_name: '',
    activity_type_name: 'Traslado',
    activity_type_code: 'transport',
    activity_type_icon: '',
    activity_type_color: '#000',
    activity_type_has_destination: true,
    category: 'logistics',
    ...over,
  }
}

async function mountBlock(activities: ActivityListItem[], admin = true) {
  const tours = useToursStore()
  tours.tours = [{ id: 1, uuid: 'T1', name: 'Gira', current_user_is_admin: admin } as never]
  tours.activeTourId = 1
  const store = useActivitiesStore()
  store.activities = activities
  store.loadedTourUuid = 'T1'
  store.loading = false
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }],
  })
  await router.push('/')
  return mount(DashboardUpcomingBlock, {
    props: { now: NOW },
    global: { plugins: [i18n, router] },
  })
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async () => jsonResponse({ count: 0, next: null, previous: null, results: [] }))
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('DashboardUpcomingBlock › ruta (spec 2026-12-07 R)', () => {
  it('un traslado con un solo extremo pinta «Desde X» / «Hasta Y»; un show, solo el lugar', async () => {
    const w = await mountBlock([
      item({ uuid: 'A1', location_name: 'Hotel Arts' }),
      item({ uuid: 'A2', scheduled_at: '2026-12-10T10:00:00Z', destination_name: 'Palau' }),
      item({
        uuid: 'A3',
        scheduled_at: '2026-12-10T19:00:00Z',
        activity_type_name: 'Concierto',
        activity_type_code: 'show',
        activity_type_has_destination: false,
        location_name: 'Palau',
      }),
    ])
    const subtitles = w
      .findAll('[data-testid="upcoming-subtitle"]')
      .map((s) => s.text().replace(/\s+/g, ' '))
    expect(subtitles).toEqual([
      'Traslado · Desde Hotel Arts',
      'Traslado · Hasta Palau',
      'Concierto · Palau',
    ])
  })
})

describe('DashboardUpcomingBlock › confirmaciones (plantillas v2, §4.3)', () => {
  it('una llamada con las filas visibles y chip «X/Y confirmados» en las que tienen resumen', async () => {
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        results: [
          { activity_uuid: 'A1', confirmed: 8, total: 10 },
          { activity_uuid: 'A2', confirmed: 3, total: 3 },
        ],
      })
    )
    vi.stubGlobal('fetch', fn)
    const w = await mountBlock([
      item({ uuid: 'A1' }),
      item({ uuid: 'A2', scheduled_at: '2026-12-10T10:00:00Z' }),
      item({ uuid: 'A3', scheduled_at: '2026-12-10T11:00:00Z' }),
    ])
    await flushPromises()

    expect(fn).toHaveBeenCalledTimes(1)
    const url = new URL(String(fn.mock.calls[0][0]))
    expect(url.pathname).toBe('/api/notifications/confirmations/summary/')
    expect(url.searchParams.get('tour')).toBe('T1')
    expect(url.searchParams.get('activities')).toBe('A1,A2,A3')

    const rows = w.findAll('[data-testid="upcoming-row"]')
    expect(rows[0].get('[data-testid="upcoming-confirmations"]').text()).toBe('8/10 confirmados')
    expect(
      rows[0].get('[data-testid="upcoming-confirmations"] [data-status]').attributes('data-status')
    ).toBe('pending')
    expect(
      rows[1].get('[data-testid="upcoming-confirmations"] [data-status]').attributes('data-status')
    ).toBe('sent')
    expect(rows[2].find('[data-testid="upcoming-confirmations"]').exists()).toBe(false)
  })

  it('sin ser TM no pide el resumen; en error, sin chips', async () => {
    const fn = vi.fn<typeof fetch>(async () => jsonResponse({ detail: 'x' }, 500))
    vi.stubGlobal('fetch', fn)
    const w = await mountBlock([item({ uuid: 'A1' })])
    await flushPromises()
    expect(w.find('[data-testid="upcoming-confirmations"]').exists()).toBe(false)

    setActivePinia(createPinia())
    fn.mockClear()
    const w2 = await mountBlock([item({ uuid: 'A1' })], false)
    await flushPromises()
    expect(fn).not.toHaveBeenCalled()
    expect(w2.find('[data-testid="upcoming-confirmations"]').exists()).toBe(false)
  })

  it('cambio de gira a mitad de petición: no pinta el resumen de la gira anterior', async () => {
    let resolveFirst: (r: Response) => void = () => {}
    const fn = vi.fn<typeof fetch>((input) => {
      const url = new URL(String(input))
      if (url.searchParams.get('tour') === 'T1') {
        return new Promise<Response>((r) => (resolveFirst = r))
      }
      return Promise.resolve(jsonResponse({ results: [] }))
    })
    vi.stubGlobal('fetch', fn)
    const w = await mountBlock([item({ uuid: 'A1' })])
    await flushPromises()

    // Cambia a la gira T2 (con la misma actividad visible por simplicidad).
    const tours = useToursStore()
    tours.tours = [
      { id: 1, uuid: 'T1', name: 'Gira', current_user_is_admin: true } as never,
      { id: 2, uuid: 'T2', name: 'Otra', current_user_is_admin: true } as never,
    ]
    tours.activeTourId = 2
    useActivitiesStore().loadedTourUuid = 'T2'
    await flushPromises()

    resolveFirst(jsonResponse({ results: [{ activity_uuid: 'A1', confirmed: 1, total: 2 }] }))
    await flushPromises()
    expect(w.find('[data-testid="upcoming-confirmations"]').exists()).toBe(false)
  })
})
