import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { DateTime } from 'luxon'
import i18n from '@/i18n'
import es from '@/i18n/es'
import { jsonResponse } from '@/test/http'
import { stubFetch } from '@/test/reminders'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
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

describe('EditActivityModal: participantes del day sheet', () => {
  function attendee(uuid: string, show = false) {
    return {
      contact: { uuid, display_name: `Persona ${uuid}`, role_label: '', has_phone: true },
      in_tour: true,
      show_in_day_sheet: show,
    }
  }

  function adminTour(isAdmin = true) {
    const tours = useToursStore()
    tours.tours = [
      {
        id: 1,
        uuid: 'T1',
        name: 'Gira',
        timezone: 'Europe/Madrid',
        current_user_is_admin: isAdmin,
      } as Tour,
    ]
    tours.setActiveTourByUuid('T1')
  }

  /**
   * `putStatus`: estados del PUT en orden (200 por defecto). `patchEcho`: cómo devuelve el
   * backend lo enviado en el PATCH (por defecto, tal cual).
   */
  function setupWithAttendees(
    putStatus: number[] = [],
    base: Activity = activity(),
    patchEcho: (body: Record<string, unknown>) => Record<string, unknown> = (b) => b
  ) {
    const log: string[] = []
    const puts: unknown[] = []
    const fn = stubFetch((url, init) => {
      const method = init?.method ?? 'GET'
      if (url.pathname.endsWith('/activity-types/')) return jsonResponse(page([]))
      if (url.pathname === '/api/events/activities/A1/attendees/') {
        if (method === 'PUT') {
          log.push('PUT')
          const body = JSON.parse(String(init!.body)) as { attendees: { contact_uuid: string }[] }
          puts.push(body)
          const status = putStatus.shift() ?? 200
          if (status !== 200) {
            return jsonResponse(
              {
                success: false,
                error: { message: 'x', details: { code: ['contact_not_in_tour'] } },
              },
              status
            )
          }
          return jsonResponse({ attendees: body.attendees.map((e) => attendee(e.contact_uuid)) })
        }
        return jsonResponse({ attendees: [attendee('c1')] })
      }
      if (url.pathname === '/api/contacts/') return jsonResponse(page([]))
      if (url.pathname.endsWith('/events/activities/A1/') && method === 'PATCH') {
        log.push('PATCH')
        return jsonResponse({ ...base, ...patchEcho(JSON.parse(String(init!.body))) })
      }
      if (url.pathname.endsWith('/events/activities/A1/')) return jsonResponse({}, 404)
      return jsonResponse({}, 404)
    })
    return { fn, log, puts }
  }

  it('sin canManageCrew no hay sección ni llamadas de participantes', async () => {
    adminTour(false)
    const { fn } = setupWithAttendees()
    const w = await mountOpen(activity())
    expect(w.find('[data-testid="edit-activity-participants"]').exists()).toBe(false)
    const paths = fn.mock.calls.map(([u]) => new URL(String(u)).pathname)
    expect(paths.some((p) => p.includes('/attendees/') || p === '/api/contacts/')).toBe(false)
  })

  it('sin cambios en participantes ni campos: ni PATCH ni PUT', async () => {
    adminTour()
    const { log } = setupWithAttendees()
    const w = await mountOpen(activity())
    expect(w.find('[data-testid="edit-activity-participants"]').exists()).toBe(true)
    await save(w)
    expect(log).toEqual([])
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('PATCH y después PUT con solo la marca cambiada', async () => {
    adminTour()
    const { log, puts } = setupWithAttendees()
    const w = await mountOpen(activity())
    await titleInput(w).setValue('Concierto Madrid')
    await w.get<HTMLInputElement>('[data-testid="participant-flag"]').setValue(true)
    await save(w)
    expect(log).toEqual(['PATCH', 'PUT'])
    expect(puts).toEqual([{ attendees: [{ contact_uuid: 'c1', show_in_day_sheet: true }] }])
    expect(w.emitted('saved')).toHaveLength(1)
    expect(w.emitted('attendeesSaved')).toHaveLength(1)
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('solo quitar un participante manda el PUT sin PATCH', async () => {
    adminTour()
    const { log, puts } = setupWithAttendees()
    const w = await mountOpen(activity())
    await w.get('[data-testid="participant-remove"]').trigger('click')
    await save(w)
    expect(log).toEqual(['PUT'])
    expect(puts).toEqual([{ attendees: [] }])
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('si el PUT falla, sigue abierto con el error mapeado y no repite el PATCH', async () => {
    adminTour()
    const { log } = setupWithAttendees([400])
    const w = await mountOpen(activity())
    await titleInput(w).setValue('Concierto Madrid')
    await w.get<HTMLInputElement>('[data-testid="participant-flag"]').setValue(true)
    await save(w)
    expect(log).toEqual(['PATCH', 'PUT'])
    expect(w.emitted('close')).toBeUndefined()
    // El PATCH sí se aplicó: el detalle se actualiza aunque el modal siga abierto.
    expect(w.emitted('saved')).toHaveLength(1)
    const p = es.activityForm.participants
    expect(w.text()).toContain(`${p.saveError} ${p.notInTour}`)
    expect(w.text()).not.toContain('contact_not_in_tour')

    // Reintento: el PATCH ya está aplicado; solo va el PUT.
    await save(w)
    expect(log).toEqual(['PATCH', 'PUT', 'PUT'])
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('notas con salto final: el formulario se alinea y el reintento no repite el PATCH', async () => {
    adminTour()
    const { log } = setupWithAttendees([400], activity(), (b) =>
      typeof b.notes === 'string' ? { ...b, notes: b.notes.trim() } : b
    )
    const w = await mountOpen(activity())
    await w.get('textarea').setValue('Llevar pases\n')
    await w.get<HTMLInputElement>('[data-testid="participant-flag"]').setValue(true)
    await save(w)
    expect(log).toEqual(['PATCH', 'PUT'])
    expect(w.get<HTMLTextAreaElement>('textarea').element.value).toBe('Llevar pases')
    await save(w)
    expect(log).toEqual(['PATCH', 'PUT', 'PUT'])
  })

  it('todo el día: el reintento tras fallar el PUT no repite el PATCH', async () => {
    adminTour()
    const allDay = activity({
      all_day: true,
      scheduled_at: '2026-12-01T05:00:00Z',
      end_at: '2026-12-02T04:59:59Z',
      timezone: 'America/Bogota',
    })
    const { log } = setupWithAttendees([400], allDay)
    const w = await mountOpen(allDay)
    await w.get<HTMLInputElement>('input[type="date"]').setValue('2026-12-01')
    await w.get<HTMLInputElement>('[data-testid="participant-flag"]').setValue(true)
    await save(w)
    expect(log).toEqual(['PATCH', 'PUT'])
    await save(w)
    expect(log).toEqual(['PATCH', 'PUT', 'PUT'])
  })

  it('sin PATCH, si falla el PUT no dice que se guardó la actividad', async () => {
    adminTour()
    setupWithAttendees([500])
    const w = await mountOpen(activity())
    await w.get('[data-testid="participant-remove"]').trigger('click')
    await save(w)
    const p = es.activityForm.participants
    expect(w.text()).toContain(p.saveErrorOnly)
    expect(w.text()).not.toContain(p.saveError)
    expect(w.emitted('saved')).toBeUndefined()
    expect(w.emitted('close')).toBeUndefined()
  })

  /**
   * Monta como ActivityDetail: `saved` sustituye `activity` (`store.applyDetail`) y `close` cierra.
   * `copy`: el padre devuelve un objeto nuevo en vez del mismo.
   */
  async function mountWithParent(log: string[], copy: boolean) {
    // Los listeners usan `w`, que aún no existe al montar: se asigna después.
    let w: ReturnType<typeof mount<typeof EditActivityModal>>
    // eslint-disable-next-line prefer-const
    w = mount(EditActivityModal, {
      props: {
        show: false,
        activity: activity(),
        onSaved: (a: Activity) => {
          log.push('saved')
          void w.setProps({ activity: copy ? { ...a } : a })
        },
        onClose: () => {
          log.push('close')
          void w.setProps({ show: false })
        },
      },
      global: { plugins: [i18n] },
    })
    await w.setProps({ show: true })
    await flushPromises()
    return w
  }

  function detailGets(fn: ReturnType<typeof setupWithAttendees>['fn']) {
    return fn.mock.calls.filter(
      ([u, init]) =>
        new URL(String(u)).pathname === '/api/events/activities/A1/' &&
        (init?.method ?? 'GET') === 'GET'
    ).length
  }

  it('PATCH + PUT: saved después del PUT, sin otro GET ni repoblar a mitad del guardado', async () => {
    adminTour()
    const { fn, log } = setupWithAttendees()
    const w = await mountWithParent(log, true)
    const gets = detailGets(fn)
    expect(gets).toBe(1)
    await titleInput(w).setValue('Concierto Madrid')
    await w.get<HTMLInputElement>('[data-testid="participant-flag"]').setValue(true)
    await save(w)
    expect(log).toEqual(['PATCH', 'PUT', 'saved', 'close'])
    expect(detailGets(fn)).toBe(gets)
    expect(w.emitted('saved')![0][0]).toMatchObject({ title: 'Concierto Madrid' })
  })

  it.each([
    ['el mismo objeto', false],
    ['una copia', true],
  ])('PATCH + PUT fallido (el padre devuelve %s): saved con el PATCH, el error se queda y no hay otro GET', async (_name, copy) => {
    adminTour()
    const { fn, log } = setupWithAttendees([400], activity({ updated_at: '2026-11-30T10:00:00Z' }), (b) => ({
      ...b,
      updated_at: '2026-11-30T10:05:00Z',
    }))
    const w = await mountWithParent(log, copy)
    const gets = detailGets(fn)
    await titleInput(w).setValue('Concierto Madrid')
    await w.get<HTMLInputElement>('[data-testid="participant-flag"]').setValue(true)
    await save(w)
    expect(log).toEqual(['PATCH', 'PUT', 'saved'])
    expect(detailGets(fn)).toBe(gets)
    const p = es.activityForm.participants
    expect(w.text()).toContain(`${p.saveError} ${p.notInTour}`)
    expect(titleInput(w).element.value).toBe('Concierto Madrid')

    // Reintento: solo el PUT; `saved` otra vez y se cierra.
    await save(w)
    expect(log).toEqual(['PATCH', 'PUT', 'saved', 'PUT', 'saved', 'close'])
  })

  it('canManageCrew: is_staff sí, solo is_superuser no (IsTourAdminOrStaff)', async () => {
    adminTour(false)
    setupWithAttendees()
    const auth = useAuthStore()
    auth.user = { email: 'x@x.es', is_staff: false, is_superuser: true } as never
    let w = await mountOpen(activity())
    expect(w.find('[data-testid="edit-activity-participants"]').exists()).toBe(false)
    auth.user = { email: 'x@x.es', is_staff: true, is_superuser: false } as never
    w = await mountOpen(activity())
    expect(w.find('[data-testid="edit-activity-participants"]').exists()).toBe(true)
  })
})
