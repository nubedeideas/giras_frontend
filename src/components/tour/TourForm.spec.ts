import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouterLinkStub, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
import type { TourFull } from '@/composables/useTours'
import type { Tour } from '@/types'
import { jsonResponse } from '@/test/http'
import { defaultTourZone } from '@/utils/timezones'
import TourForm from './TourForm.vue'

function storeTour(uuid: string, id: number, extra: Partial<Tour> = {}): Tour {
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
    settings: { color: '#a8d800', start_city: 'Vigo' },
    ...extra,
  }
}

function full(uuid: string, extra: Record<string, unknown> = {}): TourFull {
  return {
    uuid,
    name: `Gira ${uuid}`,
    artist_name: 'Artista',
    start_date: '2026-12-01',
    end_date: '2026-12-31',
    status: 'active',
    currency: 'EUR',
    settings: { color: '#a8d800', start_city: 'Vigo' },
    notes: '',
    description: '',
    genre: '',
    budget: null,
    team_size: null,
    start_city: '',
    end_city: '',
    contacts_text: '',
    poster_image: null,
    timezone: 'Europe/Madrid',
    spotify_artist_id: null,
    spotify_followers: null,
    show_day_alert_enabled: true,
    show_day_alert_time: null,
    show_day_alert_default_time: '09:00',
    show_day_alert_available: false,
    current_user_is_admin: true,
    ...extra,
  } as unknown as TourFull
}

const empty = { count: 0, next: null, previous: null, results: [] }

type Handler = (
  url: string,
  init?: RequestInit
) => Response | undefined | Promise<Response | undefined>

/** fetch por URL: PATCH devuelve el detalle + lo enviado; grupos vacíos; el resto, `extra`. */
function setupFetch(detail: TourFull, extra: Handler = () => undefined) {
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    const custom = await extra(url, init)
    if (custom) return custom
    if (init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body))
      return jsonResponse({ ...detail, ...body })
    }
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body))
      return jsonResponse({ ...full('C'), ...body, uuid: 'C' }, 201)
    }
    return jsonResponse(empty)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function patchBody(fn: ReturnType<typeof setupFetch>) {
  const call = fn.mock.calls.find(([, init]) => init?.method === 'PATCH')
  return call ? JSON.parse(String(call[1]!.body)) : undefined
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  useToursStore().tours = [storeTour('A', 1), storeTour('B', 2)]
})

// Desmonta cada TourForm al acabar: sin esto, un timer o un fetch pendiente (búsqueda de artista,
// closeDropdown) re-renderizaba tras el teardown del entorno y vitest lo contaba como error.
enableAutoUnmount(afterEach)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function mountEdit(tour: TourFull, layout: 'compact' | 'page' = 'compact') {
  return mount(TourForm, {
    props: { mode: 'edit', tour, layout },
    global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
  })
}

async function save(w: ReturnType<typeof mountEdit>) {
  await w.get('[data-testid="tour-form-submit"]').trigger('click')
  await flushPromises()
}

describe('TourForm: alerta del día de show', () => {
  it('una hora antigua fuera de tramo no bloquea el guardado y no se reenvía', async () => {
    const detail = full('B', { show_day_alert_time: '09:10:00' })
    const fn = setupFetch(detail)
    const w = mountEdit(detail)
    await flushPromises()
    expect(w.find<HTMLInputElement>('#show-day-alert-time').element.value).toBe('09:10')
    expect(w.text()).toContain('Pendiente de aprobación de WhatsApp')
    await w.find('button[role="switch"]').trigger('click')
    expect(w.find('#show-day-alert-time').attributes('disabled')).toBeUndefined()
    await save(w)
    const body = patchBody(fn)
    expect(body.show_day_alert_enabled).toBe(false)
    expect('show_day_alert_time' in body).toBe(false)
    expect(w.emitted('saved')).toHaveLength(1)
  })

  it('una hora nueva fuera de tramo se rechaza en cliente; "Usar hora por defecto" manda null', async () => {
    const detail = full('B', { show_day_alert_time: '09:15:00' })
    const fn = setupFetch(detail)
    const w = mountEdit(detail)
    await flushPromises()
    await w.find('#show-day-alert-time').setValue('10:20')
    await save(w)
    expect(w.text()).toContain('La hora de la alerta debe ir en tramos de 15 minutos.')
    expect(patchBody(fn)).toBeUndefined()

    await w.find('[data-testid="show-day-alert-use-default"]').trigger('click')
    expect(w.find<HTMLInputElement>('#show-day-alert-time').element.value).toBe('')
    await save(w)
    expect(patchBody(fn).show_day_alert_time).toBeNull()
  })

  it('cambiar de gira rellena con la nueva', async () => {
    setupFetch(full('A'))
    const w = mountEdit(full('A', { show_day_alert_time: '20:00:00' }))
    await flushPromises()
    await w.setProps({ tour: full('B', { show_day_alert_time: '09:15:00' }) })
    await flushPromises()
    expect(w.find<HTMLInputElement>('#show-day-alert-time').element.value).toBe('09:15')
  })
})

