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
  googleCalendarStatus,
  googleLink,
  page,
} from '@/test/googleCalendarLink'
import { useToursStore } from '@/stores/tours'
import type { CalendarSubscription } from '@/composables/useCalendarImport'
import type { IcalSubscription } from '@/composables/useIcalSubscriptions'
import CalendarsManager from './CalendarsManager.vue'

const redirectTo = vi.hoisted(() => vi.fn())
vi.mock('@/utils/navigation', () => ({ redirectTo }))

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>

interface Setup {
  calendar: boolean
  subs?: CalendarSubscription[]
  links?: IcalSubscription[]
  extra?: Record<string, Handler>
}

function setupFetch(opts: Setup) {
  const map: Record<string, Handler> = {
    '/integrations/google/status/': () => jsonResponse(googleCalendarStatus(opts.calendar)),
    '/calendars/google_calendars/': () =>
      jsonResponse([{ id: 'primary', summary: 'Mi calendario', description: '', primary: true, access_role: 'owner' }]),
    '/integrations/calendars/': () => jsonResponse(page(opts.subs ?? [])),
    '/ical-subscriptions/?': () => jsonResponse(page(opts.links ?? [])),
    ...opts.extra,
  }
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

const urls = (fn: ReturnType<typeof setupFetch>) => fn.mock.calls.map(([u]) => String(u))

async function mountAt(query: Record<string, string> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/tour/import/:jobUuid', name: 'tour-import', component: { template: '<div />' } },
      { path: '/:p(.*)*', component: { template: '<div />' } },
    ],
  })
  await router.push({ path: '/settings', query: { tab: 'calendars', ...query } })
  await router.isReady()
  const w = mount(CalendarsManager, { global: { plugins: [router, i18n] } })
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  useToursStore().tours = [adminTour(), adminTour({ id: 2, uuid: 'T2', name: 'Gira 2028' })]
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('CalendarsManager (F5b-1, P-F5b-2 = B)', () => {
  it('sin features.calendar: CTA "Conectar Google Calendar" y sin "Vincular"', async () => {
    const fn = setupFetch({ calendar: false })
    const w = await mountAt()
    expect(w.get('[data-testid="google-connect-calendar"]').text()).toBe('Conectar Google Calendar')
    expect(w.find('[data-testid="google-consent-text"]').exists()).toBe(false)
    expect(w.text()).toContain('Para usar esta función, conecta Google Calendar.')
    expect(w.find('[data-testid="calendar-open-form"]').exists()).toBe(false)
    expect(urls(fn).some((u) => u.includes('google_calendars'))).toBe(false)
  })

  it('"Vincular calendario a una gira" abre el alta con selector de gira; no hay alta sin gira', async () => {
    const fn = setupFetch({ calendar: true })
    const w = await mountAt()
    const open = w.get('[data-testid="calendar-open-form"]')
    expect(open.text()).toBe('Vincular calendario a una gira')
    await open.trigger('click')
    await flushPromises()
    const form = w.get('[data-testid="calendar-connect-form"]')
    expect(form.find('[data-test="google-link-tour"]').exists()).toBe(true)
    expect(form.text()).toContain('Mi calendario')
    expect(fn.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false)
  })

  it('403 google_scope_missing en el alta → CTA', async () => {
    setupFetch({
      calendar: true,
      extra: { '/calendars/google_calendars/': () => jsonResponse(calendarScopeMissing(), 403) },
    })
    const w = await mountAt()
    await w.get('[data-testid="calendar-open-form"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="google-connect-calendar"]').exists()).toBe(true)
  })

  it('con google_connect=ok&purpose=calendar abre el alta de la vinculación', async () => {
    setupFetch({ calendar: true })
    const w = await mountAt({ google_connect: 'ok', purpose: 'calendar' })
    expect(w.find('[data-testid="calendar-connect-form"]').exists()).toBe(true)
  })

  it('cada calendario con sus giras (estado y motivo); el que no tiene gira lo dice', async () => {
    setupFetch({
      calendar: true,
      subs: [
        calendarSub(),
        calendarSub({ id: 2, uuid: 'C2', calendar_id: 'otro@group', calendar_name: 'Otro' }),
      ],
      links: [
        googleLink(),
        googleLink({
          uuid: 'L2',
          tour: 'T2',
          tour_name: 'Gira 2028',
          last_status: 'error',
          last_error_code: 'google_calendar_gone',
        }),
      ],
    })
    const w = await mountAt()
    const items = w.findAll('[data-testid="calendar-item"]')
    expect(items).toHaveLength(2)
    const tours = items[0].findAll('[data-testid="calendar-link-tour"]').map((x) => x.text())
    expect(tours).toEqual(['Gira 2027', 'Gira 2028'])
    expect(items[0].get('[data-testid="calendar-link-problem"]').text()).toBe(
      'Este calendario ya no está disponible en Google o lo has quitado de Giras'
    )
    expect(items[0].find('[data-testid="calendar-sync"]').text()).toBe('Sincronizar ahora')
    expect(items[1].get('[data-testid="calendar-no-tour"]').text()).toBe('Sin gira vinculada')
    expect(items[1].find('[data-testid="calendar-sync"]').exists()).toBe(false)
    expect(items[1].get('[data-testid="calendar-unlink"]').text()).toBe('Desvincular')
    expect(items[1].get('[data-testid="calendar-link-tour-action"]').text()).toBe(
      'Vincular a una gira'
    )
    expect(items[0].find('[data-testid="calendar-link-tour-action"]').exists()).toBe(false)
  })

  it('calendario heredado sin gira: "Vincular a una gira" abre el alta con él preseleccionado', async () => {
    const fn = setupFetch({
      calendar: true,
      subs: [calendarSub({ id: 2, uuid: 'C2', calendar_id: 'gira@group', calendar_name: 'Gira' })],
      extra: {
        '/calendars/google_calendars/': () =>
          jsonResponse([
            { id: 'primary', summary: 'Mi calendario', description: '', primary: true, access_role: 'owner' },
            { id: 'gira@group', summary: 'Gira', description: '', primary: false, access_role: 'owner' },
          ]),
      },
    })
    const w = await mountAt()
    await w.get('[data-testid="calendar-link-tour-action"]').trigger('click')
    await flushPromises()
    const form = w.get('[data-testid="calendar-connect-form"]')
    expect(form.find('[data-test="google-link-tour"]').exists()).toBe(true)
    expect(form.get('[data-test="google-link-cal-gira@group"]').attributes('aria-checked')).toBe(
      'true'
    )
    expect(form.get('[data-test="google-link-cal-primary"]').attributes('aria-checked')).toBe(
      'false'
    )
    expect(fn.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false)
  })

  it('"Vincular a una gira" no sale sin permiso de Calendar', async () => {
    setupFetch({
      calendar: false,
      subs: [calendarSub({ id: 2, uuid: 'C2', calendar_id: 'gira@group' })],
    })
    const w = await mountAt()
    expect(w.find('[data-testid="calendar-no-tour"]').exists()).toBe(true)
    expect(w.find('[data-testid="calendar-link-tour-action"]').exists()).toBe(false)
  })

  it('"Sincronizar ahora" encola la lectura de sus vinculaciones; sync_too_soon traducido', async () => {
    const fn = setupFetch({
      calendar: true,
      subs: [calendarSub()],
      links: [googleLink(), googleLink({ uuid: 'L2', tour: 'T2', sync_enabled: false })],
      extra: { 'POST /ical-subscriptions/L1/sync/': () => jsonResponse({ status: 'queued' }, 202) },
    })
    const w = await mountAt()
    await w.get('[data-testid="calendar-sync"]').trigger('click')
    await flushPromises()
    const posts = fn.mock.calls.filter(([, i]) => i?.method === 'POST').map(([u]) => String(u))
    expect(posts).toHaveLength(1)
    expect(posts[0]).toContain('/ical-subscriptions/L1/sync/')
    expect(w.get('[data-testid="calendar-sync-notice"]').text()).toBe(
      'Sincronización en marcha. Te avisaremos si hay cambios para revisar.'
    )

    setupFetch({
      calendar: true,
      subs: [calendarSub()],
      links: [googleLink()],
      extra: {
        'POST /ical-subscriptions/L1/sync/': () =>
          jsonResponse(icalApiError('sync_too_soon', 429, { retry_after_seconds: 120 }), 429),
      },
    })
    const w2 = await mountAt()
    await w2.get('[data-testid="calendar-sync"]').trigger('click')
    await flushPromises()
    expect(w2.get('[data-testid="calendar-sync-notice"]').text()).toBe(
      'Acabamos de sincronizar. Vuelve a probar en 2 min.'
    )
  })

  it('"Desvincular" avisa de las giras que lo usan, quita sus vinculaciones y el calendario', async () => {
    const fn = setupFetch({
      calendar: true,
      subs: [calendarSub()],
      links: [googleLink()],
      extra: {
        'DELETE /ical-subscriptions/L1/': () => new Response(null, { status: 204 }),
        'DELETE /integrations/calendars/1/': () => new Response(null, { status: 204 }),
        '/tours/T1/': () => jsonResponse({ ...adminTour(), default_calendar: null }),
      },
    })
    const w = await mountAt()
    await w.get('[data-testid="calendar-unlink"]').trigger('click')
    expect(w.get('[data-testid="calendar-unlink-used"]').text()).toContain(
      'Las giras que lo usan dejarán de recibir sus cambios: Gira 2027'
    )
    expect(w.get('[data-testid="calendar-unlink-close"]').attributes('aria-label')).toBe('Cerrar')
    await w.get('[data-testid="calendar-unlink-yes"]').trigger('click')
    await flushPromises()
    const deletes = fn.mock.calls.filter(([, i]) => i?.method === 'DELETE').map(([u]) => String(u))
    expect(deletes[0]).toContain('/ical-subscriptions/L1/')
    expect(deletes[1]).toContain('/integrations/calendars/1/')
    expect(urls(fn).some((u) => u.includes('/tours/T1/'))).toBe(true)
    expect(w.find('[data-testid="calendar-item"]').exists()).toBe(false)
    expect(w.find('[data-testid="calendar-unlink-confirm"]').exists()).toBe(false)
  })

  it('error al desvincular: en el modal, sin cerrarlo', async () => {
    setupFetch({
      calendar: true,
      subs: [calendarSub()],
      links: [googleLink()],
      extra: { 'DELETE /ical-subscriptions/L1/': () => jsonResponse({}, 500) },
    })
    const w = await mountAt()
    await w.get('[data-testid="calendar-unlink"]').trigger('click')
    await w.get('[data-testid="calendar-unlink-yes"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="calendar-unlink-error"]').text()).toBe(
      'No se ha podido desvincular. Inténtalo de nuevo.'
    )
    expect(w.find('[data-testid="calendar-unlink-confirm"]').exists()).toBe(true)
  })

  it('suscripción desactivada: pill Desactivado', async () => {
    setupFetch({ calendar: false, subs: [calendarSub({ is_active: false })] })
    const w = await mountAt()
    expect(w.get('[data-testid="calendar-disabled"]').text()).toBe('Desactivado')
  })

  it('vacío y error de carga', async () => {
    setupFetch({ calendar: true })
    const w = await mountAt()
    expect(w.get('[data-testid="calendars-empty"]').text()).toContain(
      'Aún no has vinculado ningún Google Calendar a una gira.'
    )

    setupFetch({ calendar: true, extra: { '/ical-subscriptions/?': () => jsonResponse({}, 500) } })
    const e = await mountAt()
    expect(e.get('[data-testid="calendars-load-error"]').text()).toBe(
      'No hemos podido cargar los calendarios.'
    )
  })

  it('C4: "(recomendado)" se mantiene y el tercer párrafo explica dónde vincular, en ES y EN', async () => {
    setupFetch({ calendar: false })
    const w = await mountAt()
    expect(w.get('[data-test="calendars-recommended"]').text()).toBe('(recomendado)')
    const how = w.get('[data-test="calendars-how"]').text()
    expect(how).toContain('Puedes vincular el mismo calendario a varias giras')
    expect(how).toContain('calendario exclusivo por gira (recomendado): así no se mezclan')
    expect(w.get('[data-test="calendars-link-hint"]').text()).toContain('Mi Gira › Datos')

    i18n.global.locale.value = 'en'
    const en = await mountAt()
    expect(en.get('[data-test="calendars-recommended"]').text()).toBe('(recommended)')
    expect(en.get('[data-test="calendars-how"]').text()).toContain(
      'tour-specific calendar (recommended)'
    )
    expect(en.get('[data-test="calendars-link-hint"]').text()).toContain('My Tour › Details')
  })
})
