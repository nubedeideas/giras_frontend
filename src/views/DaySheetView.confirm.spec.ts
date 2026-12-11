import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createHead } from '@unhead/vue/client'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { DATE, TOKEN, dayActivity, daySheet } from '@/test/daySheet'
import type { DayActivity } from '@/composables/useDaySheet'
import DaySheetView from './DaySheetView.vue'

// Plantillas WhatsApp v2 (§4.2): `?a=` resalta la actividad del aviso y «Confirmar» por actividad
// en el enlace del crew; el TM ve «X/Y confirmados». Fechas fijas con offset en las fixtures.

const route = vi.hoisted(() => ({
  current: {
    name: 'crew-day',
    params: {} as Record<string, string | undefined>,
    query: {} as Record<string, string | undefined>,
  },
}))
vi.mock('vue-router', () => ({ useRoute: () => route.current }))

const A1 = '11111111-1111-4111-8111-111111111111'
const A2 = '22222222-2222-4222-8222-222222222222'

const CREW_PATH = `/api/crew/${TOKEN}/day/${DATE}/`
const CONFIRM_A1 = `/api/crew/${TOKEN}/activities/${A1}/confirm/`
const TOUR_PATH = `/api/tours/T1/day-sheet/${DATE}/`

type Handler = (init?: RequestInit) => Response | Promise<Response>