describe('TourForm: zona horaria', () => {
  it('editar: muestra la zona de la gira y la manda en el PATCH', async () => {
    const detail = full('B', { timezone: 'Asia/Tokyo' })
    const fn = setupFetch(detail)
    const w = mountEdit(detail)
    await flushPromises()
    const select = w.find<HTMLSelectElement>('[data-testid="tour-form-timezone"]')
    expect(select.element.value).toBe('Asia/Tokyo')
    await select.setValue('America/Lima')
    await save(w)
    expect(patchBody(fn).timezone).toBe('America/Lima')
  })

  it('crear: propone la zona por defecto', () => {
    setupFetch(full('C'))
    const w = mount(TourForm, { props: { mode: 'create' }, global: { plugins: [i18n] } })
    expect(w.get<HTMLSelectElement>('[data-testid="tour-form-timezone"]').element.value).toBe(
      defaultTourZone()
    )
  })
})

describe('TourForm: orden de las fechas (F5a)', () => {
  it('admin: select con el valor de la gira, ayuda y PATCH date_order; el store se actualiza', async () => {
    const detail = full('B', { date_order: 'auto' })
    const fn = setupFetch(detail)
    const w = mountEdit(detail)
    await flushPromises()
    const select = w.get<HTMLSelectElement>('[data-testid="tour-form-date-order"]')
    expect(select.element.value).toBe('auto')
    expect(w.text()).toContain('Fechas en tus documentos')
    expect(w.text()).toContain('Solo se usa cuando una fecha como 03/04 se puede leer de dos formas')
    expect(select.findAll('option').map((o) => o.text())).toEqual([
      'Automático',
      'Día/mes (03/04 = 3 de abril)',
      'Mes/día (03/04 = 4 de marzo)',
    ])
    await select.setValue('mdy')
    await save(w)
    expect(patchBody(fn).date_order).toBe('mdy')
    expect(useToursStore().tours.find((tr) => tr.uuid === 'B')!.date_order).toBe('mdy')
  })

  it('400 con details.date_order: mensaje traducido, sin el texto del backend', async () => {
    const detail = full('B', { date_order: 'dmy' })
    setupFetch(detail, (_url, init) =>
      init?.method === 'PATCH'
        ? jsonResponse(
            {
              success: false,
              error: {
                message: 'Validation error',
                status_code: 400,
                details: { date_order: ['"xyz" is not a valid choice.'] },
              },
            },
            400
          )
        : undefined
    )
    const w = mountEdit(detail)
    await flushPromises()
    await save(w)
    expect(w.text()).toContain('Ese formato de fechas no es válido. Elige otro.')
    expect(w.text()).not.toContain('not a valid choice')
  })

  it('sin ser admin, o si el detalle no lo trae, no se muestra ni se manda', async () => {
    let w = mountEdit(full('B', { date_order: 'dmy', current_user_is_admin: false }))
    setupFetch(full('B'))
    await flushPromises()
    expect(w.find('[data-testid="tour-form-date-order"]').exists()).toBe(false)
    w.unmount()

    const fn = setupFetch(full('B'))
    w = mountEdit(full('B'))
    await flushPromises()
    expect(w.find('[data-testid="tour-form-date-order"]').exists()).toBe(false)
    await save(w)
    expect('date_order' in patchBody(fn)).toBe(false)
  })
})

