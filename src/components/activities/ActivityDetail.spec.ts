import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { Settings } from 'luxon'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { useActivitiesStore } from '@/stores/activities'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
import type { Tour } from '@/types'
import type { Activity } from '@/composables/useActivities'
import ActivityDetail from './ActivityDetail.vue'
import { flightEnrichment, venueEnrichment } from '@/test/enrichment'

const originalZone = Settings.defaultZone

function activity(overrides: Partial<Activity> = {}): Activity {
  return {
    uuid: 'A1',
    title: 'Concierto',
    description: '',
    scheduled_at: '2027-03-03T20:00:00Z',
    end_at: null,
    timezone: 'Europe/Madrid',
    all_day: false,
    status: 'scheduled',
    priority: 'normal',
    location_name: '',
    location_address: '',
    destination_name: '',
    destination_address: '',
    destination_timezone: '',
    notes: '',
    cost: null,
    currency: 'EUR',
    external_id: '',
    external_source: '',
    activity_type: null,
    created_at: '2026-11-23T10:00:00Z',
    updated_at: '2026-11-23T10:00:00Z',
    ...overrides,
  }
}

async function mountWith(source: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }],
  })
  await router.push('/')
  useActivitiesStore().selectedDetail = activity({ external_source: source })
  const w = shallowMount(ActivityDetail, {
    global: { plugins: [i18n, router], stubs: { GlassBlock: false } },
  })
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async () => jsonResponse({ count: 0, next: null, previous: null, results: [] }))
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  Settings.defaultZone = originalZone
})

async function mountActivity(overrides: Partial<Activity>) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }],
  })
  await router.push('/')
  useActivitiesStore().selectedDetail = activity(overrides)
  const w = shallowMount(ActivityDetail, {
    global: { plugins: [i18n, router], stubs: { GlassBlock: false } },
  })
  await flushPromises()
  return w
}

describe('ActivityDetail › origen (F3)', () => {
  it('etiquetas por i18n de google_calendar, ics e import_job; el resto tal cual', async () => {
    expect((await mountWith('ics')).get('[data-test="activity-source"]').text()).toBe(
      'Calendario (iCal o Google)'
    )
    expect((await mountWith('import_job')).get('[data-test="activity-source"]').text()).toBe(
      'Importación'
    )
    expect((await mountWith('google_calendar')).get('[data-test="activity-source"]').text()).toBe(
      'Google Calendar'
    )
    expect((await mountWith('gsheet')).get('[data-test="activity-source"]').text()).toBe(
      'Hoja de Google'
    )
    expect((await mountWith('otro')).get('[data-test="activity-source"]').text()).toBe('otro')
    expect((await mountWith('')).find('[data-test="activity-source"]').exists()).toBe(false)
  })
})

describe('ActivityDetail › bloque enriquecido (fase B)', () => {
  it('con enrichment pinta el bloque con el título de su tipo', async () => {
    const w = await mountActivity({ enrichment: flightEnrichment() })
    const block = w.get('[data-test="enrichment-block"]')
    expect(block.text()).toContain('Vuelo')
    const inner = w.findComponent({ name: 'ActivityEnrichment' })
    expect(inner.props('variant')).toBe('full')
    expect(inner.props('enrichment')).toEqual(flightEnrichment())
  })

  it('con enrichment null o ausente no hay bloque', async () => {
    expect((await mountActivity({ enrichment: null })).find('[data-test="enrichment-block"]').exists()).toBe(false)
    expect((await mountActivity({})).find('[data-test="enrichment-block"]').exists()).toBe(false)
  })

  it('recinto: «Información» deja de repetir ubicación y destino; vuelo los mantiene', async () => {
    const venue = await mountActivity({
      enrichment: venueEnrichment(),
      location_name: 'Palau Sant Jordi',
      destination_name: 'Barcelona',
    })
    expect(venue.find('[data-test="info-location"]').exists()).toBe(false)
    expect(venue.find('[data-test="info-destination"]').exists()).toBe(false)

    const flight = await mountActivity({
      enrichment: flightEnrichment(),
      location_name: 'MAD',
      destination_name: 'LIS',
    })
    expect(flight.find('[data-test="info-location"]').exists()).toBe(true)
    expect(flight.find('[data-test="info-destination"]').exists()).toBe(true)
  })
})

