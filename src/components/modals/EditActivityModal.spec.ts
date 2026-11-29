import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { DateTime } from 'luxon'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch } from '@/test/reminders'
import { useToursStore } from '@/stores/tours'
import { useActivitiesStore } from '@/stores/activities'
import { useActivityProposalsStore } from '@/stores/activityProposals'
import { page } from '@/test/activityProposals'
import type { Activity } from '@/composables/useActivities'
import type { Tour } from '@/types'
import EditActivityModal from './EditActivityModal.vue'

function activity(over: Record<string, unknown> = {}): Activity {
  return {
    uuid: 'A1',
    tour: 'T1',
    title: 'Concierto',
    activity_type: { uuid: 'type-1', name: 'Concierto', code: 'concert', category: 'show' },
    status: 'scheduled',
    priority: 'normal',
    // 21:00 en Madrid (invierno, UTC+1).
    scheduled_at: '2026-12-01T20:00:00Z',
    end_at: '2026-12-01T22:30:00Z',
    timezone: 'Europe/Madrid',
    all_day: false,
    location_name: '',
    destination_name: '',
    notes: '',
    description: '',
    ...over,
  } as unknown as Activity
}

/** `detail`: lo que devuelve el GET del detalle al abrir; sin él, 404 (se usa el del store). */
function setup(detail?: Activity) {
  const bodies: Record<string, unknown>[] = []
  stubFetch((url, init) => {
    if (url.pathname.endsWith('/activity-types/')) {
      return jsonResponse({ count: 0, next: null, previous: null, results: [] })
    }
    if (url.pathname.endsWith('/events/activities/A1/') && (init?.method ?? 'GET') === 'GET') {
      return detail ? jsonResponse(detail) : jsonResponse({}, 404)
    }
    if (url.pathname.endsWith('/events/activities/A1/') && init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body))
      bodies.push(body)
      return jsonResponse({ ...activity(), ...body })
    }
    return jsonResponse({}, 404)
  })
  return bodies
}

async function mountOpen(act: Activity) {
  const w = mount(EditActivityModal, {
    props: { show: false, activity: act },
    global: { plugins: [i18n] },
  })
  await w.setProps({ show: true })
  await flushPromises()
  return w
}

function inputs(w: Awaited<ReturnType<typeof mountOpen>>) {
  return w.findAll<HTMLInputElement>('input[type="datetime-local"]')
}

function titleInput(w: Awaited<ReturnType<typeof mountOpen>>) {
  return w.findAll<HTMLInputElement>('input').find((i) => i.attributes('type') === undefined)!
}

