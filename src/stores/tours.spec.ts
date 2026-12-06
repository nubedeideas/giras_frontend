import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { jsonResponse, mockFetch } from '@/test/http'
import { useAuthStore } from '@/stores/auth'
import { useToursStore } from './tours'
import type { AuthUser } from '@/stores/auth'

function listItem(uuid: string, extra: Record<string, unknown> = {}) {
  return {
    uuid,
    name: uuid,
    artist_name: 'A',
    start_date: '2026-11-01',
    end_date: '2026-12-01',
    status: 'active',
    status_display: 'Activa',
    spotify_image_url: null,
    members_count: 1,
    events_count: 0,
    duration_days: 30,
    owner_email: 'owner@giras.pro',
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    ...extra,
  }
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

describe('tours store: current_user_is_admin (C1)', () => {
  it('lo toma del listado y, si no viene, usa el owner como respaldo', async () => {
    useAuthStore().user = { email: 'owner@giras.pro' } as AuthUser
    mockFetch(
      jsonResponse({
        count: 3,
        next: null,
        previous: null,
        results: [
          listItem('T1', { current_user_is_admin: true, owner_email: 'otro@giras.pro' }),
          listItem('T2', { current_user_is_admin: false }),
          listItem('T3'),
        ],
      })
    )
    const store = useToursStore()
    await store.loadTours()
    // T2 (`current_user_is_admin: false`) no llega al store: solo giras donde eres TM.
    expect(store.tours.map((t) => [t.uuid, t.current_user_is_admin])).toEqual([
      ['T1', true],
      ['T3', true],
    ])
  })

  it('conserva el valor anterior tras un PATCH que no lo trae', async () => {
    useAuthStore().user = { email: 'yo@giras.pro' } as AuthUser
    mockFetch(
      jsonResponse({
        count: 1,
        next: null,
        previous: null,
        results: [listItem('T1', { current_user_is_admin: true })],
      }),
      jsonResponse(listItem('T1', { name: 'Nuevo' }))
    )
    const store = useToursStore()
    await store.loadTours()
    await store.updateTour('T1', { name: 'Nuevo' })
    expect(store.tours[0].name).toBe('Nuevo')
    expect(store.tours[0].current_user_is_admin).toBe(true)
  })
})

describe('tours store: pausar avisos (F0 A1)', () => {
  function page(results: unknown[]) {
    return jsonResponse({ count: results.length, next: null, previous: null, results })
  }

  it('mapTour toma timezone y el estado de la pausa del listado, con respaldos', async () => {
    mockFetch(
      page([
        listItem('T1', {
          timezone: 'America/Bogota',
          enable_notifications: false,
          notifications_paused_at: '2026-11-22T10:00:00Z',
        }),
        listItem('T2'),
      ])
    )
    const store = useToursStore()
    await store.loadTours()
    expect(store.tours[0]).toMatchObject({
      timezone: 'America/Bogota',
      enable_notifications: false,
      notifications_paused_at: '2026-11-22T10:00:00Z',
    })
    expect(store.tours[1]).toMatchObject({
      timezone: 'Europe/Madrid',
      enable_notifications: true,
      notifications_paused_at: null,
    })
  })

  it('pauseNotifications y resumeNotifications actualizan la gira en tours y activeTour', async () => {
    const fn = mockFetch(
      page([listItem('T1', { enable_notifications: true, notifications_paused_at: null })]),
      jsonResponse({
        enable_notifications: false,
        notifications_paused_at: '2026-11-22T10:00:00Z',
        changed: true,
        held: 4,
      }),
      jsonResponse({
        enable_notifications: true,
        notifications_paused_at: null,
        changed: true,
        cancelled: 1,
        released: 3,
      })
    )
    const store = useToursStore()
    await store.loadTours()
    store.setActiveTourByUuid('T1')

    const paused = await store.pauseNotifications('T1')
    expect(paused.held).toBe(4)
    expect(String(fn.mock.calls[1][0])).toContain('/tours/T1/pause-notifications/')
    expect(fn.mock.calls[1][1]?.method).toBe('POST')
    expect(store.activeTour?.enable_notifications).toBe(false)
    expect(store.tours[0].notifications_paused_at).toBe('2026-11-22T10:00:00Z')

    const resumed = await store.resumeNotifications('T1')
    expect(resumed.cancelled).toBe(1)
    expect(String(fn.mock.calls[2][0])).toContain('/tours/T1/resume-notifications/')
    expect(store.activeTour?.enable_notifications).toBe(true)
    expect(store.activeTour?.notifications_paused_at).toBeNull()
  })

  it('mapTour conserva enable_notifications tras un PATCH que no lo trae', async () => {
    mockFetch(
      page([
        listItem('T1', {
          timezone: 'Europe/Lisbon',
          enable_notifications: false,
          notifications_paused_at: '2026-11-22T10:00:00Z',
        }),
      ]),
      jsonResponse(listItem('T1', { name: 'Nuevo' }))
    )
    const store = useToursStore()
    await store.loadTours()
    await store.updateTour('T1', { name: 'Nuevo' })
    expect(store.tours[0]).toMatchObject({
      name: 'Nuevo',
      timezone: 'Europe/Lisbon',
      enable_notifications: false,
      notifications_paused_at: '2026-11-22T10:00:00Z',
    })
  })
})

describe('tours store: settings y ciudades (spec artista y editar gira)', () => {
  function page(results: unknown[]) {
    return jsonResponse({ count: results.length, next: null, previous: null, results })
  }

  it('updateTour fusiona los settings existentes con el color', async () => {
    const fn = mockFetch(
      page([listItem('T1', { settings: { color: '#a8d800', start_city: 'Madrid', extra: 1 } })]),
      jsonResponse(listItem('T1', { settings: { color: '#1a8fff', start_city: 'Madrid', extra: 1 } }))
    )
    const store = useToursStore()
    await store.loadTours()
    const updated = await store.updateTour('T1', { name: 'X' }, '#1a8fff')
    const body = JSON.parse(String(fn.mock.calls[1][1]!.body))
    expect(body.settings).toEqual({ color: '#1a8fff', start_city: 'Madrid', extra: 1 })
    expect(updated.color).toBe('#1a8fff')
    expect(store.tours[0].color).toBe('#1a8fff')
  })

  it('sin color ni settings en el payload no manda settings', async () => {
    const fn = mockFetch(page([listItem('T1', { settings: { color: '#a8d800' } })]), jsonResponse(listItem('T1')))
    const store = useToursStore()
    await store.loadTours()
    await store.updateTour('T1', { status: 'draft' })
    expect('settings' in JSON.parse(String(fn.mock.calls[1][1]!.body))).toBe(false)
  })

  it('mapTour conserva start_city si el listado no lo trae', async () => {
    mockFetch(
      jsonResponse(listItem('T1', { start_city: 'Madrid', end_city: 'Bilbao' })),
      page([listItem('T1')])
    )
    const store = useToursStore()
    store.tours = []
    const created = await store.createTour({
      name: 'T1',
      artist_name: 'A',
      start_date: '2026-11-01',
      end_date: '2026-12-01',
    })
    expect(created.start_city).toBe('Madrid')
    await store.loadTours()
    expect(store.tours[0].start_city).toBe('Madrid')
    expect(store.tours[0].end_city).toBe('Bilbao')
  })

  it('mapTour: base_city se conserva si el listado no la trae y `null` la borra', async () => {
    mockFetch(
      jsonResponse(listItem('T1', { base_city: 'Bilbao' })),
      page([listItem('T1')]),
      jsonResponse(listItem('T1', { base_city: null }))
    )
    const store = useToursStore()
    store.tours = []
    const created = await store.createTour({
      name: 'T1',
      artist_name: 'A',
      start_date: '2026-11-01',
      end_date: '2026-12-01',
      base_city: 'Bilbao',
    })
    expect(created.base_city).toBe('Bilbao')
    await store.loadTours()
    expect(store.tours[0].base_city).toBe('Bilbao')
    await store.updateTour('T1', { base_city: null })
    expect(store.tours[0].base_city).toBeNull()
  })

  it('createTour: la gira creada es del usuario aunque la respuesta no traiga owner_email (F7)', async () => {
    const created = { ...listItem('T1') } as Record<string, unknown>
    delete created.owner_email
    delete created.current_user_is_admin
    mockFetch(jsonResponse(created))
    const { useAuthStore } = await import('@/stores/auth')
    useAuthStore().user = { email: 'creador@x.es' } as never
    const store = useToursStore()
    store.tours = []
    const tour = await store.createTour({
      name: 'T1',
      artist_name: 'A',
      start_date: '2026-11-01',
      end_date: '2026-12-01',
    })
    expect(tour.current_user_is_admin).toBe(true)
    expect(tour.owner_email).toBe('creador@x.es')
    expect(store.tours[0].current_user_is_admin).toBe(true)
  })

  it('applyTourResponse sustituye la gira del store', async () => {
    mockFetch(page([listItem('T1')]))
    const store = useToursStore()
    await store.loadTours()
    store.applyTourResponse(listItem('T1', { name: 'Con cartel' }) as never)
    expect(store.tours[0].name).toBe('Con cartel')
  })
})

describe('tours store: respuesta del PATCH sin campos calculados', () => {
  it('conserva owner_email, members_count y default_notification_group_name', async () => {
    mockFetch(
      jsonResponse({
        count: 1,
        next: null,
        previous: null,
        results: [listItem('T1', { members_count: 4, owner_email: 'owner@giras.pro' })],
      })
    )
    const store = useToursStore()
    await store.loadTours()
    store.tours[0].default_notification_group_name = 'Equipo de la gira'
    // Forma de TourUpdateSerializer: sin owner_email, members_count ni el nombre del grupo.
    const patch: Record<string, unknown> = listItem('T1', {
      poster_image: 'http://api.test/media/p.png',
    })
    delete patch.owner_email
    delete patch.members_count
    store.applyTourResponse(patch as never)
    expect(store.tours[0]).toMatchObject({
      owner_email: 'owner@giras.pro',
      members_count: 4,
      default_notification_group_name: 'Equipo de la gira',
    })
  })
})

describe('tours store: refreshTour (F5b-1, D-F5b-5)', () => {
  it('relee el detalle y sustituye la gira con el default_calendar nuevo', async () => {
    const fn = mockFetch(
      jsonResponse({ count: 1, next: null, previous: null, results: [listItem('T1')] }),
      jsonResponse(listItem('T1', { default_calendar: 7 }))
    )
    const store = useToursStore()
    await store.loadTours()
    expect(store.tours[0].default_calendar_id).toBeNull()
    const id = store.tours[0].id
    const updated = await store.refreshTour('T1')
    expect(String(fn.mock.calls[1][0])).toContain('/tours/T1/')
    expect(updated.default_calendar_id).toBe(7)
    expect(store.tours[0].default_calendar_id).toBe(7)
    expect(store.tours[0].id).toBe(id)
  })
})

describe('tours store: solo giras donde eres TM (acceso solo TM)', () => {
  it('el filtro descarta current_user_is_admin: false y conserva las que no lo traen', async () => {
    useAuthStore().user = { email: 'otro@giras.pro' } as AuthUser
    mockFetch(
      jsonResponse({
        count: 3,
        next: null,
        previous: null,
        results: [
          listItem('T1', { current_user_is_admin: true }),
          listItem('T2', { current_user_is_admin: false }),
          listItem('T3'),
        ],
      })
    )
    const store = useToursStore()
    await store.loadTours()
    expect(store.tours.map((t) => t.uuid)).toEqual(['T1', 'T3'])
  })

  it('refreshTour con 403 tm_only quita la gira, la deselecciona y deja el aviso', async () => {
    mockFetch(
      jsonResponse({
        count: 2,
        next: null,
        previous: null,
        results: [listItem('T1', { current_user_is_admin: true }), listItem('T2')],
      }),
      jsonResponse(
        {
          success: false,
          error: {
            message: 'Error en la solicitud',
            status_code: 403,
            details: {
              permission: ['Solo el tour manager de la gira puede acceder a esto.'],
              code: ['tm_only'],
            },
          },
        },
        403
      )
    )
    const store = useToursStore()
    await store.loadTours()
    store.setActiveTourByUuid('T1')
    await expect(store.refreshTour('T1')).rejects.toThrow()
    expect(store.tours.map((t) => t.uuid)).toEqual(['T2'])
    expect(store.activeTour).toBeNull()
    expect(store.accessNotice).toBe('errors.tm_only')
    // Elegir otra gira quita el aviso.
    store.setActiveTourByUuid('T2')
    expect(store.accessNotice).toBeNull()
  })

  it('refreshTour con otro error no toca el store', async () => {
    mockFetch(
      jsonResponse({ count: 1, next: null, previous: null, results: [listItem('T1')] }),
      jsonResponse({ detail: 'boom' }, 500)
    )
    const store = useToursStore()
    await store.loadTours()
    await expect(store.refreshTour('T1')).rejects.toThrow()
    expect(store.tours.map((t) => t.uuid)).toEqual(['T1'])
    expect(store.accessNotice).toBeNull()
  })
})

describe('tours store: openTourAsStaff (F5-f del panel admin)', () => {
  const page = (...results: unknown[]) => ({ count: results.length, next: null, previous: null, results })

  function detail(uuid: string) {
    return {
      ...listItem(uuid, { current_user_is_admin: true, owner_email: 'cliente@x.es' }),
      settings: {},
      owner: {
        uuid: 'U9',
        email: 'cliente@x.es',
        first_name: 'Ana',
        last_name: 'López',
        full_name: 'Ana López',
        avatar: null,
      },
    }
  }

  it('carga el detalle, la activa marcada como soporte y no la duplica', async () => {
    useAuthStore().user = { email: 'staff@giras.pro', is_staff: true } as AuthUser
    const fn = mockFetch(jsonResponse(page(listItem('OWN'))), jsonResponse(detail('X')))
    const store = useToursStore()
    await store.loadTours()

    const opened = await store.openTourAsStaff('X')
    expect(String(fn.mock.calls[1][0])).toMatch(/\/tours\/X\/$/)
    expect(opened.viaStaff).toBe(true)
    expect(opened.owner_name).toBe('Ana López')
    expect(store.activeTour?.uuid).toBe('X')
    expect(store.tours.map((t) => t.uuid)).toEqual(['OWN', 'X'])

    // Otra vez: solo la activa, sin pedirla ni duplicarla.
    store.setActiveTour(store.tours[0].id)
    await store.openTourAsStaff('X')
    expect(fn).toHaveBeenCalledTimes(2)
    expect(store.activeTour?.uuid).toBe('X')
    expect(store.tours.filter((t) => t.uuid === 'X')).toHaveLength(1)
  })

  it('una gira propia ya en la lista solo se activa, sin marca de soporte', async () => {
    useAuthStore().user = { email: 'staff@giras.pro', is_staff: true } as AuthUser
    const fn = mockFetch(jsonResponse(page(listItem('OWN'))))
    const store = useToursStore()
    await store.loadTours()
    await store.openTourAsStaff('OWN')
    expect(fn).toHaveBeenCalledTimes(1)
    expect(store.activeTour?.uuid).toBe('OWN')
    expect(store.activeTour?.viaStaff).toBeFalsy()
  })

  it('con 404 no cambia la gira activa ni la lista', async () => {
    useAuthStore().user = { email: 'staff@giras.pro', is_staff: true } as AuthUser
    mockFetch(
      jsonResponse(page(listItem('OWN'))),
      jsonResponse({ detail: 'No encontrado.' }, 404)
    )
    const store = useToursStore()
    await store.loadTours()
    store.setActiveTour(store.tours[0].id)
    await expect(store.openTourAsStaff('X')).rejects.toMatchObject({ status: 404 })
    expect(store.activeTour?.uuid).toBe('OWN')
    expect(store.tours.map((t) => t.uuid)).toEqual(['OWN'])
    expect(store.accessNotice).toBeNull()
  })

  it('sobrevive a loadTours() (el listado no la trae) y «Cerrar» la quita', async () => {
    useAuthStore().user = { email: 'staff@giras.pro', is_staff: true } as AuthUser
    mockFetch(
      jsonResponse(page(listItem('OWN'))),
      jsonResponse(detail('X')),
      jsonResponse(page(listItem('OWN')))
    )
    const store = useToursStore()
    await store.loadTours()
    await store.openTourAsStaff('X')
    await store.loadTours()
    expect(store.tours.map((t) => [t.uuid, !!t.viaStaff])).toEqual([
      ['OWN', false],
      ['X', true],
    ])
    expect(store.activeTour?.uuid).toBe('X')

    store.closeStaffTour('X')
    expect(store.tours.map((t) => t.uuid)).toEqual(['OWN'])
    expect(store.activeTour).toBeNull()
    // «Cerrar» no quita giras propias.
    store.closeStaffTour('OWN')
    expect(store.tours.map((t) => t.uuid)).toEqual(['OWN'])
  })

  it('al recargar (store nuevo) la gira de soporte no está', async () => {
    useAuthStore().user = { email: 'staff@giras.pro', is_staff: true } as AuthUser
    mockFetch(jsonResponse(page(listItem('OWN'))), jsonResponse(detail('X')))
    await useToursStore().loadTours()
    await useToursStore().openTourAsStaff('X')

    setActivePinia(createPinia())
    mockFetch(jsonResponse(page(listItem('OWN'))))
    const fresh = useToursStore()
    await fresh.loadTours()
    expect(fresh.tours.map((t) => t.uuid)).toEqual(['OWN'])
    expect(fresh.activeTour).toBeNull()
  })

  it('logout sin recargar: la siguiente sesión no hereda la gira de soporte ni la activa', async () => {
    const auth = useAuthStore()
    auth.user = { email: 'staff@giras.pro', is_staff: true } as AuthUser
    auth.accessToken = 'access'
    mockFetch(
      jsonResponse(page(listItem('OWN'))),
      jsonResponse(detail('X')),
      new Response(null, { status: 204 })
    )
    const store = useToursStore()
    await store.loadTours()
    await store.openTourAsStaff('X')
    await auth.logout()
    expect(store.tours).toEqual([])
    expect(store.activeTourId).toBeNull()
    expect(store.activeTour).toBeNull()

    // Entra otra persona en la misma pestaña.
    auth.user = { email: 'otra@giras.pro', is_staff: false } as AuthUser
    mockFetch(jsonResponse(page(listItem('SUYA', { owner_email: 'otra@giras.pro' }))))
    await store.loadTours()
    expect(store.tours.map((t) => t.uuid)).toEqual(['SUYA'])
    expect(store.activeTour).toBeNull()
  })

  it('loadTours descarta las giras de soporte si el usuario actual no es staff', async () => {
    const auth = useAuthStore()
    auth.user = { email: 'staff@giras.pro', is_superuser: true } as AuthUser
    mockFetch(jsonResponse(page(listItem('OWN'))), jsonResponse(detail('X')))
    const store = useToursStore()
    await store.loadTours()
    await store.openTourAsStaff('X')
    expect(store.isSupportTour(store.activeTour)).toBe(true)

    auth.user = { email: 'otra@giras.pro', is_staff: false, is_superuser: false } as AuthUser
    expect(store.isSupportTour(store.activeTour)).toBe(false)
    mockFetch(jsonResponse(page(listItem('OWN'))))
    await store.loadTours()
    expect(store.tours.map((t) => t.uuid)).toEqual(['OWN'])
    expect(store.activeTour).toBeNull()
  })

  it('una respuesta en vuelo de la sesión anterior no escribe tras el reset', async () => {
    useAuthStore().user = { email: 'staff@giras.pro', is_staff: true } as AuthUser
    let resolveList!: (r: Response) => void
    let resolveDetail!: (r: Response) => void
    const fn = mockFetch()
    fn.mockImplementationOnce(() => new Promise((r) => (resolveList = r)))
    fn.mockImplementationOnce(() => new Promise((r) => (resolveDetail = r)))
    const store = useToursStore()
    const listing = store.loadTours()
    const opening = store.openTourAsStaff('X')
    await Promise.resolve()
    store.reset()
    resolveList(jsonResponse(page(listItem('OWN'))))
    resolveDetail(jsonResponse(detail('X')))
    await listing
    await expect(opening).rejects.toThrow()
    expect(store.tours).toEqual([])
    expect(store.activeTourId).toBeNull()
    expect(store.loading).toBe(false)
  })
})