describe('ActivityDetail › cabecera en la zona efectiva (E9)', () => {
  it('pinta fecha y hora en effective_timezone, no en la del navegador, con su abreviatura', async () => {
    Settings.defaultZone = 'America/New_York'
    const w = await mountActivity({
      scheduled_at: '2027-03-03T20:00:00Z',
      end_at: '2027-03-03T22:30:00Z',
      timezone: 'UTC',
      effective_timezone: 'Europe/Madrid',
    })
    expect(w.get('[data-test="activity-start"]').text()).toBe('mié 3 mar 2027 · 21:00H')
    expect(w.get('[data-test="activity-end"]').text()).toBe('23:30H')
    expect(w.get('[data-test="activity-zone"]').text()).toBe('GMT+1')
    expect(w.get('[data-test="activity-end-zone"]').text()).toBe('GMT+1')
    expect(w.get('[data-test="info-timezone"]').text()).toBe('Europe/Madrid')
  })

  it('sin effective_timezone usa la zona propia, no la del navegador', async () => {
    Settings.defaultZone = 'America/New_York'
    const w = await mountActivity({ scheduled_at: '2027-03-03T20:00:00Z' })
    expect(w.get('[data-test="activity-start"]').text()).toBe('mié 3 mar 2027 · 21:00H')
    expect(w.get('[data-test="activity-zone"]').text()).toBe('GMT+1')
  })

  it('misma zona que el navegador → sin abreviatura', async () => {
    Settings.defaultZone = 'Europe/Madrid'
    const w = await mountActivity({ scheduled_at: '2027-03-03T20:00:00Z' })
    expect(w.get('[data-test="activity-start"]').text()).toBe('mié 3 mar 2027 · 21:00H')
    expect(w.find('[data-test="activity-zone"]').exists()).toBe(false)
  })

  it('vuelo: salida en la zona del aeropuerto de salida y fin en la del de llegada', async () => {
    // Caso real: actividad en Europe/Malta, MIA → MAD, navegador en Madrid.
    Settings.defaultZone = 'Europe/Madrid'
    const base = flightEnrichment()
    const w = await mountActivity({
      scheduled_at: '2026-12-04T23:00:00Z',
      end_at: '2026-12-05T08:30:00Z',
      timezone: 'Europe/Malta',
      effective_timezone: 'Europe/Malta',
      enrichment: {
        ...base,
        flight: {
          ...base.flight!,
          departure: {
            ...base.flight!.departure,
            code: 'MIA',
            local: '2026-12-04T18:00:00-05:00',
            timezone: 'America/New_York',
          },
          arrival: {
            ...base.flight!.arrival,
            code: 'MAD',
            local: '2026-12-05T09:30:00+01:00',
            timezone: 'Europe/Madrid',
          },
        },
      },
    })
    expect(w.get('[data-test="activity-start"]').text()).toBe('vie 4 dic 2026 · 18:00H')
    expect(w.get('[data-test="activity-zone"]').text()).toBe('EST')
    expect(w.get('[data-test="activity-end"]').text()).toBe('09:30H')
    expect(w.find('[data-test="activity-end-zone"]').exists()).toBe(false)
    expect(w.get('[data-test="info-timezone"]').text()).toBe('America/New_York')
    expect(w.findComponent({ name: 'ActivityEnrichment' }).props('zone')).toBe('America/New_York')
  })

  it('todo el día: solo la fecha', async () => {
    Settings.defaultZone = 'America/New_York'
    const w = await mountActivity({
      scheduled_at: '2027-03-03T00:00:00+01:00',
      all_day: true,
      effective_timezone: 'Europe/Madrid',
    })
    expect(w.get('[data-test="activity-start"]').text()).toBe('mié 3 mar 2027')
    expect(w.find('[data-test="activity-zone"]').exists()).toBe(false)
  })
})

