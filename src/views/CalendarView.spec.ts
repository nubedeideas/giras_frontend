import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Component } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { useActivitiesStore } from '@/stores/activities'
import { useCalendarStore } from '@/stores/calendar'
import { useToursStore } from '@/stores/tours'
import type { Tour } from '@/types'
import type { Activity } from '@/composables/useActivities'
import { jsonResponse } from '@/test/http'
import { flightEnrichment } from '@/test/enrichment'
import CalendarView from './CalendarView.vue'

const stubs: Record<string, Component | boolean> = {
  CalendarGrid: true,
  ActivityDetail: true,
  MobileDetailOverlay: true,
  SelectTourModal: true,
  AddActivityModal: true,
  CreateActivityModal: true,
  ImportDropModal: true,
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  )
})

function setTour(isAdmin = true) {
  const tours = useToursStore()
  tours.tours = [
    {
      id: 1,
      uuid: 'T1',
      name: 'Gira',
      current_user_is_admin: isAdmin,
      timezone: 'Asia/Tokyo',
    } as Tour,
  ]
  tours.activeTourId = 1
}

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/calendar', component: CalendarView }],
  })
  await router.push('/calendar')
  await router.isReady()
  vi.spyOn(useActivitiesStore(), 'loadActivities').mockResolvedValue()
  const w = mount({ template: '<RouterView />' }, { global: { plugins: [router, i18n], stubs } })
  await flushPromises()
  return w
}

describe('CalendarView: Añadir desde el panel lateral', () => {
  it('C3 (F5b-1): la opción Google de "Añadir" abre ImportDropModal con Google', async () => {
    setTour()
    const w = await mountView()
    const add = w.findComponent({ name: 'AddActivityModal' })
    add.vm.$emit('openImportCal')
    await flushPromises()
    const drop = w.findComponent({ name: 'ImportDropModal' })
    expect(drop.props('show')).toBe(true)
    expect(drop.props('startWithGoogle')).toBe(true)
    expect(w.findComponent({ name: 'ImportCalActivitiesModal' }).exists()).toBe(false)
    drop.vm.$emit('close')
    await flushPromises()
    expect(drop.props('startWithGoogle')).toBe(false)
  })

  it('abre el alta y pasa el día seleccionado como fecha inicial', async () => {
    setTour()
    const w = await mountView()
    useCalendarStore().selectedDate = '2026-12-03'
    await flushPromises()

    await w.get('[data-test="calendar-day-add"]').trigger('click')
    const add = w.findComponent({ name: 'AddActivityModal' })
    expect(add.props('show')).toBe(true)
    expect(add.props('canImport')).toBe(true)

    add.vm.$emit('close')
    add.vm.$emit('openCreate')
    await flushPromises()
    const create = w.findComponent({ name: 'CreateActivityModal' })
    expect(create.props('show')).toBe(true)
    expect(create.props('initialDate')).toBe('2026-12-03')
  })

  it('sin día seleccionado no prerrellena fecha', async () => {
    setTour()
    const w = await mountView()

    await w.get('[data-test="calendar-add"]').trigger('click')
    expect(w.findComponent({ name: 'AddActivityModal' }).props('show')).toBe(true)
    expect(w.findComponent({ name: 'CreateActivityModal' }).props('initialDate')).toBeNull()
  })

  it('no hay botón de alta para quien no es admin', async () => {
    setTour(false)
    const w = await mountView()
    expect(w.find('[data-test="calendar-add"]').exists()).toBe(false)
  })

  it('sin gira activa (móvil) sigue el camino de Actividades: elegir gira y luego el alta', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    )
    stubs.MobileDetailOverlay = { template: '<div><slot /></div>' } 
    try {
      const w = await mountView()
      useCalendarStore().selectedDate = '2026-12-03'
      await flushPromises()

      await w.get('[data-test="calendar-add"]').trigger('click')
      const select = w.findComponent({ name: 'SelectTourModal' })
      expect(select.props('show')).toBe(true)
      expect(w.findComponent({ name: 'AddActivityModal' }).props('show')).toBe(false)

      select.vm.$emit('selected')
      await flushPromises()
      expect(w.findComponent({ name: 'AddActivityModal' }).props('show')).toBe(true)
      expect(w.findComponent({ name: 'CreateActivityModal' }).props('initialDate')).toBeNull()
    } finally {
      stubs.MobileDetailOverlay = true
    }
  })
})

const DETAIL_CHILDREN = [
  'EditActivityModal',
  'CreateNotificationModal',
  'AddContactsToNotificationModal',
  'UrgentNoticeModal',
  'ActivityRecipientsPanel',
]

describe('CalendarView: detalle enriquecido', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    stubs.ActivityDetail = true
    for (const name of DETAIL_CHILDREN) delete stubs[name]
  })

  it('al seleccionar un vuelo, el detalle muestra el bloque de vuelo', async () => {
    const detail = {
      uuid: 'F1',
      title: 'Vuelo a Lisboa',
      description: '',
      scheduled_at: '2026-12-04T08:30:00Z',
      end_at: '2026-12-04T10:45:00Z',
      timezone: 'UTC',
      effective_timezone: 'Europe/Madrid',
      all_day: false,
      status: 'scheduled',
      priority: 'normal',
      location_name: 'MAD',
      location_address: '',
      destination_name: 'LIS',
      destination_address: '',
      destination_timezone: 'Europe/Lisbon',
      notes: '',
      cost: null,
      currency: 'EUR',
      external_id: '',
      external_source: '',
      activity_type: {
        uuid: 'AT1',
        code: 'flight',
        name: 'Vuelo',
        category: 'logistics',
        icon: 'plane',
        color: '#1a8fff',
        has_destination: true,
        has_duration: true,
      },
      tour: 'T1',
      enrichment: flightEnrichment(),
      created_at: '2026-11-23T10:00:00Z',
      updated_at: '2026-11-23T10:00:00Z',
    } satisfies Activity
    // Peticiones en paralelo (detalle, notificaciones): se responde por URL.
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) => {
        const url = String(input)
        if (url.includes('/events/activities/F1/')) return jsonResponse(detail)
        return jsonResponse({ count: 0, next: null, previous: null, results: [] })
      })
    )
    stubs.ActivityDetail = false
    for (const name of DETAIL_CHILDREN) stubs[name] = true
    setTour()
    const w = await mountView()
    await useActivitiesStore().selectActivity('F1')
    await flushPromises()

    const block = w.get('[data-test="enrichment-block"]')
    expect(block.text()).toContain('Vuelo')
    expect(block.find('[data-test="enrichment-flight"]').exists()).toBe(true)
    expect(block.get('[data-test="flight-heading"]').text()).toBe('IB3456 · Iberia')
    expect(block.get('[data-test="flight-departure-time"]').text()).toBe('09:30H')
  })
})