async function save(w: Awaited<ReturnType<typeof mountOpen>>) {
  await w.findAll('button').find((b) => b.text() === 'Guardar cambios')!.trigger('click')
  await flushPromises()
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('EditActivityModal: zona horaria (F0 §4.3)', () => {
  it('muestra scheduled_at y end_at en la zona de la actividad', async () => {
    setup()
    const w = await mountOpen(activity())
    const [start, end] = inputs(w)
    expect(start.element.value).toBe('2026-12-01T21:00')
    expect(end.element.value).toBe('2026-12-01T23:30')
    expect(w.get('[data-testid="edit-activity-zone"]').text()).toBe('Hora local (Europe/Madrid)')
  })

  it('guarda la conversión inversa (hora de Madrid → UTC)', async () => {
    const bodies = setup()
    const w = await mountOpen(activity())
    const [start, end] = inputs(w)
    await start.setValue('2026-12-01T10:00')
    await end.setValue('2026-12-01T11:15')
    await save(w)
    expect(bodies).toHaveLength(1)
    expect(bodies[0].scheduled_at).toBe('2026-12-01T09:00:00.000Z')
    expect(bodies[0].end_at).toBe('2026-12-01T10:15:00.000Z')
  })

  it('sin cambios no manda ningún PATCH', async () => {
    const bodies = setup()
    const w = await mountOpen(activity())
    await save(w)
    expect(bodies).toHaveLength(0)
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('actividad sin zona válida: usa la de la gira activa', async () => {
    const store = useToursStore()
    store.tours = [{ id: 1, uuid: 'T1', name: 'Gira', timezone: 'America/Bogota' } as Tour]
    store.setActiveTourByUuid('T1')
    setup()
    const w = await mountOpen(activity({ timezone: '' }))
    // 20:00Z en Bogotá (UTC-5) son las 15:00.
    expect(inputs(w)[0].element.value).toBe('2026-12-01T15:00')
    expect(w.get('[data-testid="edit-activity-zone"]').text()).toBe('Hora local (America/Bogota)')
  })

  it('todo el día en Bogotá: manda la fecha en la zona y la zona en el PATCH', async () => {
    const bodies = setup()
    // 1-dic todo el día en Bogotá: 05:00Z a 04:59:59Z del día siguiente.
    const w = await mountOpen(
      activity({
        timezone: 'America/Bogota',
        all_day: true,
        scheduled_at: '2026-12-01T05:00:00Z',
        end_at: '2026-12-02T04:59:59Z',
      })
    )
    await w.get<HTMLInputElement>('input[type="date"]').setValue('2026-12-01')
    await save(w)
    expect(bodies[0]).toMatchObject({ all_day: true, timezone: 'America/Bogota', end_at: null })
    const sent = DateTime.fromISO(String(bodies[0].scheduled_at)).setZone('America/Bogota')
    expect(sent.toISODate()).toBe('2026-12-01')
  })

  it('el PATCH incluye la zona de la actividad también con hora', async () => {
    const bodies = setup()
    const w = await mountOpen(activity())
    await inputs(w)[0].setValue('2026-12-01T22:00')
    await save(w)
    expect(bodies[0].timezone).toBe('Europe/Madrid')
  })
})

describe('EditActivityModal: PATCH solo con lo cambiado (propuestas F2a)', () => {
  it('editar solo el título no manda horas, lugares ni zona', async () => {
    const bodies = setup()
    const w = await mountOpen(activity({ location_name: 'WiZink', destination_name: 'Hotel' }))
    await titleInput(w).setValue('Concierto Madrid')
    await save(w)
    expect(bodies).toEqual([{ title: 'Concierto Madrid' }])
  })

  it('cambiar la hora de inicio la manda, con all_day y zona, sin tocar el fin', async () => {
    const bodies = setup()
    const w = await mountOpen(activity())
    await inputs(w)[0].setValue('2026-12-01T20:30')
    await save(w)
    expect(bodies).toEqual([
      { scheduled_at: '2026-12-01T19:30:00.000Z', all_day: false, timezone: 'Europe/Madrid' },
    ])
  })

  it('notas y lugar cambiados van en el PATCH, y nada más', async () => {
    const bodies = setup()
    const w = await mountOpen(activity())
    await w.get('textarea').setValue('Llevar acreditaciones')
    const location = w.findAll<HTMLInputElement>('input[placeholder="Nombre del lugar"]')[0]
    await location.setValue('Sala Apolo')
    await save(w)
    expect(bodies).toEqual([{ notes: 'Llevar acreditaciones', location_name: 'Sala Apolo' }])
  })

  it('al abrir pide el detalle y enseña la hora actual del backend', async () => {
    // El store tiene 21:00 Madrid; el backend ya lo movió a 21:20.
    const bodies = setup(activity({ scheduled_at: '2026-12-01T20:20:00Z' }))
    const w = await mountOpen(activity())
    expect(inputs(w)[0].element.value).toBe('2026-12-01T21:20')
    await titleInput(w).setValue('Concierto Madrid')
    await save(w)
    expect(bodies).toEqual([{ title: 'Concierto Madrid' }])
  })

  it('el detalle refrescado no pisa lo que el usuario ya ha escrito', async () => {
    let release: (r: Response) => void = () => {}
    const bodies: Record<string, unknown>[] = []
    stubFetch((url, init) => {
      if (url.pathname.endsWith('/activity-types/')) {
        return jsonResponse({ count: 0, next: null, previous: null, results: [] })
      }
      if (init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body))
        bodies.push(body)
        return jsonResponse({ ...activity(), ...body })
      }
      return new Promise<Response>((resolve) => {
        release = resolve
      })
    })
    const w = mount(EditActivityModal, {
      props: { show: false, activity: activity() },
      global: { plugins: [i18n] },
    })
    await w.setProps({ show: true })
    await titleInput(w).setValue('Mi título')
    release(jsonResponse(activity({ title: 'Otro', scheduled_at: '2026-12-01T20:20:00Z' })))
    await flushPromises()
    expect(titleInput(w).element.value).toBe('Mi título')
    expect(inputs(w)[0].element.value).toBe('2026-12-01T21:20')
  })
})

describe('EditActivityModal: propuestas (fase 2b)', () => {
  it('abrir no recarga las propuestas; guardar sí', async () => {
    const tours = useToursStore()
    tours.tours = [{ id: 1, uuid: 'T1', name: 'Gira', timezone: 'Europe/Madrid' } as Tour]
    tours.setActiveTourByUuid('T1')
    const fn = stubFetch((url, init) => {
      if (url.pathname === '/api/events/activity-proposals/') return jsonResponse(page([]))
      if (url.pathname.endsWith('/activity-types/')) return jsonResponse(page([]))
      if (url.pathname.endsWith('/events/activities/A1/') && init?.method === 'PATCH') {
        return jsonResponse({ ...activity(), ...JSON.parse(String(init.body)) })
      }
      return jsonResponse(activity({ title: 'Del backend' }))
    })
    const proposalsCalls = () =>
      fn.mock.calls.filter(
        ([u]) => new URL(String(u)).pathname === '/api/events/activity-proposals/'
      )
    const activities = useActivitiesStore()
    activities.activities = [{ uuid: 'A1', title: 'Concierto' } as never]
    await useActivityProposalsStore().load('T1')
    expect(proposalsCalls()).toHaveLength(1)

    const w = await mountOpen(activity())
    // El GET del detalle sincroniza la fila, sin pedir propuestas.
    expect(activities.activities[0].title).toBe('Del backend')
    expect(proposalsCalls()).toHaveLength(1)

    await titleInput(w).setValue('Nuevo título')
    await save(w)
    expect(proposalsCalls()).toHaveLength(2)
  })
})