describe('ActivityDetail › Simular WhatsApp (fase C)', () => {
  async function mountAs(isAdmin: boolean) {
    const tours = useToursStore()
    tours.tours = [{ uuid: 'T1', name: 'Gira', current_user_is_admin: isAdmin } as Tour]
    return mountActivity({ tour: 'T1' })
  }

  it('admin de la gira: botón en la cabecera de «Notificaciones» que abre el modal', async () => {
    const w = await mountAs(true)
    expect(w.text()).toContain('Notificaciones')
    const btn = w.get('[data-test="wa-preview-open"]')
    const modal = w.findComponent({ name: 'WhatsAppPreviewModal' })
    expect(modal.exists()).toBe(true)
    expect(modal.props('show')).toBe(false)
    expect(modal.props('activityUuid')).toBe('A1')
    await btn.trigger('click')
    expect(modal.props('show')).toBe(true)
  })

  it('miembro no admin: ni botón ni modal', async () => {
    const w = await mountAs(false)
    expect(w.find('[data-test="wa-preview-open"]').exists()).toBe(false)
    expect(w.findComponent({ name: 'WhatsAppPreviewModal' }).exists()).toBe(false)
  })
})

describe('ActivityDetail › crear notificación (solo el TM, 2026-12-06)', () => {
  async function mountAs(isAdmin: boolean) {
    const tours = useToursStore()
    tours.tours = [{ uuid: 'T1', name: 'Gira', current_user_is_admin: isAdmin } as Tour]
    return mountActivity({ tour: 'T1' })
  }

  it('TM de la gira: botón «Crear notificación» y su modal', async () => {
    const w = await mountAs(true)
    expect(w.find('[data-testid="create-notification"]').exists()).toBe(true)
    expect(w.findComponent({ name: 'CreateNotificationModal' }).exists()).toBe(true)
  })

  it('staff de Giras sin ser TM: botón y modales de creación', async () => {
    useAuthStore().user = { uuid: 'U1', is_staff: true } as ReturnType<typeof useAuthStore>['user']
    const w = await mountAs(false)
    expect(w.find('[data-testid="create-notification"]').exists()).toBe(true)
    expect(w.findComponent({ name: 'CreateNotificationModal' }).exists()).toBe(true)
    expect(w.findComponent({ name: 'AddContactsToNotificationModal' }).exists()).toBe(true)
  })

  it('resto del crew: ni botón ni modal de creación', async () => {
    const w = await mountAs(false)
    expect(w.find('[data-testid="create-notification"]').exists()).toBe(false)
    expect(w.findComponent({ name: 'CreateNotificationModal' }).exists()).toBe(false)
    expect(w.findComponent({ name: 'AddContactsToNotificationModal' }).exists()).toBe(false)
  })
})

describe('ActivityDetail › ruta en la cabecera (spec 2026-12-07 R)', () => {
  const transport = {
    uuid: 'T',
    code: 'transport',
    name: 'Traslado',
    category: 'logistics',
    icon: '',
    color: '#000',
    has_destination: true,
    has_duration: true,
  }

  it('solo origen → «Desde X»; solo destino → «Hasta Y» (nunca «→ Y»)', async () => {
    const from = await mountActivity({ activity_type: transport, location_name: 'Hotel Arts' })
    expect(from.get('[data-test="activity-header-place"]').text()).toBe('Desde Hotel Arts')

    const to = await mountActivity({ activity_type: transport, destination_name: 'Palau' })
    const label = to.get('[data-test="activity-header-place"]').text()
    expect(label).toBe('Hasta Palau')
    expect(label).not.toContain('→')
  })

  it('con los dos extremos «A → B»; un tipo sin destino pinta solo el lugar', async () => {
    const both = await mountActivity({
      activity_type: transport,
      location_name: 'Hotel',
      destination_name: 'Palau',
    })
    expect(both.get('[data-test="activity-header-place"]').text()).toBe('Hotel → Palau')

    const show = await mountActivity({
      activity_type: { ...transport, code: 'show', has_destination: false },
      location_name: 'WiZink',
    })
    expect(show.get('[data-test="activity-header-place"]').text()).toBe('WiZink')
  })

  it('sin lugar no pinta la fila', async () => {
    const w = await mountActivity({ activity_type: transport })
    expect(w.find('[data-test="activity-header-place"]').exists()).toBe(false)
  })
})