describe('TourForm: avisos de cambios (spec 2026-12-19)', () => {
  it('carga el modo de la gira y no lo manda si no cambia', async () => {
    const detail = full('B', { change_notice_mode: 'manual' })
    const fn = setupFetch(detail)
    const w = mountEdit(detail)
    await flushPromises()
    const block = w.get('[data-testid="change-notice-mode"]')
    expect(block.text()).toContain('Avisos de cambios')
    expect(block.text()).toContain('Automático: Giras avisa sola de los cambios en el momento justo')
    expect(block.text()).toContain('Manual: Giras prepara los avisos y tú decides cuándo enviarlos')
    expect(block.text()).toContain('Recomendado')
    expect(block.text()).toContain('Los recordatorios se reprograman siempre a la hora nueva.')
    expect(
      w.get<HTMLInputElement>('[data-testid="change-notice-mode-manual"] input').element.checked
    ).toBe(true)
    await save(w)
    expect('change_notice_mode' in patchBody(fn)).toBe(false)
  })

  it('PATCH con el modo solo si cambia; tras guardar, volver a guardar no lo repite', async () => {
    const detail = full('B', { change_notice_mode: 'manual' })
    const fn = setupFetch(detail)
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="change-notice-mode-automatic"] input').setValue(true)
    await save(w)
    expect(patchBody(fn).change_notice_mode).toBe('automatic')
    fn.mockClear()
    await save(w)
    expect('change_notice_mode' in patchBody(fn)).toBe(false)
  })

  it('sin el campo en el detalle (backend anterior) no se muestra ni se manda', async () => {
    const fn = setupFetch(full('B'))
    const w = mountEdit(full('B'))
    await flushPromises()
    expect(w.find('[data-testid="change-notice-mode"]').exists()).toBe(false)
    await save(w)
    expect('change_notice_mode' in patchBody(fn)).toBe(false)
  })

  it('403 tm_only: texto i18n, nunca el código', async () => {
    const detail = full('B', { change_notice_mode: 'automatic' })
    setupFetch(detail, (_url, init) =>
      init?.method === 'PATCH'
        ? jsonResponse(
            {
              success: false,
              error: { message: 'x', status_code: 403, details: { code: ['tm_only'] } },
            },
            403
          )
        : undefined
    )
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="change-notice-mode-manual"] input').setValue(true)
    await save(w)
    const err = w.get('[data-testid="tour-form-error"]').text()
    expect(err).not.toContain('tm_only')
    expect(err.length).toBeGreaterThan(0)
  })
})

