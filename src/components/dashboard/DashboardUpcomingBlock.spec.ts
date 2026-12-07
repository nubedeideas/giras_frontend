import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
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

async function mountBlock(activities: ActivityListItem[]) {
  const tours = useToursStore()
  tours.tours = [{ id: 1, uuid: 'T1', name: 'Gira', current_user_is_admin: true } as never]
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
