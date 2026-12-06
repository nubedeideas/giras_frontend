import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useToursStore } from '@/stores/tours'
import { useAuthStore, type AuthUser } from '@/stores/auth'
import type { Tour } from '@/types'
import { jsonResponse } from '@/test/http'
import TourMenuPanel from './TourMenuPanel.vue'

const push = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

function tour(uuid: string, id: number): Tour {
  return {
    id,
    uuid,
    name: `Gira ${uuid}`,
    artist_name: 'Artista',
    start_date: '2026-12-01',
    end_date: '2026-12-31',
    status: 'active',
    currency: 'EUR',
    color: '#a8d800',
    owner_email: 'a@b.c',
    timezone: 'Europe/Madrid',
    enable_notifications: true,
    notifications_paused_at: null,
  }
}

function full(uuid: string, time: string | null) {
  return {
    uuid,
    name: `Gira ${uuid}`,
    artist_name: 'Artista',
    start_date: '2026-12-01',
    end_date: '2026-12-31',
    status: 'active',
    currency: 'EUR',
    settings: {},
    notes: '',
    show_day_alert_enabled: true,
    show_day_alert_time: time,
    show_day_alert_default_time: '09:00',
    show_day_alert_available: false,
  }
}

const empty = { count: 0, next: null, previous: null, results: [] }

/** fetch por URL; el detalle de la gira A se resuelve a mano para simular que llega tarde. */
function setupFetch() {
  let resolveA: (r: Response) => void = () => {}
  const fn = vi.fn<typeof fetch>((input, init) => {
    const url = String(input)
    if (init?.method === 'PATCH') return Promise.resolve(jsonResponse(full('B', null)))
    if (url.endsWith('/tours/A/')) return new Promise<Response>((r) => (resolveA = r))
    if (url.endsWith('/tours/B/')) return Promise.resolve(jsonResponse(full('B', '09:10:00')))
    return Promise.resolve(jsonResponse(empty))
  })
  vi.stubGlobal('fetch', fn)
  return { fn, resolveA: (r: Response) => resolveA(r) }
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  useToursStore().tours = [tour('A', 1), tour('B', 2)]
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function mountPanel() {
  return mount(TourMenuPanel, {
    props: { show: true, mobile: true },
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
}

describe('TourMenuPanel: Editar lleva a Mi Gira (F4)', () => {
  it('«Editar», «Cal» y «Eliminar» solo en las giras que administras (F5b-1, C6)', () => {
    setupFetch()
    const store = useToursStore()
    store.tours[0].current_user_is_admin = true
    store.tours[1].current_user_is_admin = false
    const w = mountPanel()
    expect(w.findAll('[data-testid="tour-menu-edit"]')).toHaveLength(1)
    expect(w.findAll('[data-testid="tour-menu-calendar"]')).toHaveLength(1)
    expect(w.findAll('[data-testid="tour-menu-delete"]')).toHaveLength(1)
  })

  it('«Editar» activa la gira, navega a /tour?edit=1 y cierra el panel, sin modo edición', async () => {
    push.mockClear()
    const { fn } = setupFetch()
    const store = useToursStore()
    store.tours[1].current_user_is_admin = true
    const w = mountPanel()
    await w.get('[data-testid="tour-menu-edit"]').trigger('click')
    expect(store.activeTourId).toBe(2)
    expect(push).toHaveBeenCalledWith({ name: 'tour', query: { edit: '1' } })
    expect(w.emitted('close')).toHaveLength(1)
    expect(w.find('[data-testid="tour-form"]').exists()).toBe(false)
    expect(fn.mock.calls.some(([u]) => String(u).endsWith('/tours/B/'))).toBe(false)
  })
})

describe('TourMenuPanel: acciones de fila en táctil', () => {
  it('visibles bajo 1024 px (sin depender del hover) y con objetivos de 44 px', () => {
    setupFetch()
    const store = useToursStore()
    store.tours.forEach((t) => (t.current_user_is_admin = true))
    const w = mountPanel()
    const actions = w.findAll('[data-testid="tour-menu-row-actions"]')
    expect(actions).toHaveLength(2)
    const cls = actions[0].classes()
    expect(cls).toContain('flex')
    expect(cls).toContain('lg:hidden')
    expect(cls).toContain('lg:group-hover/row:flex')
    expect(cls).not.toContain('hidden')
    const buttons = actions[0].findAll('button')
    expect(buttons).toHaveLength(3) // Editar, Cal, Eliminar
    for (const b of buttons) expect(b.classes()).toContain('min-h-[44px]')
  })

  it('error al eliminar sin mensaje del backend: texto i18n', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (_i, init) =>
        init?.method === 'DELETE' ? jsonResponse({}, 500) : jsonResponse(empty)
      )
    )
    const store = useToursStore()
    store.tours[0].current_user_is_admin = true
    const w = mountPanel()
    await w.get('[data-testid="tour-menu-delete"]').trigger('click')
    await w.findAll('button').find((b) => b.text() === i18n.global.t('tours.deleteYes'))!.trigger('click')
    await flushPromises()
    expect(w.text()).toContain('No se ha podido eliminar la gira')
    expect(w.text()).not.toContain('Error al eliminar')
  })
})