describe('TourForm: aprobación por WhatsApp (spec 2026-12-19-conector §7.2)', () => {
  const channel = (status: string) => (url: string) =>
    url.includes('/tm-actions/channel/')
      ? jsonResponse({
          status,
          phone_masked: status === 'none' ? null : '+34 6•• ••• •12',
          consent_at: null,
          verified_at: null,
          activation_expires_at: null,
          revoked_reason: null,
        })
      : undefined

  function setUser(uuid: string) {
    useAuthStore().user = { uuid, first_name: 'Yo', email: 'yo@x.es' } as never
  }

  it('sin canal activo: tercera opción deshabilitada con el enlace a Configuración', async () => {
    const detail = full('B', { change_notice_mode: 'automatic' })
    setupFetch(detail, channel('none'))
    const w = mountEdit(detail)
    await flushPromises()
    const opt = w.get('[data-testid="change-notice-mode-whatsapp_approval"]')
    expect(opt.text()).toContain('Aprobación por WhatsApp: Giras te pide el OK')
    expect(opt.get<HTMLInputElement>('input').element.disabled).toBe(true)
    const hint = w.get('[data-testid="change-notice-needs-channel"]')
    expect(hint.text()).toContain('Activa antes tu WhatsApp en Configuración')
    expect(hint.getComponent(RouterLinkStub).props('to')).toEqual({
      path: '/settings',
      query: { tab: 'general' },
    })
  })

  it('con canal activo: se elige y el PATCH manda el modo', async () => {
    const detail = full('B', { change_notice_mode: 'automatic' })
    const fn = setupFetch(detail, channel('active'))
    const w = mountEdit(detail)
    await flushPromises()
    const input = w.get<HTMLInputElement>('[data-testid="change-notice-mode-whatsapp_approval"] input')
    expect(input.element.disabled).toBe(false)
    expect(w.find('[data-testid="change-notice-needs-channel"]').exists()).toBe(false)
    await input.setValue(true)
    await save(w)
    expect(patchBody(fn).change_notice_mode).toBe('whatsapp_approval')
  })

  it('otro aprobador: «Los mensajes los recibe…» y «Recibirlos yo» manda el mismo modo', async () => {
    setUser('U-me')
    const detail = full('B', {
      change_notice_mode: 'whatsapp_approval',
      change_approval_user: { uuid: 'U-ana', name: 'Ana' },
    })
    const fn = setupFetch(detail, (url, init) =>
      init?.method === 'PATCH'
        ? jsonResponse({ ...detail, change_approval_user: { uuid: 'U-me', name: 'Yo' } })
        : channel('active')(url)
    )
    const w = mountEdit(detail)
    await flushPromises()
    const box = w.get('[data-testid="change-notice-approver"]')
    expect(box.text()).toContain('Los mensajes los recibe Ana')
    await w.get('[data-testid="change-notice-become-approver"]').trigger('click')
    await flushPromises()
    expect(patchBody(fn)).toEqual({ change_notice_mode: 'whatsapp_approval' })
    expect(w.get('[data-testid="change-notice-approver"]').text()).toContain(
      'Los mensajes te llegan a ti'
    )
  })

  it('«Recibirlos yo» con el conector apagado (400 whatsapp_actions_disabled): texto i18n', async () => {
    setUser('U-me')
    const detail = full('B', {
      change_notice_mode: 'whatsapp_approval',
      change_approval_user: { uuid: 'U-ana', name: 'Ana' },
    })
    setupFetch(detail, (url, init) =>
      init?.method === 'PATCH'
        ? jsonResponse(
            {
              success: false,
              error: {
                message: 'x',
                status_code: 400,
                details: { change_notice_mode: ['whatsapp_actions_disabled'] },
              },
            },
            400
          )
        : channel('active')(url)
    )
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="change-notice-become-approver"]').trigger('click')
    await flushPromises()
    const err = w.get('[data-testid="change-notice-approver-error"]').text()
    expect(err).toBe('La aprobación por WhatsApp no está disponible ahora mismo')
    expect(w.get('[data-testid="change-notice-approver"]').text()).toContain(
      'Los mensajes los recibe Ana'
    )
  })

  it('«Recibirlos yo» con 200 y el mismo aprobador: lo dice, sin éxito silencioso', async () => {
    setUser('U-me')
    const detail = full('B', {
      change_notice_mode: 'whatsapp_approval',
      change_approval_user: { uuid: 'U-ana', name: 'Ana' },
    })
    setupFetch(detail, (url, init) =>
      init?.method === 'PATCH' ? jsonResponse(detail) : channel('active')(url)
    )
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="change-notice-become-approver"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="change-notice-approver-error"]').text()).toBe(
      'No se ha cambiado quién recibe los mensajes. Inténtalo de nuevo más tarde.'
    )
    expect(w.get('[data-testid="change-notice-approver"]').text()).toContain(
      'Los mensajes los recibe Ana'
    )
  })

  it('el aprobador sale de la respuesta del PATCH, no del usuario actual', async () => {
    setUser('U-me')
    const detail = full('B', { change_notice_mode: 'automatic', change_approval_user: null })
    setupFetch(detail, (url, init) =>
      init?.method === 'PATCH'
        ? jsonResponse({
            ...detail,
            change_notice_mode: 'whatsapp_approval',
            change_approval_user: { uuid: 'U-srv', name: 'Servidor' },
          })
        : channel('active')(url)
    )
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="change-notice-mode-whatsapp_approval"] input').setValue(true)
    await save(w)
    expect(w.get('[data-testid="change-notice-approver"]').text()).toContain(
      'Los mensajes los recibe Servidor'
    )
  })

  it('alta: no ofrece el modo de avisos (whatsapp_approval solo al editar)', async () => {
    setupFetch(full('B'), channel('active'))
    const w = mount(TourForm, {
      props: { mode: 'create' },
      global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    })
    await flushPromises()
    expect(w.find('[data-testid="change-notice-mode"]').exists()).toBe(false)
    expect(w.find('[data-testid="change-notice-mode-whatsapp_approval"]').exists()).toBe(false)
  })

  it('sin canal no ofrece «Recibirlos yo»; el modo actual sigue elegible', async () => {
    setUser('U-me')
    const detail = full('B', {
      change_notice_mode: 'whatsapp_approval',
      change_approval_user: { uuid: 'U-ana', name: 'Ana' },
    })
    const fn = setupFetch(detail, channel('revoked'))
    const w = mountEdit(detail)
    await flushPromises()
    expect(w.find('[data-testid="change-notice-become-approver"]').exists()).toBe(false)
    expect(
      w.get<HTMLInputElement>('[data-testid="change-notice-mode-whatsapp_approval"] input').element
        .disabled
    ).toBe(false)
    await save(w)
    expect('change_notice_mode' in patchBody(fn)).toBe(false)
  })

  it.each([
    ['whatsapp_channel_required', 'Necesitas tener activado tu WhatsApp para elegir este modo'],
    ['approval_user_not_tm', 'Solo un tour manager de la gira puede recibir las aprobaciones'],
    ['whatsapp_actions_disabled', 'La aprobación por WhatsApp no está disponible ahora mismo'],
  ])('400 %s: texto i18n, nunca el código', async (code, text) => {
    const detail = full('B', { change_notice_mode: 'automatic' })
    setupFetch(detail, (url, init) =>
      init?.method === 'PATCH'
        ? jsonResponse(
            {
              success: false,
              error: { message: 'x', status_code: 400, details: { change_notice_mode: [code] } },
            },
            400
          )
        : channel('active')(url)
    )
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="change-notice-mode-whatsapp_approval"] input').setValue(true)
    await save(w)
    const err = w.get('[data-testid="tour-form-error"]').text()
    expect(err).toBe(text)
    expect(err).not.toContain(code)
  })
})

