import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch, wrappedError } from '@/test/reminders'
import {
  checkinProposal,
  createdActivity,
  FUTURE,
  FUTURE_END,
  page,
  proposal,
} from '@/test/activityProposals'
import { useToursStore } from '@/stores/tours'
import { useActivitiesStore } from '@/stores/activities'
import { useActivityProposalsStore } from './activityProposals'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function activeTour(uuid = 'T1') {
  const tours = useToursStore()
  tours.tours = [{ id: 1, uuid, name: 'Gira', timezone: 'Europe/Madrid' } as never]
  tours.activeTourId = 1
}

const listCalls = (fn: ReturnType<typeof stubFetch>) =>
  fn.mock.calls.filter(([u]) => {
    const url = new URL(String(u))
    return url.pathname === '/api/events/activity-proposals/'
  })

describe('useActivityProposalsStore', () => {
  it('carga, ordena por scheduled_at y se queda solo con las sugeridas', async () => {
    const later = proposal({ uuid: 'P3', scheduled_at: '2031-01-01T10:00:00Z' })
    stubFetch(() =>
      jsonResponse(page([later, proposal(), proposal({ uuid: 'PX', status: 'stale' })]))
    )
    const store = useActivityProposalsStore()
    await store.load('T1')
    expect(store.items.map((p) => p.uuid)).toEqual(['P1', 'P3'])
    expect(store.loaded).toBe(true)
    expect(store.error).toBeNull()
  })

  it('guard de petición: al cambiar de gira no pinta la respuesta de la anterior', async () => {
    let releaseOld: (r: Response) => void = () => {}
    stubFetch((url) => {
      if (url.searchParams.get('tour') === 'T1') {
        return new Promise<Response>((r) => (releaseOld = r))
      }
      return jsonResponse(page([proposal({ uuid: 'P-T2' })]))
    })
    const store = useActivityProposalsStore()
    const first = store.load('T1')
    await store.load('T2')
    releaseOld(jsonResponse(page([proposal({ uuid: 'P-T1' })])))
    await first
    expect(store.tourUuid).toBe('T2')
    expect(store.items.map((p) => p.uuid)).toEqual(['P-T2'])
    expect(store.loading).toBe(false)
  })

  it('403 o 404: sin propuestas y sin error visible', async () => {
    stubFetch(() => jsonResponse({ detail: 'No' }, 403))
    const store = useActivityProposalsStore()
    await store.load('T1')
    expect(store.items).toEqual([])
    expect(store.error).toBeNull()
    expect(store.loaded).toBe(true)

    stubFetch(() => jsonResponse({ detail: 'No' }, 404))
    await store.load('T1', { force: true })
    expect(store.error).toBeNull()
  })

  it('un 500 deja el error para el bloque', async () => {
    stubFetch(() => jsonResponse({}, 500))
    const store = useActivityProposalsStore()
    await store.load('T1')
    expect(store.error).toBeTruthy()
    expect(store.loaded).toBe(false)
  })

  it('accept quita la propuesta, añade la actividad y recarga las propuestas', async () => {
    activeTour()
    let list = [proposal(), checkinProposal()]
    const fn = stubFetch((url, init) => {
      if (url.pathname.endsWith('/P1/accept/') && init?.method === 'POST') {
        list = [checkinProposal()]
        return jsonResponse(
          { proposal: proposal({ status: 'accepted' }), activity: createdActivity() },
          201
        )
      }
      return jsonResponse(page(list))
    })
    const activities = useActivitiesStore()
    activities.loadedTourUuid = 'T1'
    const store = useActivityProposalsStore()
    await store.load('T1')

    const res = await store.accept(proposal())
    expect(res.activity.uuid).toBe('NEW1')
    expect(store.items.map((p) => p.uuid)).toEqual(['P2'])
    expect(store.lastCreated).toBe('Traslado BCN → Hotel Arts')
    const added = activities.activities.find((a) => a.uuid === 'NEW1')
    expect(added).toMatchObject({ activity_type_code: 'transport', scheduled_at: FUTURE })
    // `addActivity` recarga las propuestas de la gira cargada.
    await vi.waitFor(() => expect(listCalls(fn)).toHaveLength(2))
    expect(store.busy.size).toBe(0)
  })

  it('accept manda las horas de la propuesta como expected_* junto a las ediciones', async () => {
    const bodies: unknown[] = []
    stubFetch((url, init) => {
      if (url.pathname.endsWith('/accept/')) {
        bodies.push(JSON.parse(String(init?.body)))
        return jsonResponse({ proposal: proposal(), activity: createdActivity() }, 201)
      }
      return jsonResponse(page([proposal(), checkinProposal()]))
    })
    const store = useActivityProposalsStore()
    await store.load('T1')
    await store.accept(store.items[0], { scheduled_at: '2030-12-03T14:00:00.000Z' })
    await store.accept(checkinProposal(), { hotel_name: 'Hotel Arts' })
    expect(bodies).toEqual([
      {
        scheduled_at: '2030-12-03T14:00:00.000Z',
        expected_scheduled_at: FUTURE,
        expected_end_at: FUTURE_END,
      },
      { hotel_name: 'Hotel Arts', expected_scheduled_at: FUTURE, expected_end_at: null },
    ])
  })

  it('accept no toca las actividades si el store tiene otra gira', async () => {
    activeTour()
    stubFetch((url) =>
      url.pathname.endsWith('/accept/')
        ? jsonResponse({ proposal: proposal(), activity: createdActivity() }, 201)
        : jsonResponse(page([proposal()]))
    )
    const activities = useActivitiesStore()
    activities.loadedTourUuid = 'T9'
    const store = useActivityProposalsStore()
    await store.load('T1')
    await store.accept(proposal())
    expect(activities.activities).toEqual([])
  })

  it('un 409 al aceptar pone el aviso de propuesta cambiada y recarga', async () => {
    let calls = 0
    const fn = stubFetch((url) => {
      if (url.pathname.endsWith('/accept/')) return wrappedError(409, 'proposal_stale', 'detail')
      calls++
      return jsonResponse(page(calls === 1 ? [proposal()] : []))
    })
    const store = useActivityProposalsStore()
    await store.load('T1')
    await expect(store.accept(proposal())).rejects.toThrow()
    expect(store.actionError).toBe('Esta propuesta había cambiado o ya estaba revisada. Hemos actualizado la lista: revísala de nuevo.')
    await vi.waitFor(() => expect(store.items).toEqual([]))
    expect(listCalls(fn)).toHaveLength(2)
  })

  it('un 409 al descartar también recarga; un 500 da el error genérico', async () => {
    let mode: 'conflict' | 'error' = 'conflict'
    const fn = stubFetch((url) => {
      if (url.pathname.endsWith('/reject/')) {
        return mode === 'conflict'
          ? wrappedError(409, 'not_suggested', 'detail')
          : jsonResponse({}, 500)
      }
      return jsonResponse(page([proposal()]))
    })
    const store = useActivityProposalsStore()
    await store.load('T1')
    expect(await store.reject('P1')).toBe(false)
    expect(store.actionError).toContain('había cambiado')
    await vi.waitFor(() => expect(listCalls(fn)).toHaveLength(2))

    mode = 'error'
    expect(await store.reject('P1')).toBe(false)
    expect(store.actionError).toBe('No hemos podido guardar el cambio. Inténtalo de nuevo.')
    expect(store.items).toHaveLength(1)
  })

  it('un 400 conocido se traduce; con inlineErrors se deja al modal', async () => {
    stubFetch((url) =>
      url.pathname.endsWith('/accept/')
        ? wrappedError(400, 'scheduled_in_past', 'scheduled_at')
        : jsonResponse(page([proposal()]))
    )
    const store = useActivityProposalsStore()
    await store.load('T1')
    await expect(store.accept(proposal())).rejects.toThrow()
    expect(store.actionError).toBe('Esa hora ya ha pasado: elige otra.')
    await expect(store.accept(proposal(), { title: 'x' }, { inlineErrors: true })).rejects.toThrow()
    expect(store.actionError).toBe('')
  })

  it('reject correcto quita la propuesta', async () => {
    stubFetch((url) =>
      url.pathname.endsWith('/reject/')
        ? jsonResponse(proposal({ status: 'rejected' }))
        : jsonResponse(page([proposal(), checkinProposal()]))
    )
    const store = useActivityProposalsStore()
    await store.load('T1')
    expect(await store.reject('P1')).toBe(true)
    expect(store.items.map((p) => p.uuid)).toEqual(['P2'])
  })

  it('addActivity/replaceActivity/removeActivity recargan las propuestas de la gira cargada', async () => {
    activeTour()
    const fn = stubFetch(() => jsonResponse(page([proposal()])))
    const store = useActivityProposalsStore()
    const activities = useActivitiesStore()

    // Sin propuestas cargadas, nada.
    activities.addActivity({ uuid: 'X0' } as never)
    expect(listCalls(fn)).toHaveLength(0)

    await store.load('T1')
    activities.addActivity({ uuid: 'X1', scheduled_at: FUTURE } as never)
    await vi.waitFor(() => expect(listCalls(fn)).toHaveLength(2))
    activities.replaceActivity({ uuid: 'X1', scheduled_at: FUTURE } as never)
    await vi.waitFor(() => expect(listCalls(fn)).toHaveLength(3))
    activities.removeActivity('X1')
    await vi.waitFor(() => expect(listCalls(fn)).toHaveLength(4))
  })

  it('syncActivity actualiza la fila sin recargar las propuestas', async () => {
    activeTour()
    const fn = stubFetch(() => jsonResponse(page([proposal()])))
    const store = useActivityProposalsStore()
    const activities = useActivitiesStore()
    await store.load('T1')
    activities.activities = [{ uuid: 'X1', title: 'Viejo', scheduled_at: FUTURE } as never]
    activities.syncActivity({ uuid: 'X1', title: 'Nuevo', scheduled_at: FUTURE } as never)
    await Promise.resolve()
    await Promise.resolve()
    expect(activities.activities[0].title).toBe('Nuevo')
    expect(listCalls(fn)).toHaveLength(1)
  })

  it('no recarga si las propuestas cargadas son de otra gira', async () => {
    activeTour('T1')
    const fn = stubFetch(() => jsonResponse(page([proposal()])))
    const store = useActivityProposalsStore()
    await store.load('T2')
    useActivitiesStore().addActivity({ uuid: 'X1' } as never)
    await Promise.resolve()
    expect(listCalls(fn)).toHaveLength(1)
  })
})