describe('TourMenuPanel: zona horaria y avisos en pausa (F0)', () => {
  it('badge "Avisos en pausa" en la gira activa cuando está en pausa', async () => {
    setupFetch()
    const store = useToursStore()
    store.activeTourId = 1
    const w = mountPanel()
    expect(w.find('[data-testid="tour-menu-paused-badge"]').exists()).toBe(false)
    store.tours[0].enable_notifications = false
    await flushPromises()
    expect(w.find('[data-testid="tour-menu-paused-badge"]').text()).toBe('Avisos en pausa')
  })

  it('«Nueva gira» emite create y el panel no tiene formulario de alta', async () => {
    setupFetch()
    const w = mountPanel()
    await w.findAll('button').find((b) => b.text().includes(i18n.global.t('tours.newTour')))!.trigger('click')
    expect(w.emitted('create')).toHaveLength(1)
    expect(w.find('[data-testid="tour-form"]').exists()).toBe(false)
  })
})

describe('TourMenuPanel: clic fuera', () => {
  it('el clic en el fondo emite close', async () => {
    setupFetch()
    const w = mountPanel()
    await w.get('[data-testid="tour-menu-backdrop"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(1)
  })
})

describe('TourMenuPanel: gira abierta como soporte (F5-f)', () => {
  it('marca «Soporte», sin Cal ni Eliminar, y «Cerrar» la quita de la lista', async () => {
    useAuthStore().user = { email: 'staff@giras.pro', is_staff: true } as AuthUser
    setupFetch()
    const store = useToursStore()
    store.tours[0].current_user_is_admin = true
    store.tours[1].current_user_is_admin = true
    store.tours[1].viaStaff = true
    store.setActiveTour(2)
    const w = mountPanel()
    expect(w.findAll('[data-testid="tour-menu-support-badge"]')).toHaveLength(1)
    expect(w.get('[data-testid="tour-menu-support-badge"]').text()).toBe('Soporte')
    expect(w.get('[data-testid="tour-menu-support-badge"]').attributes('data-status')).toBe('off')
    expect(w.find('[data-testid="tour-menu-active-support-badge"]').exists()).toBe(true)
    // Cal y Eliminar solo en la propia; Editar en las dos.
    expect(w.findAll('[data-testid="tour-menu-calendar"]')).toHaveLength(1)
    expect(w.findAll('[data-testid="tour-menu-delete"]')).toHaveLength(1)
    expect(w.findAll('[data-testid="tour-menu-edit"]')).toHaveLength(2)

    const close = w.get('[data-testid="tour-menu-close-support"]')
    expect(close.text()).toBe('Cerrar')
    expect(close.classes()).toContain('min-h-[44px]')
    await close.trigger('click')
    expect(store.tours.map((t) => t.uuid)).toEqual(['A'])
    expect(store.activeTour).toBeNull()
    expect(w.find('[data-testid="tour-menu-close-support"]').exists()).toBe(false)
  })

  it('sin ser staff no hay marca ni «Cerrar» aunque la gira venga marcada', () => {
    useAuthStore().user = { email: 'otra@giras.pro', is_staff: false } as AuthUser
    setupFetch()
    const store = useToursStore()
    store.tours[1].viaStaff = true
    store.setActiveTour(2)
    const w = mountPanel()
    expect(w.find('[data-testid="tour-menu-support-badge"]').exists()).toBe(false)
    expect(w.find('[data-testid="tour-menu-active-support-badge"]').exists()).toBe(false)
    expect(w.find('[data-testid="tour-menu-close-support"]').exists()).toBe(false)
  })

  it('sin giras de soporte no hay marca ni «Cerrar»', () => {
    setupFetch()
    const w = mountPanel()
    expect(w.find('[data-testid="tour-menu-support-badge"]').exists()).toBe(false)
    expect(w.find('[data-testid="tour-menu-close-support"]').exists()).toBe(false)
  })
})
