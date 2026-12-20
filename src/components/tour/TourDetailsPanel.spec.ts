import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useToursStore } from '@/stores/tours'
import type { TourFull } from '@/composables/useTours'
import type { Tour } from '@/types'
import { jsonResponse } from '@/test/http'
import { readySnapshot } from '@/test/artistSnapshot'
import TourArtistCard from './TourArtistCard.vue'
import TourDetailsPanel from './TourDetailsPanel.vue'

function detail(extra: Record<string, unknown> = {}): TourFull {
  return {
    uuid: 'T1',
    name: 'Gira Norte',
    artist_name: 'Shakira',
    genre: 'Pop',
    description: 'Descripción de la gira',
    start_date: '2026-12-01',
    end_date: '2026-12-20',
    duration_days: 20,
    status: 'active',
    timezone: 'Europe/Madrid',
    start_city: 'Madrid',
    end_city: 'Bilbao',
    settings: { color: '#1a8fff' },
    members_count: 3,
    team_size: 12,
    owner: { uuid: 'U1', email: 'o@x.es', first_name: 'Olga', last_name: 'P', full_name: 'Olga P', avatar: null },
    owner_email: 'o@x.es',
    budget: '15000.00',
    currency: 'EUR',
    default_notification_group: 'G1',
    default_notification_group_name: 'Equipo de la gira',
    show_day_alert_enabled: true,
    show_day_alert_time: '10:00:00',
    show_day_alert_default_time: '09:00',
    date_order: 'dmy',
    poster_image: 'http://api.test/media/p.png',
    contacts_text: 'Juan (TM): +34 611',
    default_calendar: null,
    google_sheet_url: null,
    notes: 'Notas internas',
    spotify_image_url: null,
    spotify_followers: 47301720,
    enable_notifications: true,
    notifications_paused_at: null,
    ...extra,
  } as unknown as TourFull
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  useToursStore().tours = [
    {
      id: 1,
      uuid: 'T1',
      name: 'Gira Norte',
      artist_name: 'Shakira',
      start_date: '2026-12-01',
      end_date: '2026-12-20',
      status: 'active',
      currency: 'EUR',
      color: '#1a8fff',
      owner_email: 'o@x.es',
      timezone: 'Europe/Madrid',
      enable_notifications: true,
      notifications_paused_at: null,
      current_user_is_admin: true,
    } as Tour,
  ]
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async () => jsonResponse({ count: 0, next: null, previous: null, results: [] }))
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function mountPanel(props: Partial<{ tour: TourFull | null; loading: boolean; isAdmin: boolean; editing: boolean }> = {}) {
  return mount(TourDetailsPanel, {
    props: { tour: detail(), loading: false, isAdmin: true, editing: false, ...props },
    global: { plugins: [i18n], stubs: { AssignCalendarModal: true, IcalSubscribeModal: true } },
  })
}