describe('ActivityDetail › plantillas v2', () => {
  function stubByPath(byPath: Record<string, () => Response>) {
    const fn = vi.fn<typeof fetch>(async (input) => {
      const path = new URL(String(input)).pathname
      const handler = byPath[path]
      return handler
        ? handler()
        : jsonResponse({ count: 0, next: null, previous: null, results: [] })
    })
    vi.stubGlobal('fetch', fn)
    return fn
  }

  it('TM: «Confirmaciones» desde confirmations/summary/ (por persona)', async () => {
    const fn = stubByPath({
      '/api/notifications/confirmations/summary/': () =>
        jsonResponse({ results: [{ activity_uuid: 'A1', confirmed: 2, total: 5 }] }),
    })
    useToursStore().tours = [{ uuid: 'T1', name: 'Gira', current_user_is_admin: true } as Tour]
    const w = await mountActivity({ tour: 'T1' })
    const call = fn.mock.calls.find(([u]) => String(u).includes('/confirmations/summary/'))
    const url = new URL(String(call?.[0]))
    expect(url.searchParams.get('tour')).toBe('T1')
    expect(url.searchParams.get('activities')).toBe('A1')
    expect(w.text()).toContain('Confirmaciones: 2 de 5')
  })

  it('TM: nada mientras carga ni si falla (nunca la suma por mensajes)', async () => {
    let resolve: (r: Response) => void = () => {}
    stubByPath({
      '/api/notifications/confirmations/summary/': () =>
        new Promise<Response>((r) => (resolve = r)) as unknown as Response,
      // Una notificación confirmable enviada: la suma por mensajes daría «1 de 4».
      '/api/notifications/': () =>
        jsonResponse({
          count: 1,
          next: null,
          previous: null,
          results: [
            { uuid: 'N1', confirmable: true, status: 'sent', confirmed_count: 1, recipient_count: 4 },
          ],
        }),
    })
    useToursStore().tours = [{ uuid: 'T1', name: 'Gira', current_user_is_admin: true } as Tour]
    const w = await mountActivity({ tour: 'T1' })
    expect(w.text()).not.toContain('Confirmaciones:')
    expect(w.findAllComponents({ name: 'NotificationCard' })).toHaveLength(1)
    resolve(jsonResponse({ detail: 'x' }, 500))
    await flushPromises()
    expect(w.text()).not.toContain('Confirmaciones:')
  })

  it('demo: no pide el resumen ni los avisos', async () => {
    const fn = stubByPath({})
    useToursStore().tours = [{ uuid: 'T1', name: 'Gira', current_user_is_admin: true } as Tour]
    useAuthStore().isDemoMode = true
    await mountActivity({ tour: 'T1' })
    expect(fn.mock.calls.some(([u]) => String(u).includes('/confirmations/summary/'))).toBe(false)
  })

  it('sin ser TM no pide el resumen', async () => {
    const fn = stubByPath({})
    useToursStore().tours = [{ uuid: 'T1', name: 'Gira', current_user_is_admin: false } as Tour]
    await mountActivity({ tour: 'T1' })
    expect(fn.mock.calls.some(([u]) => String(u).includes('/confirmations/summary/'))).toBe(false)
  })

  it('TM: monta el banner de avisos de cambio de esta actividad', async () => {
    stubByPath({})
    useToursStore().tours = [{ uuid: 'T1', name: 'Gira', current_user_is_admin: true } as Tour]
    const w = await mountActivity({ tour: 'T1' })
    const banner = w.findComponent({ name: 'ActivityChangeNotices' })
    expect(banner.exists()).toBe(true)
    expect(banner.props()).toEqual({
      activityUuid: 'A1',
      tourUuid: 'T1',
      scheduledAt: '2027-03-03T20:00:00Z',
    })
  })

  it('al pedir borrar, sugiere cancelar para poder avisar', async () => {
    stubByPath({})
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    })
    await router.push('/')
    useActivitiesStore().selectedDetail = activity({ tour: 'T1' })
    const w = shallowMount(ActivityDetail, {
      global: { plugins: [i18n, router], stubs: { GlassBlock: false, BtnSecondary: false } },
    })
    await flushPromises()
    expect(w.find('[data-test="delete-hint-cancel"]').exists()).toBe(false)
    const del = w.findAll('button').find((b) => b.text().includes('Eliminar'))
    await del?.trigger('click')
    expect(w.get('[data-test="delete-hint-cancel"]').text()).toBe(
      'Si el equipo ya la tiene en su agenda, mejor cancélala: así podrás avisarles.'
    )
  })
})
