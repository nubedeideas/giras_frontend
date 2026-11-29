import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { adminTour, icalApiError } from '@/test/icalSubscriptions'
import {
  calendarScopeMissing,
  calendarSub,
  googleCal,
  googleCalendarStatus,
  googleLink,
  page,
} from '@/test/googleCalendarLink'
import { useToursStore } from '@/stores/tours'
import GoogleCalendarLinkForm from './GoogleCalendarLinkForm.vue'

const redirectTo = vi.hoisted(() => vi.fn())
vi.mock('@/utils/navigation', () => ({ redirectTo }))

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>

/** `fetch` por método y URL (estado de Google, calendarios y vinculaciones van en paralelo). */
function routes(map: Record<string, Handler>) {
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    for (const [key, h] of Object.entries(map)) {
      const [m, suffix] = key.includes(' ') ? key.split(' ') : ['GET', key]
      if (m === method && url.includes(suffix)) return h(init)
    }
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function bodyOf(fn: ReturnType<typeof routes>, method: string, suffix: string) {
  const call = fn.mock.calls.find(
    ([u, init]) => (init?.method ?? 'GET').toUpperCase() === method && String(u).includes(suffix)
  )
  return call ? JSON.parse(String(call[1]?.body)) : null
}

/** Rutas base: Calendar conectado, dos calendarios de Google y "Personal" ya vinculado o no. */
function baseRoutes(linked: boolean, extra: Record<string, Handler> = {}) {
  return routes({
    '/google/status/': () => jsonResponse(googleCalendarStatus(true)),
    '/calendars/google_calendars/': () =>
      jsonResponse([googleCal(), googleCal({ id: 'gira@group', summary: 'Gira 2027', primary: false })]),
    '/integrations/calendars/': () => jsonResponse(page([calendarSub()])),
    '/ical-subscriptions/?': () => jsonResponse(page(linked ? [googleLink()] : [])),
    ...extra,
  })
}

async function mountForm(props: Record<string, unknown> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/tour', name: 'tour', component: { template: '<div />' } },
      { path: '/tour/import/:jobUuid', name: 'tour-import', component: { template: '<div />' } },
    ],
  })
  await router.push('/tour')
  await router.isReady()
  const w = mount(GoogleCalendarLinkForm, {
    props: { tourUuid: 'T1', returnTo: '/tour?import=google&tour=T1', ...props } as {
      tourUuid: string | null
      returnTo: string
    },
    global: { plugins: [i18n, router] },
  })
  await flushPromises()
  return Object.assign(w, { router })
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  redirectTo.mockReset()
  useToursStore().tours = [adminTour()]
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('GoogleCalendarLinkForm', () => {
  it('sin el permiso calendar: "Conectar Google Calendar" con el returnTo', async () => {
    const fn = routes({
      '/google/status/': () => jsonResponse(googleCalendarStatus(false)),
      '/google/authorize/': () =>
        jsonResponse({ authorization_url: 'https://accounts.google.com/x', state: 'S', scopes: [] }),
    })
    const w = await mountForm()
    expect(w.find('[data-testid="google-connect-cta-calendar"]').exists()).toBe(true)
    expect(fn.mock.calls.some(([u]) => String(u).includes('google_calendars'))).toBe(false)
    await w.get('[data-testid="google-connect-calendar"]').trigger('click')
    await flushPromises()
    expect(bodyOf(fn, 'POST', '/google/authorize/')).toMatchObject({
      purpose: 'calendar',
      return_to: '/tour?import=google&tour=T1',
    })
  })

  it('lista con "Principal", el ya vinculado desactivado y el primero libre elegido', async () => {
    baseRoutes(true)
    const w = await mountForm()
    expect(w.text()).toContain('Nada cambia en Giras sin que lo confirmes.')
    const personal = w.get('[data-test="google-link-cal-primary@gmail.com"]')
    expect(personal.text()).toContain('Principal')
    expect(personal.text()).toContain('Ya vinculado')
    expect(personal.attributes('disabled')).toBeDefined()
    const gira = w.get('[data-test="google-link-cal-gira@group"]')
    expect(gira.attributes('aria-checked')).toBe('true')
    expect(gira.classes()).toContain('min-h-[44px]')
  })

  it('vincular → sondea → "Revisar ahora" navega a la revisión y recarga la gira', async () => {
    const ready = googleLink({
      pending_job: {
        uuid: 'J1',
        status: 'ready',
        created_at: '2026-11-29T10:00:00Z',
        new: 3,
        changed: 0,
        cancelled: 0,
      },
    })
    const fn = baseRoutes(false, {
      'POST /ical-subscriptions/': () => jsonResponse(googleLink({ last_status: 'pending' }), 201),
      '/ical-subscriptions/L1/': () => jsonResponse(ready),
      '/tours/T1/': () => jsonResponse({ ...adminTour(), default_calendar: 1 }),
    })
    const w = await mountForm()
    await w.get('[data-test="google-link-cal-primary@gmail.com"]').trigger('click')
    await w.get('[data-test="google-link-choose"]').trigger('submit')
    await flushPromises()
    expect(bodyOf(fn, 'POST', '/ical-subscriptions/')).toEqual({
      tour: 'T1',
      google_calendar: 'C1',
      name: 'Personal',
    })
    expect(w.emitted('created')).toHaveLength(1)
    expect(fn.mock.calls.some(([u]) => String(u).includes('/tours/T1/'))).toBe(true)
    expect(w.get('[data-test="google-link-found"]').text()).toBe(
      'Hemos encontrado 3 eventos en las fechas de la gira'
    )
    await w.get('[data-test="google-link-review"]').trigger('click')
    await flushPromises()
    expect(w.emitted('review')).toEqual([['J1']])
    expect(w.router.currentRoute.value.fullPath).toBe('/tour/import/J1')
  })

  it('sin borrador: texto de "no hay eventos" y Cerrar', async () => {
    baseRoutes(false, {
      'POST /ical-subscriptions/': () => jsonResponse(googleLink({ last_status: 'pending' }), 201),
      '/ical-subscriptions/L1/': () =>
        jsonResponse(googleLink({ stats: { last_new: 0, last_changed: 0, last_cancelled: 0 } })),
      '/tours/T1/': () => jsonResponse(adminTour()),
    })
    const w = await mountForm()
    await w.get('[data-test="google-link-choose"]').trigger('submit')
    await flushPromises()
    expect(w.get('[data-test="google-link-done-text"]').text()).toBe(
      'No hay eventos de este calendario en las fechas de la gira. Te avisaremos cuando haya cambios.'
    )
    await w.get('[data-test="google-link-close"]').trigger('click')
    expect(w.emitted('cancel')).toHaveLength(1)
  })

  it('más de 60 s leyendo: "Seguimos leyendo"', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    baseRoutes(false, {
      'POST /ical-subscriptions/': () => jsonResponse(googleLink({ last_status: 'pending' }), 201),
      '/ical-subscriptions/L1/': () => jsonResponse(googleLink({ last_status: 'pending' })),
      '/tours/T1/': () => jsonResponse(adminTour()),
    })
    const w = await mountForm()
    await w.get('[data-test="google-link-choose"]').trigger('submit')
    await flushPromises()
    expect(w.find('[data-test="google-link-reading"]').text()).toBe('Leyendo tu calendario…')
    for (let i = 0; i < 25; i++) {
      await vi.advanceTimersByTimeAsync(3000)
      await flushPromises()
    }
    expect(w.get('[data-test="google-link-done-text"]').text()).toBe(
      'Seguimos leyendo. Te avisaremos cuando esté listo.'
    )
  })

  it('errores del alta traducidos, nunca el código; 403 google_scope_missing vuelve a "Conectar"', async () => {
    for (const [code, status, text] of [
      ['calendar_not_found', 404, 'No encontramos ese calendario. Vuelve a elegirlo.'],
      ['already_subscribed', 409, 'Esta gira ya tiene ese calendario vinculado'],
      ['too_many_subscriptions', 400, 'Esta gira ya tiene 5 calendarios suscritos.'],
      ['tour_closed', 400, 'La gira está finalizada o cancelada.'],
    ] as const) {
      baseRoutes(false, {
        'POST /ical-subscriptions/': () => jsonResponse(icalApiError(code, status), status),
      })
      const w = await mountForm()
      await w.get('[data-test="google-link-choose"]').trigger('submit')
      await flushPromises()
      const err = w.get('[data-test="google-link-error"]').text()
      expect(err).toBe(text)
      expect(err).not.toContain(code)
      w.unmount()
    }

    baseRoutes(false, {
      'POST /ical-subscriptions/': () => jsonResponse(calendarScopeMissing(), 403),
    })
    const w = await mountForm()
    await w.get('[data-test="google-link-choose"]').trigger('submit')
    await flushPromises()
    expect(w.find('[data-testid="google-connect-cta-calendar"]').exists()).toBe(true)
  })

  it('error al cargar: mensaje y Reintentar', async () => {
    let fail = true
    routes({
      '/google/status/': () => jsonResponse(googleCalendarStatus(true)),
      '/calendars/google_calendars/': () => (fail ? jsonResponse({}, 500) : jsonResponse([googleCal()])),
      '/integrations/calendars/': () => jsonResponse(page([])),
      '/ical-subscriptions/?': () => jsonResponse(page([])),
    })
    const w = await mountForm()
    expect(w.get('[data-test="google-link-load-error"]').text()).toBe(
      'No hemos podido cargar los calendarios'
    )
    fail = false
    await w.get('[data-test="google-link-retry"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="google-link-cal-primary@gmail.com"]').exists()).toBe(true)
  })

  it('sin gira fija: selector de gira y los vinculados según la gira elegida', async () => {
    const fn = baseRoutes(true)
    const w = await mountForm({
      tourUuid: null,
      tours: [
        { uuid: 'T1', name: 'Gira 2027' },
        { uuid: 'T2', name: 'Gira 2028' },
      ],
    })
    expect(w.find('[data-test="google-link-tour"]').exists()).toBe(true)
    await w.get('[data-test="google-link-choose"]').trigger('submit')
    await flushPromises()
    expect(w.get('[data-test="google-link-tour-error"]').text()).toBe(
      'Elige la gira a la que quieres vincular el calendario.'
    )
    await w.get('[data-test="google-link-tour"]').setValue('T1')
    await flushPromises()
    const icalCalls = fn.mock.calls.filter(([u]) => String(u).includes('/ical-subscriptions/?'))
    expect(String(icalCalls[icalCalls.length - 1]?.[0])).toContain('tour=T1')
    expect(
      w.get('[data-test="google-link-cal-primary@gmail.com"]').attributes('disabled')
    ).toBeDefined()
  })

  it('en inglés', async () => {
    i18n.global.locale.value = 'en'
    baseRoutes(true)
    const w = await mountForm()
    expect(w.text()).toContain('Link Google Calendar')
    expect(w.text()).toContain('Already linked')
  })
})