describe('TourDetailsPanel', () => {
  it('lectura con todos los campos, fechas en font-time y estado con StatusBadge', () => {
    const w = mountPanel()
    const text = w.text()
    for (const s of [
      'Shakira',
      'Pop',
      'Gira Norte',
      'Madrid',
      'Bilbao',
      'Europe/Madrid',
      '20 días',
      '3 miembros',
      'Olga P',
      'Equipo de la gira',
      'Activada a las 10:00',
      'Juan (TM): +34 611',
      'Notas internas',
      'Sin vincular',
      'Descripción de la gira',
    ]) {
      expect(text).toContain(s)
    }
    expect(w.get('[data-testid="tour-details-followers"]').text()).toContain(
      '47,3 M seguidores en Spotify'
    )
    expect(w.get('[data-testid="tour-details-start"]').classes()).toContain('font-time')
    expect(w.get('[data-testid="tour-details-tour"] [data-status]').attributes('data-status')).toBe(
      'sent'
    )
    expect(w.get('[data-testid="tour-details-poster"]').attributes('src')).toBe(
      'http://api.test/media/p.png'
    )
    expect(w.get('[data-testid="tour-details-budget"]').text()).toContain('15.000,00')
    expect(w.find('[data-testid="tour-details-date-order"]').exists()).toBe(true)
  })

  it('ciudad base: con valor y, vacía, «—» en text-ink-2', () => {
    let w = mountPanel({ tour: detail({ base_city: 'BIO' }) })
    let row = w.get('[data-testid="tour-details-base-city"]')
    expect(row.get('dt').text()).toBe('Ciudad base')
    expect(row.get('dd').text()).toBe('BIO')
    expect(row.get('dd').classes()).toContain('text-ink')
    w.unmount()

    w = mountPanel({ tour: detail({ base_city: null }) })
    row = w.get('[data-testid="tour-details-base-city"]')
    expect(row.get('dd').text()).toBe('—')
    expect(row.get('dd').classes()).toContain('text-ink-2')
    expect(row.get('dd').classes()).not.toContain('text-ink')
  })

  it('no admin: sin presupuesto, sin orden de fechas ni «Editar gira», con texto de solo lectura', () => {
    const w = mountPanel({ isAdmin: false })
    expect(w.find('[data-testid="tour-details-budget"]').exists()).toBe(false)
    expect(w.find('[data-testid="tour-details-date-order"]').exists()).toBe(false)
    expect(w.find('[data-testid="tour-details-edit"]').exists()).toBe(false)
    expect(w.find('[data-testid="tour-details-assign-calendar"]').exists()).toBe(false)
    expect(w.get('[data-testid="tour-details-readonly"]').text()).toBe(
      'Solo los administradores de la gira pueden editarla'
    )
  })

  it('admin: «Editar gira» emite update:editing(true)', async () => {
    const w = mountPanel()
    await w.get('[data-testid="tour-details-edit"]').trigger('click')
    expect(w.emitted('update:editing')).toEqual([[true]])
  })

  it('loading: esqueleto', () => {
    const w = mountPanel({ loading: true })
    expect(w.find('[data-testid="tour-details-loading"]').exists()).toBe(true)
    expect(w.find('[data-testid="tour-details-artist"]').exists()).toBe(false)
  })

  it('detalle null: error y «Reintentar» emite retry', async () => {
    const w = mountPanel({ tour: null })
    expect(w.text()).toContain('No se han podido cargar los datos de la gira')
    await w.get('[data-testid="tour-details-retry"]').trigger('click')
    expect(w.emitted('retry')).toHaveLength(1)
  })

  it('seguidores 0 o null no pintan la línea', () => {
    expect(
      mountPanel({ tour: detail({ spotify_followers: 0 }) })
        .find('[data-testid="tour-details-followers"]')
        .exists()
    ).toBe(false)
    expect(
      mountPanel({ tour: detail({ spotify_followers: null }) })
        .find('[data-testid="tour-details-followers"]')
        .exists()
    ).toBe(false)
  })

  it('línea de estado de los avisos de cambios (y nada sin el campo)', () => {
    expect(
      mountPanel({ tour: detail({ change_notice_mode: 'automatic' }) })
        .get('[data-testid="tour-details-change-notices"]')
        .text()
    ).toBe('Avisos de cambios: automáticos')
    expect(
      mountPanel({ tour: detail({ change_notice_mode: 'manual' }) })
        .get('[data-testid="tour-details-change-notices"]')
        .text()
    ).toBe('Avisos de cambios: manuales')
    expect(
      mountPanel({ tour: detail({ change_notice_mode: 'whatsapp_approval' }) })
        .get('[data-testid="tour-details-change-notices"]')
        .text()
    ).toBe('Avisos de cambios: con aprobación por WhatsApp')
    expect(
      mountPanel({ tour: detail() }).find('[data-testid="tour-details-change-notices"]').exists()
    ).toBe(false)
  })

  it('alerta con hora por defecto y desactivada', () => {
    expect(
      mountPanel({ tour: detail({ show_day_alert_time: null }) })
        .get('[data-testid="tour-details-show-day-alert"]')
        .text()
    ).toBe('Por defecto (09:00)')
    expect(
      mountPanel({ tour: detail({ show_day_alert_enabled: false }) })
        .get('[data-testid="tour-details-show-day-alert"]')
        .text()
    ).toBe('Desactivada')
  })

  it('edición: pinta TourForm en page; cancelar y guardar', async () => {
    const w = mountPanel({ editing: true })
    await flushPromises()
    const form = w.get('[data-testid="tour-form"]')
    expect(form.attributes('data-layout')).toBe('page')
    const cancel = w.findAll('button').find((b) => b.text() === 'Cancelar')!
    await cancel.trigger('click')
    expect(w.emitted('update:editing')).toEqual([[false]])
  })

  it('no admin con editing=true sigue en lectura', () => {
    const w = mountPanel({ isAdmin: false, editing: true })
    expect(w.find('[data-testid="tour-form"]').exists()).toBe(false)
    expect(w.find('[data-testid="tour-details-artist"]').exists()).toBe(true)
  })

  it('tras saved muestra «Cambios guardados»', async () => {
    const w = mountPanel({ editing: true })
    await flushPromises()
    w.findComponent({ name: 'TourForm' }).vm.$emit('saved', {} as Tour)
    await w.setProps({ editing: false })
    expect(w.emitted('saved')).toHaveLength(1)
    expect(w.get('[data-testid="tour-details-saved"]').attributes('role')).toBe('status')
    expect(w.text()).toContain('Cambios guardados')
  })

  it('F5b-1 (C5): Google Calendar vinculado/sin vincular, «Gestionar» solo admin y changed', async () => {
    const tours = useToursStore()
    tours.tours[0] = { ...tours.tours[0], default_calendar_id: 3 }
    const w = mountPanel()
    const row = w.get('[data-testid="tour-details-integrations"]')
    expect(row.text()).toContain('Vinculado')
    const btn = w.get('[data-testid="tour-details-assign-calendar"]')
    expect(btn.text()).toBe('Gestionar')
    await btn.trigger('click')
    const modal = w.findComponent({ name: 'AssignCalendarModal' })
    expect(modal.props('show')).toBe(true)
    modal.vm.$emit('changed')
    expect(w.emitted('changed')).toHaveLength(1)

    tours.tours[0] = { ...tours.tours[0], default_calendar_id: null }
    await flushPromises()
    expect(w.get('[data-testid="tour-details-integrations"]').text()).toContain('Sin vincular')
  })
})

describe('TourDetailsPanel: card del artista', () => {
  it('la sección del artista es TourArtistCard y sin snapshot no menciona Chartmetric', () => {
    const w = mountPanel({ tour: detail({ artist_snapshot: null }) })
    const card = w.findComponent(TourArtistCard)
    expect(card.exists()).toBe(true)
    expect(card.props('tour')).toBeTruthy()
    expect(w.get('[data-testid="tour-details-artist"]').text()).not.toContain('Chartmetric')
  })

  it('reemite artistRefreshed con el snapshot del card', async () => {
    const w = mountPanel({ tour: detail({ artist_snapshot: readySnapshot() }) })
    const snap = readySnapshot({ can_refresh: false })
    w.findComponent(TourArtistCard).vm.$emit('refreshed', 'T1', snap)
    await flushPromises()
    expect(w.emitted('artistRefreshed')?.[0]).toEqual(['T1', snap])
  })
})
