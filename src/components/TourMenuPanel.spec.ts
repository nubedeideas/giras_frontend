import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useToursStore } from '@/stores/tours'
import type { Tour } from '@/types'
import { jsonResponse } from '@/test/http'
import { defaultTourZone } from '@/utils/timezones'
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
  it('«Editar» y «Eliminar» solo en las giras que administras', () => {
    setupFetch()
    const store = useToursStore()
    store.tours[0].current_user_is_admin = true
    store.tours[1].current_user_is_admin = false
    const w = mountPanel()
    expect(w.findAll('[data-testid="tour-menu-edit"]')).toHaveLength(1)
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

  it('crear: propone la zona por defecto y la manda en el POST', async () => {
    const posted: Record<string, unknown>[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (_input, init) => {
        if (init?.method === 'POST') {
          const body = JSON.parse(String(init.body))
          posted.push(body)
          return jsonResponse({ ...full('C', null), ...body, uuid: 'C' }, 201)
        }
        return jsonResponse(empty)
      })
    )
    const w = mountPanel()
    await w.findAll('button').find((b) => b.text().includes(i18n.global.t('tours.newTour')))!.trigger('click')
    const select = w.find<HTMLSelectElement>('[data-testid="tour-form-timezone"]')
    expect(select.element.value).toBe(defaultTourZone())
    await select.setValue('Europe/Lisbon')
    await w.find(`input[placeholder="${i18n.global.t('modal.tourNamePh')}"]`).setValue('Gira C')
    await w.find(`input[placeholder="${i18n.global.t('modal.artistPh')}"]`).setValue('Abc')
    await w.findAll('button').find((b) => b.text() === i18n.global.t('tours.create'))!.trigger('click')
    await flushPromises()
    expect(posted).toHaveLength(1)
    expect(posted[0].timezone).toBe('Europe/Lisbon')
  })
})

describe('TourMenuPanel: clic fuera', () => {
  it('en modo lista, el clic en el fondo emite close', async () => {
    setupFetch()
    const w = mountPanel()
    await w.get('[data-testid="tour-menu-backdrop"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('en modo alta, el clic en el fondo no cierra y "Cancelar" vuelve a la lista', async () => {
    setupFetch()
    const w = mountPanel()
    await w.findAll('button').find((b) => b.text().includes(i18n.global.t('tours.newTour')))!.trigger('click')
    expect(w.find('[data-testid="tour-form-timezone"]').exists()).toBe(true)
    await w.get('[data-testid="tour-menu-backdrop"]').trigger('click')
    expect(w.emitted('close')).toBeUndefined()
    expect(w.find('[data-testid="tour-form-timezone"]').exists()).toBe(true)

    await w.findAll('button').find((b) => b.text() === i18n.global.t('common.cancel'))!.trigger('click')
    expect(w.find('[data-testid="tour-form-timezone"]').exists()).toBe(false)
    expect(w.find('[data-testid="tour-form"]').exists()).toBe(false)
    expect(w.emitted('close')).toBeUndefined()
  })
})