function stubApi(byPath: Record<string, Handler>) {
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const path = new URL(String(input)).pathname
    const handler = byPath[path]
    return handler ? handler(init) : jsonResponse({ detail: 'x' }, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function sheetWith(activities: DayActivity[], over: Parameters<typeof daySheet>[0] = {}) {
  return daySheet({ activities, ...over })
}

const pendingA1 = () =>
  dayActivity({
    uuid: A1,
    title: 'Show',
    timezone: 'Europe/Madrid',
    confirmation: { status: 'pending', confirmed_at: null },
  })
const plainA2 = () =>
  dayActivity({ uuid: A2, title: 'Prueba de sonido', confirmation: null })

function mountView() {
  return mount(DaySheetView, {
    global: { plugins: [i18n, createHead()], stubs: { RouterLink: RouterLinkStub } },
  })
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  route.current = { name: 'crew-day', params: { token: TOKEN, date: DATE }, query: {} }
  Element.prototype.scrollIntoView = vi.fn()
})

describe('DaySheetView: ?a= resalta la actividad del aviso', () => {
  it('marca la actividad del uuid con «Este es tu aviso» y la lleva a la vista', async () => {
    route.current.query = { a: A2 }
    stubApi({ [CREW_PATH]: () => jsonResponse(sheetWith([pendingA1(), plainA2()])) })
    const w = mountView()
    await flushPromises()

    const highlighted = w.findAll('[data-highlight="true"]')
    expect(highlighted).toHaveLength(1)
    expect(highlighted[0].attributes('data-activity-uuid')).toBe(A2)
    expect(highlighted[0].classes()).toEqual(expect.arrayContaining(['ring-2', 'ring-olive']))
    expect(highlighted[0].get('[data-testid="day-highlight-label"]').text()).toBe(
      'Este es tu aviso'
    )
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('un uuid malformado o que no está en el día no resalta nada ni rompe', async () => {
    route.current.query = { a: 'no-es-un-uuid' }
    stubApi({ [CREW_PATH]: () => jsonResponse(sheetWith([pendingA1(), plainA2()])) })
    const w = mountView()
    await flushPromises()
    expect(w.findAll('[data-testid="day-activity"]')).toHaveLength(2)
    expect(w.find('[data-highlight="true"]').exists()).toBe(false)

    route.current.query = { a: '33333333-3333-4333-8333-333333333333' }
    const w2 = mountView()
    await flushPromises()
    expect(w2.find('[data-highlight="true"]').exists()).toBe(false)
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
  })
})

describe('DaySheetView: Confirmar (crew)', () => {
  it('pendiente → Confirmando… → Confirmado con la hora en la zona de la actividad', async () => {
    let resolve: (r: Response) => void = () => {}
    const fn = stubApi({
      [CREW_PATH]: () => jsonResponse(sheetWith([pendingA1(), plainA2()])),
      [CONFIRM_A1]: () => new Promise<Response>((r) => (resolve = r)),
    })
    const w = mountView()
    await flushPromises()

    // Solo la actividad con algo que confirmar lleva el botón.
    expect(w.findAll('[data-testid="day-confirm-button"]')).toHaveLength(1)
    const button = w.get('[data-testid="day-confirm-button"]')
    expect(button.text()).toBe('Confirmar')

    await button.trigger('click')
    expect(w.get('[data-testid="day-confirm-button"]').text()).toBe('Confirmando…')
    expect(w.get('[data-testid="day-confirm-button"]').attributes('disabled')).toBeDefined()
    const call = fn.mock.calls.find(([u]) => String(u).includes('/confirm/'))
    expect(call?.[1]?.method).toBe('POST')
    // Público: sin Authorization.
    expect(JSON.stringify(call?.[1]?.headers ?? {})).not.toContain('Authorization')

    resolve(
      jsonResponse({
        activity_uuid: A1,
        status: 'confirmed',
        confirmed_at: '2026-12-04T17:05:00Z',
        already_confirmed: false,
        confirmed: 1,
      })
    )
    await flushPromises()

    expect(w.find('[data-testid="day-confirm-button"]').exists()).toBe(false)
    const done = w.get('[data-testid="day-confirm-done"]')
    expect(done.text()).toContain('Confirmado')
    // 17:05Z en Madrid (CET, +01:00) = 18:05.
    expect(done.text()).toContain('a las 18:05H')
    expect(done.get('.font-time').text()).toBe('18:05H')
    // Sin recargar el día.
    expect(fn.mock.calls.filter(([u]) => String(u).includes('/day/'))).toHaveLength(1)
  })

  it('already_confirmed también acaba en Confirmado (idempotente)', async () => {
    stubApi({
      [CREW_PATH]: () => jsonResponse(sheetWith([pendingA1()])),
      [CONFIRM_A1]: () =>
        jsonResponse({
          activity_uuid: A1,
          status: 'confirmed',
          confirmed_at: null,
          already_confirmed: true,
          confirmed: 0,
        }),
    })
    const w = mountView()
    await flushPromises()
    await w.get('[data-testid="day-confirm-button"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="day-confirm-done"]').text()).toBe('Confirmado')
  })

  it('ya confirmada al cargar: «Confirmado», sin botón', async () => {
    const a = pendingA1()
    a.confirmation = { status: 'confirmed', confirmed_at: '2026-12-04T09:00:00Z' }
    stubApi({ [CREW_PATH]: () => jsonResponse(sheetWith([a])) })
    const w = mountView()
    await flushPromises()
    expect(w.find('[data-testid="day-confirm-button"]').exists()).toBe(false)
    expect(w.get('[data-testid="day-confirm-done"]').text()).toContain('a las 10:00H')
  })

  it('409 nothing_to_confirm oculta el botón y lo explica', async () => {
    stubApi({
      [CREW_PATH]: () => jsonResponse(sheetWith([pendingA1()])),
      [CONFIRM_A1]: () =>
        jsonResponse(
          { code: 'nothing_to_confirm', detail: 'No hay ningún aviso pendiente de confirmar.' },
          409
        ),
    })
    const w = mountView()
    await flushPromises()
    await w.get('[data-testid="day-confirm-button"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="day-confirm-button"]').exists()).toBe(false)
    expect(w.get('[data-testid="day-confirm-nothing"]').text()).toBe(
      'No hay ningún aviso pendiente de confirmar'
    )
  })

  it('404 not_found: texto propio (ya no está en su agenda), sin botón ni pantalla de error', async () => {
    stubApi({
      [CREW_PATH]: () => jsonResponse(sheetWith([pendingA1()])),
      [CONFIRM_A1]: () => jsonResponse({ code: 'not_found', detail: 'x' }, 404),
    })
    const w = mountView()
    await flushPromises()
    await w.get('[data-testid="day-confirm-button"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="day-confirm-button"]').exists()).toBe(false)
    expect(w.find('[data-testid="day-confirm-nothing"]').exists()).toBe(false)
    expect(w.get('[data-testid="day-confirm-gone"]').text()).toBe(
      'Esta actividad ya no está en tu agenda.'
    )
    expect(w.find('[data-testid="day-error"]').exists()).toBe(false)
  })

  it('error de red: texto de error y «Reintentar», que vuelve a llamar', async () => {
    let calls = 0
    stubApi({
      [CREW_PATH]: () => jsonResponse(sheetWith([pendingA1()])),
      [CONFIRM_A1]: () => {
        calls++
        return calls === 1
          ? jsonResponse({ detail: 'boom' }, 500)
          : jsonResponse({
              activity_uuid: A1,
              status: 'confirmed',
              confirmed_at: '2026-12-04T17:05:00Z',
              already_confirmed: false,
              confirmed: 1,
            })
      },
    })
    const w = mountView()
    await flushPromises()
    await w.get('[data-testid="day-confirm-button"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="day-confirm-error"]').text()).toBe(
      'No se ha podido confirmar. Inténtalo de nuevo.'
    )
    expect(w.get('[data-testid="day-confirm-button"]').text()).toBe('Reintentar')

    await w.get('[data-testid="day-confirm-button"]').trigger('click')
    await flushPromises()
    expect(calls).toBe(2)
    expect(w.find('[data-testid="day-confirm-done"]').exists()).toBe(true)
  })

  it('429: mensaje de espera y Reintentar', async () => {
    stubApi({
      [CREW_PATH]: () => jsonResponse(sheetWith([pendingA1()])),
      [CONFIRM_A1]: () =>
        jsonResponse(
          { success: false, error: { message: 'Throttled', status_code: 429, details: {} } },
          429
        ),
    })
    const w = mountView()
    await flushPromises()
    await w.get('[data-testid="day-confirm-button"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="day-confirm-error"]').text()).toContain('Demasiados intentos')
    expect(w.get('[data-testid="day-confirm-button"]').text()).toBe('Reintentar')
  })

  it('410 revoked: pantalla de enlace no válido, como el portal', async () => {
    stubApi({
      [CREW_PATH]: () => jsonResponse(sheetWith([pendingA1()])),
      [CONFIRM_A1]: () => jsonResponse({ code: 'revoked', detail: 'x' }, 410),
    })
    const w = mountView()
    await flushPromises()
    await w.get('[data-testid="day-confirm-button"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="day-error"]').attributes('data-code')).toBe('revoked')
    expect(w.find('[data-testid="day-activity"]').exists()).toBe(false)
  })
})