describe('TourForm: datos nuevos y settings', () => {
  it('manda ciudades y contactos, settings con las claves previas + color y sin spotify_synced_at', async () => {
    const detail = full('B')
    const fn = setupFetch(detail)
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="tour-form-start-city"]').setValue('Madrid')
    await w.get('[data-testid="tour-form-end-city"]').setValue('Bilbao')
    await w.get('[data-testid="tour-form-contacts"]').setValue('Juan (TM): +34 611 222 333')
    await w.findAll('button[aria-label="#1a8fff"]')[0].trigger('click')
    await save(w)
    const body = patchBody(fn)
    expect(body.start_city).toBe('Madrid')
    expect(body.end_city).toBe('Bilbao')
    expect(body.contacts_text).toBe('Juan (TM): +34 611 222 333')
    expect(body.settings).toEqual({ color: '#1a8fff', start_city: 'Vigo' })
    expect('spotify_synced_at' in body).toBe(false)
  })

  it('fechas al revés: error traducido y sin PATCH', async () => {
    const detail = full('B')
    const fn = setupFetch(detail)
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('#tour-form-end').setValue('2026-11-01')
    await save(w)
    expect(w.text()).toContain('La fecha de fin debe ser posterior a la de inicio')
    expect(patchBody(fn)).toBeUndefined()
  })

  it('layout="page" no lleva sidebar-dark', async () => {
    setupFetch(full('B'))
    const w = mountEdit(full('B'), 'page')
    await flushPromises()
    expect(w.html()).not.toContain('sidebar-dark')
    expect(w.get('[data-testid="tour-form"]').attributes('data-layout')).toBe('page')
  })
})

describe('TourForm: seguidores del artista', () => {
  const details = (total: number | null) =>
    jsonResponse({
      id: '308',
      name: 'Shakira',
      genres: [],
      images: [],
      external_urls: {},
      followers: { total },
      provider: 'chartmetric',
    })

  it('edición con artista vinculado y 0 seguidores: pide el detalle una vez y el PATCH lleva el total', async () => {
    const detail = full('B', { spotify_artist_id: '308', spotify_followers: 0 })
    const fn = setupFetch(detail, (url) =>
      url.includes('/tours/artist_details/') ? details(47301720) : undefined
    )
    const w = mountEdit(detail)
    await flushPromises()
    const calls = fn.mock.calls.filter(([u]) => String(u).includes('artist_details'))
    expect(calls).toHaveLength(1)
    expect(String(calls[0][0])).toContain('id=308')
    const linked = w.get('[data-testid="tour-form-artist-linked"]').text()
    expect(linked).toContain('47,3 M seguidores en Spotify')
    expect(linked).not.toContain('· Spotify')
    await save(w)
    expect(patchBody(fn).spotify_followers).toBe(47301720)
  })

  it('edición con seguidores ya guardados: no pide el detalle', async () => {
    const detail = full('B', { spotify_artist_id: '308', spotify_followers: 1200 })
    const fn = setupFetch(detail)
    const w = mountEdit(detail)
    await flushPromises()
    expect(fn.mock.calls.some(([u]) => String(u).includes('artist_details'))).toBe(false)
    expect(w.get('[data-testid="tour-form-artist-linked"]').text()).toContain('1,2\u00a0mil')
  })

  it('detalle sin datos: «Sin datos de seguidores»; desvincular manda los campos a null', async () => {
    const detail = full('B', { spotify_artist_id: '308', spotify_followers: null })
    const fn = setupFetch(detail, (url) =>
      url.includes('/tours/artist_details/') ? details(null) : undefined
    )
    const w = mountEdit(detail)
    await flushPromises()
    expect(w.get('[data-testid="tour-form-artist-linked"]').text()).toContain(
      'Sin datos de seguidores'
    )
    await w.get('[data-testid="tour-form-artist-unlink"]').trigger('click')
    await save(w)
    const body = patchBody(fn)
    expect(body.spotify_artist_id).toBeNull()
    expect(body.spotify_followers).toBeNull()
  })

  it('crear: elegir un artista de Chartmetric pide el detalle y el POST lleva los seguidores', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const posted: Record<string, unknown>[] = []
    setupFetch(full('C'), async (url, init) => {
      if (url.includes('/tours/spotify_search/')) {
        return jsonResponse([
          {
            id: 308,
            name: 'Shakira',
            external_urls: { chartmetric: 'x' },
            images: [],
            followers: { total: 0 },
            genres: ['pop'],
          },
        ])
      }
      if (url.includes('/tours/artist_details/')) return details(47301720)
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        posted.push(body)
        return jsonResponse({ ...full('C'), ...body, uuid: 'C' }, 201)
      }
      return undefined
    })
    const w = mount(TourForm, { props: { mode: 'create' }, global: { plugins: [i18n] } })
    await w.get('#tour-form-name').setValue('Gira C')
    const artist = w.get('#tour-form-artist')
    await artist.setValue('Shak')
    await artist.trigger('input')
    vi.advanceTimersByTime(400)
    await flushPromises()
    const results = w.get('[data-testid="tour-form-artist-results"]')
    expect(results.text()).toContain('Shakira')
    expect(results.text()).not.toMatch(/\b0\b/)
    await results.get('button').trigger('mousedown')
    await flushPromises()
    const linked = w.get('[data-testid="tour-form-artist-linked"]').text()
    expect(linked).toContain('47,3 M seguidores en Spotify')
    expect(linked).not.toContain('· Spotify')
    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
    expect(posted).toHaveLength(1)
    expect(posted[0].spotify_artist_id).toBe('308')
    expect(posted[0].spotify_followers).toBe(47301720)
    expect('spotify_synced_at' in posted[0]).toBe(false)
    expect(w.emitted('saved')).toHaveLength(1)
  })
})

describe('TourForm: ciudad base (propuestas, fase 2a)', () => {
  const BASE_CITY_UNKNOWN_ES =
    'No encontramos aeropuertos en esa ciudad. Escribe la ciudad (p. ej. Bilbao) o el código del aeropuerto (BIO).'

  /** 400 envuelto del backend: `details.base_city` + `details.code`. */
  function baseCityUnknown() {
    return jsonResponse(
      {
        success: false,
        error: {
          message: 'Error en la solicitud',
          status_code: 400,
          details: {
            base_city: ['No encontramos aeropuertos en esa ciudad.'],
            code: ['base_city_unknown'],
          },
        },
      },
      400
    )
  }

  function postBodies(fn: ReturnType<typeof setupFetch>) {
    return fn.mock.calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([, init]) => JSON.parse(String(init!.body)))
  }

  async function fillCreate(w: ReturnType<typeof mount>) {
    await w.get('#tour-form-name').setValue('Gira C')
    await w.get('#tour-form-artist').setValue('Artista')
  }

  it('edición: rellena el campo con la del detalle, con label, placeholder y ayuda', async () => {
    setupFetch(full('B', { base_city: 'Bilbao' }))
    const w = mountEdit(full('B', { base_city: 'Bilbao' }))
    await flushPromises()
    const input = w.get<HTMLInputElement>('[data-testid="tour-form-base-city"]')
    expect(input.element.value).toBe('Bilbao')
    expect(input.attributes('maxlength')).toBe('100')
    expect(input.attributes('placeholder')).toBe('Bilbao o BIO')
    expect(w.get('label[for="tour-form-base-city"]').text()).toBe('Ciudad base')
    expect(w.text()).toContain('Al volver aquí, Giras no te propone hotel ni traslados.')
  })

  it('edición: manda la ciudad recortada y `null` si se vacía', async () => {
    const detail = full('B', { base_city: 'Bilbao' })
    let fn = setupFetch(detail)
    let w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="tour-form-base-city"]').setValue('  BIO  ')
    await save(w)
    expect(patchBody(fn).base_city).toBe('BIO')
    w.unmount()

    fn = setupFetch(detail)
    w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="tour-form-base-city"]').setValue('   ')
    await save(w)
    const body = patchBody(fn)
    expect('base_city' in body).toBe(true)
    expect(body.base_city).toBeNull()
    expect(useToursStore().tours.find((x) => x.uuid === 'B')?.base_city).toBeNull()
  })

  it('alta: la manda recortada, y vacía no la manda (`undefined`)', async () => {
    let fn = setupFetch(full('C'))
    let w = mount(TourForm, { props: { mode: 'create' }, global: { plugins: [i18n] } })
    await fillCreate(w)
    await w.get('[data-testid="tour-form-base-city"]').setValue(' Bilbao ')
    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
    expect(postBodies(fn)[0].base_city).toBe('Bilbao')
    expect(w.emitted('saved')).toHaveLength(1)
    w.unmount()

    fn = setupFetch(full('C'))
    w = mount(TourForm, { props: { mode: 'create' }, global: { plugins: [i18n] } })
    await fillCreate(w)
    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
    expect('base_city' in postBodies(fn)[0]).toBe(false)
  })

  it('alta con ciudad desconocida: texto i18n bajo el campo, sin el código y sin cerrar', async () => {
    setupFetch(full('C'), (_url, init) => (init?.method === 'POST' ? baseCityUnknown() : undefined))
    const w = mount(TourForm, { props: { mode: 'create' }, global: { plugins: [i18n] } })
    await fillCreate(w)
    await w.get('[data-testid="tour-form-base-city"]').setValue('Tenerife')
    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
    const error = w.get('[data-testid="tour-form-base-city-error"]')
    expect(error.text()).toBe(BASE_CITY_UNKNOWN_ES)
    expect(error.attributes('role')).toBe('alert')
    expect(w.text()).not.toContain('base_city_unknown')
    expect(w.find('[data-testid="tour-form-error"]').exists()).toBe(false)
    expect(w.emitted('saved')).toBeUndefined()
    expect(w.get('[data-testid="tour-form-base-city"]').attributes('aria-invalid')).toBe('true')

    // Al volver a escribir, el error se va.
    await w.get('[data-testid="tour-form-base-city"]').setValue('Tenerife Norte')
    expect(w.find('[data-testid="tour-form-base-city-error"]').exists()).toBe(false)
  })

  it('edición con ciudad desconocida: mismo texto bajo el campo y en inglés', async () => {
    i18n.global.locale.value = 'en'
    const detail = full('B')
    setupFetch(detail, (_url, init) => (init?.method === 'PATCH' ? baseCityUnknown() : undefined))
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="tour-form-base-city"]').setValue('Atlantis')
    await save(w)
    expect(w.get('[data-testid="tour-form-base-city-error"]').text()).toBe(
      "We couldn't find any airport in that city. Type the city (e.g. Bilbao) or the airport code (BIO)."
    )
    expect(w.text()).not.toContain('base_city_unknown')
    expect(w.emitted('saved')).toBeUndefined()
  })
  const AMBIGUOUS_ES =
    'Hay ciudades con ese nombre en varios países. Elige una opción o escribe la ciudad con su país (p. ej. Barcelona, ES) o el código del aeropuerto (BCN).'

  /** 400 `base_city_ambiguous`: `details.options` por aeropuerto y, si se pasa, `countries`. */
  function baseCityAmbiguous(
    countries?: { country: string; city: string; label: string; iatas: string[] }[]
  ) {
    return jsonResponse(
      {
        success: false,
        error: {
          message: 'Error en la solicitud',
          status_code: 400,
          details: {
            base_city: ['Hay ciudades con ese nombre en varios países.'],
            code: ['base_city_ambiguous'],
            options: [
              { iata: 'LHR', city: 'London', country: 'GB' },
              { iata: 'LGW', city: 'London', country: 'GB' },
              { iata: 'YXU', city: 'London', country: 'CA' },
            ],
            ...(countries ? { countries } : {}),
          },
        },
      },
      400
    )
  }

  const LONDON = [
    {
      country: 'GB',
      city: 'London',
      label: 'London, GB',
      iatas: ['LHR', 'LGW', 'STN', 'LTN', 'LCY', 'SEN'],
    },
    { country: 'CA', city: 'London', label: 'London, CA', iatas: ['YXU'] },
  ]

  it('edición sin tocar la ciudad: el PATCH no manda `base_city`', async () => {
    // Guardada antes de que dejara de validar: editar otros campos no debe tropezar con ella.
    const detail = full('B', { base_city: 'Barcelona' })
    const fn = setupFetch(detail)
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('#tour-form-name').setValue('Gira B renombrada')
    await save(w)
    const body = patchBody(fn)
    expect(body.name).toBe('Gira B renombrada')
    expect('base_city' in body).toBe(false)
    expect(w.emitted('saved')).toHaveLength(1)
  })

  it('alta con ciudad ambigua: un botón por país con label e IATA; el clic rellena «London, GB»', async () => {
    let attempt = 0
    const fn = setupFetch(full('C'), (_url, init) =>
      init?.method === 'POST' && attempt++ === 0 ? baseCityAmbiguous(LONDON) : undefined
    )
    const w = mount(TourForm, { props: { mode: 'create' }, global: { plugins: [i18n] } })
    await fillCreate(w)
    await w.get('[data-testid="tour-form-base-city"]').setValue('London')
    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="tour-form-base-city-error"]').text()).toBe(AMBIGUOUS_ES)
    expect(w.text()).not.toContain('base_city_ambiguous')
    expect(w.find('[data-testid="tour-form-error"]').exists()).toBe(false)
    const options = w.get('[data-testid="tour-form-base-city-options"]')
    expect(options.attributes('aria-label')).toBe('Ciudades posibles')
    expect(options.findAll('button').map((b) => b.text())).toEqual([
      'London, GB · LHR, LGW, STN +3',
      'London, CA · YXU',
    ])
    const iatas = options.findAll('[data-testid="tour-form-base-city-option-iatas"]')
    expect(iatas[0].classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))

    await w.get('[data-testid="tour-form-base-city-option-GB"]').trigger('click')
    expect(w.get<HTMLInputElement>('[data-testid="tour-form-base-city"]').element.value).toBe(
      'London, GB'
    )
    expect(w.find('[data-testid="tour-form-base-city-error"]').exists()).toBe(false)
    expect(w.find('[data-testid="tour-form-base-city-options"]').exists()).toBe(false)

    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
    expect(postBodies(fn)[1].base_city).toBe('London, GB')
    expect(w.emitted('saved')).toHaveLength(1)
  })

  it('backend sin `countries`: recurre a `options`, un botón por aeropuerto que rellena el IATA', async () => {
    setupFetch(full('C'), (_url, init) =>
      init?.method === 'POST' ? baseCityAmbiguous() : undefined
    )
    const w = mount(TourForm, { props: { mode: 'create' }, global: { plugins: [i18n] } })
    await fillCreate(w)
    await w.get('[data-testid="tour-form-base-city"]').setValue('London')
    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
    expect(
      w.findAll('[data-testid="tour-form-base-city-options"] button').map((b) => b.text())
    ).toEqual(['London, GB · LHR', 'London, GB · LGW', 'London, CA · YXU'])
    await w.get('[data-testid="tour-form-base-city-option-YXU"]').trigger('click')
    expect(w.get<HTMLInputElement>('[data-testid="tour-form-base-city"]').element.value).toBe('YXU')
  })

  it('edición con ciudad ambigua: texto en inglés y opciones; escribir las quita', async () => {
    i18n.global.locale.value = 'en'
    const detail = full('B')
    setupFetch(detail, (_url, init) =>
      init?.method === 'PATCH' ? baseCityAmbiguous(LONDON) : undefined
    )
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="tour-form-base-city"]').setValue('London')
    await save(w)
    expect(w.get('[data-testid="tour-form-base-city-error"]').text()).toBe(
      'There are cities with that name in several countries. Pick an option or type the city with its country (e.g. Barcelona, ES) or the airport code (BCN).'
    )
    expect(w.findAll('[data-testid="tour-form-base-city-options"] button')).toHaveLength(2)
    expect(w.emitted('saved')).toBeUndefined()

    await w.get('[data-testid="tour-form-base-city"]').setValue('LHR')
    expect(w.find('[data-testid="tour-form-base-city-options"]').exists()).toBe(false)
  })

  it('edición: tras guardar enseña la ciudad que devuelve el servidor y no la reenvía', async () => {
    const detail = full('B', { base_city: null })
    const fn = setupFetch(detail, (_url, init) => {
      if (init?.method !== 'PATCH') return undefined
      const body = JSON.parse(String(init.body))
      const city = body.base_city === 'Barcelona' ? 'Barcelona, ES' : body.base_city
      return jsonResponse({ ...detail, ...body, base_city: city })
    })
    const w = mountEdit(detail)
    await flushPromises()
    await w.get('[data-testid="tour-form-base-city"]').setValue('Barcelona')
    await save(w)
    expect(patchBody(fn).base_city).toBe('Barcelona')
    expect(w.get<HTMLInputElement>('[data-testid="tour-form-base-city"]').element.value).toBe(
      'Barcelona, ES'
    )
    expect(useToursStore().tours.find((x) => x.uuid === 'B')?.base_city).toBe('Barcelona, ES')

    // Segundo guardado sin tocarla: ya no va en el PATCH.
    await w.get('#tour-form-name').setValue('Otra')
    await save(w)
    const patches = fn.mock.calls.filter(([, init]) => init?.method === 'PATCH')
    expect('base_city' in JSON.parse(String(patches[1][1]!.body))).toBe(false)
  })
})