describe('DaySheetView: modo tour (TM)', () => {
  beforeEach(() => {
    localStorage.setItem('gs_access_token', 'access')
    route.current = { name: 'tour-day-sheet', params: { tourUuid: 'T1', date: DATE }, query: {} }
  })

  it('pinta «X/Y confirmados» con StatusBadge (todos → sent; si no, pending); null no pinta', async () => {
    const all = dayActivity({ uuid: A1, confirmation_summary: { confirmed: 3, total: 3 } })
    const some = dayActivity({ uuid: A2, confirmation_summary: { confirmed: 8, total: 10 } })
    const none = dayActivity({ uuid: 'x', confirmation_summary: null })
    stubApi({
      [TOUR_PATH]: () => jsonResponse(sheetWith([all, some, none], { viewer: 'member' })),
    })
    const w = mountView()
    await flushPromises()

    const chips = w.findAll('[data-testid="day-confirm-summary"]')
    expect(chips).toHaveLength(2)
    expect(chips[0].text()).toBe('3/3 confirmados')
    expect(chips[0].get('[data-status]').attributes('data-status')).toBe('sent')
    expect(chips[1].text()).toBe('8/10 confirmados')
    expect(chips[1].get('[data-status]').attributes('data-status')).toBe('pending')
    // El TM no confirma ni ve el resaltado del crew.
    expect(w.find('[data-testid="day-confirm-button"]').exists()).toBe(false)
  })
})
