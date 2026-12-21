import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createHead } from '@unhead/vue/client'
import { Settings } from 'luxon'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { useToursStore } from '@/stores/tours'
import { POST_LOGIN_REDIRECT_KEY } from '@/utils/postLoginRedirect'
import type { TmLinkView } from '@/composables/useTmActions'
import TmActionLinkView from './TmActionLinkView.vue'

const TOKEN = 'Tok_en-1234567890abcdefghijKLMN'
const BASE = 'http://api.test/api'

function linkView(overrides: Partial<TmLinkView> = {}): TmLinkView {
  return {
    purpose: 'approve',
    action_uuid: 'act-1',
    tour_uuid: 'tour-1',
    tour_name: 'Gira 2026',
    status: 'pending',
    // 17:40 UTC = 18:40 en Madrid (invierno): la hora sale en la zona de la gira, no del runner.
    deadline_at: '2026-12-20T17:40:00Z',
    tour_timezone: 'Europe/Madrid',
    headline: '3 cambios · 7 avisos',
    outcome: null,
    resolved_at: null,
    ...overrides,
  }
}

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>
let routes: Record<string, Handler>
let fetchFn: ReturnType<typeof vi.fn<typeof fetch>>

/** Error con el envoltorio real del backend (`apps/tm_actions/exceptions.py`). */
function coded(status: number, code: string, message = 'Mensaje del backend') {
  return jsonResponse(
    {
      success: false,
      error: {
        message: 'Error en la solicitud',
        status_code: status,
        details: { code: [code], message: [message] },
      },
    },
    status
  )
}

/** `fetch` por URL (la vista y la presencia piden en paralelo). */
function stubFetch() {
  fetchFn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    for (const [path, handler] of Object.entries(routes)) {
      if (url === `${BASE}${path}`) return handler(init)
    }
    return jsonResponse({ detail: 'not mocked' }, 404)
  })
  vi.stubGlobal('fetch', fetchFn)
}

const calls = (path: string) => fetchFn.mock.calls.filter(([u]) => String(u) === `${BASE}${path}`)

async function mountAt(token = TOKEN) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/tours/acciones/:token', component: TmActionLinkView },
      { path: '/:pathMatch(.*)*', component: { template: '<div data-testid="elsewhere" />' } },
    ],
  })
  await router.push(`/tours/acciones/${token}`)
  await router.isReady()
  const replace = vi.spyOn(router, 'replace')
  const w = mount(
    { template: '<RouterView />' },
    { global: { plugins: [router, i18n, createHead()] } }
  )
  await flushPromises()
  return { w, router, replace }
}

function login() {
  localStorage.setItem('gs_access_token', 'access')
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  Settings.defaultZone = 'America/New_York'
  Settings.now = () => Date.parse('2026-12-20T17:20:00Z')
  routes = {}
  stubFetch()
})

afterEach(() => {
  Settings.defaultZone = 'system'
  Settings.now = () => Date.now()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('TmActionLinkView: aprobar (email)', () => {
  it('abre con POST open/ sin sesión y pinta la confirmación con la hora de la gira', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(linkView())
    const { w } = await mountAt()

    const open = calls(`/tm-actions/links/${TOKEN}/open/`)
    expect(open).toHaveLength(1)
    expect(open[0][1]?.method).toBe('POST')
    expect((open[0][1]?.headers as Record<string, string>).Authorization).toBeUndefined()

    const card = w.get('[data-testid="tm-action-link-approve"]')
    expect(card.text()).toContain('¿Enviar ahora a tu equipo los avisos de la gira Gira 2026?')
    expect(card.text()).toContain('3 cambios · 7 avisos')
    expect(w.get('[data-testid="tm-action-link-deadline"]').text()).toContain('18:40H')
    expect(card.text()).toContain('Pendiente')
    // Sin sesión no hay latido de presencia (la ruta exige TM).
    expect(fetchFn.mock.calls.some(([u]) => String(u).includes('/presence/'))).toBe(false)
  })

  it('«OK, adelante» → POST approve/ y el texto del resultado', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(linkView())
    routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
      jsonResponse(
        linkView({ status: 'executed', outcome: 'executed', resolved_at: '2026-12-20T17:21:00Z' })
      )
    const { w } = await mountAt()
    await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
    await flushPromises()

    const approve = calls(`/tm-actions/links/${TOKEN}/approve/`)
    expect(approve).toHaveLength(1)
    expect(approve[0][1]?.method).toBe('POST')
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(
      'Hecho: los avisos están en camino'
    )
    expect(w.find('[data-testid="tm-action-link-approve-btn"]').exists()).toBe(false)
  })

  it.each([
    ['already_executed', 'Ya estaba aprobado a las 18:21H'],
    ['auto_executed', 'Ya se envió automáticamente a las 18:21H'],
    ['stale', 'Este cambio ya no está vigente, revísalo en la app'],
    ['superseded', 'Este cambio ya no está vigente, revísalo en la app'],
  ] as const)('outcome %s → «%s»', async (outcome, text) => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(linkView())
    routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
      jsonResponse(linkView({ status: 'executed', outcome, resolved_at: '2026-12-20T17:21:00Z' }))
    const { w } = await mountAt()
    await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(text)
  })

  it('acción ya ejecutada sola al abrir: sin botón de aprobar', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(linkView({ status: 'auto_executed', resolved_at: '2026-12-20T17:40:00Z' }))
    const { w } = await mountAt()
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(
      'Ya se envió automáticamente a las 18:40H'
    )
    expect(w.find('[data-testid="tm-action-link-approve-btn"]').exists()).toBe(false)
  })

  it('409 link_used → «Este enlace ya se ha usado», nunca el código', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(linkView())
    routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
      coded(409, 'link_used', 'Este enlace ya se ha usado (backend).')
    const { w } = await mountAt()
    await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe('Este enlace ya se ha usado')
    expect(w.text()).not.toContain('link_used')
    expect(w.text()).not.toContain('(backend)')
  })

  it('400 link_purpose al aprobar: texto propio, nunca el del backend', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(linkView())
    routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
      coded(400, 'link_purpose', 'Este enlace no sirve para aprobar (backend).')
    const { w } = await mountAt()
    await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="tm-action-link-approve-error"]').text()).toBe(
      'No se ha podido enviar. Inténtalo de nuevo.'
    )
    expect(w.text()).not.toContain('(backend)')
  })

  it('500 al aprobar: texto propio y el botón sigue disponible', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(linkView())
    routes[`/tm-actions/links/${TOKEN}/approve/`] = () => jsonResponse({ detail: 'Boom' }, 500)
    const { w } = await mountAt()
    await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="tm-action-link-approve-error"]').text()).toBe(
      'No se ha podido enviar. Inténtalo de nuevo.'
    )
    expect(w.find('[data-testid="tm-action-link-approve-btn"]').exists()).toBe(true)
  })

  it('con sesión: presencia open al abrir y closed al aprobar', async () => {
    login()
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(linkView())
    routes['/tm-actions/act-1/presence/'] = () =>
      jsonResponse({
        status: 'pending',
        deadline_at: '2026-12-20T17:50:00Z',
        hard_deadline_at: '2026-12-21T12:45:00Z',
        paused: true,
        heartbeat_seconds: 60,
      })
    routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
      jsonResponse(linkView({ status: 'executed', outcome: 'executed' }))
    const { w } = await mountAt()

    const presence = () =>
      calls('/tm-actions/act-1/presence/').map(([, init]) => ({
        state: JSON.parse(String(init?.body)).state,
        keepalive: init?.keepalive === true,
      }))
    expect(presence()).toEqual([{ state: 'open', keepalive: false }])
    // La hora límite se actualiza con la del latido.
    expect(w.get('[data-testid="tm-action-link-deadline"]').text()).toContain('18:50H')

    await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
    await flushPromises()
    expect(presence().slice(-1)[0]).toEqual({ state: 'closed', keepalive: true })
    w.unmount()
  })
})

describe('TmActionLinkView: faltan por confirmar (resend_unconfirmed, C5)', () => {
  // Sin ejecución automática; la hora límite es el inicio de la actividad (§5.11).
  const resend = (overrides: Partial<TmLinkView> = {}) =>
    linkView({
      type: 'resend_unconfirmed',
      headline: 'Prueba de sonido a las 18:40: faltan 3 por confirmar',
      ...overrides,
    })

  it('pendiente: titular del backend, hora límite y los dos botones', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(resend())
    const { w } = await mountAt()

    const card = w.get('[data-testid="tm-action-link-approve"]')
    expect(card.text()).toContain(
      '¿Reenviar el aviso a quien falta por confirmar en la gira Gira 2026?'
    )
    expect(w.get('[data-testid="tm-action-link-headline"]').text()).toBe(
      'Prueba de sonido a las 18:40: faltan 3 por confirmar'
    )
    expect(w.get('[data-testid="tm-action-link-deadline"]').text()).toBe(
      'Puedes hacerlo hasta las 18:40H'
    )
    expect(w.get('[data-testid="tm-action-link-approve-btn"]').text()).toBe('OK, adelante')
    expect(w.get('[data-testid="tm-action-link-review-btn"]').text()).toBe('Revisar en Giras')
  })

  it('«OK, adelante» → POST approve/ y «reenviado»', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(resend())
    routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
      jsonResponse(
        resend({ status: 'executed', outcome: 'executed', resolved_at: '2026-12-20T17:21:00Z' })
      )
    const { w } = await mountAt()
    await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
    await flushPromises()

    expect(calls(`/tm-actions/links/${TOKEN}/approve/`)).toHaveLength(1)
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(
      'Hecho: el aviso se ha reenviado a quien faltaba por confirmar'
    )
    expect(w.find('[data-testid="tm-action-link-approve-btn"]').exists()).toBe(false)
  })

  it('hora límite en la zona de la acción (`timezone`), no en la de la gira', async () => {
    // 17:40 UTC = 11:40 en Ciudad de México (actividad) y 18:40 en Madrid (gira).
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(resend({ timezone: 'America/Mexico_City' }))
    const { w } = await mountAt()
    expect(w.get('[data-testid="tm-action-link-deadline"]').text()).toBe(
      'Puedes hacerlo hasta las 11:40H'
    )
  })

  it('ya reenviada: la hora de resolución también va en la zona de la acción', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(
        resend({
          status: 'executed',
          timezone: 'America/Mexico_City',
          resolved_at: '2026-12-20T17:21:00Z',
          result: { reminders_sent: 3 },
        })
      )
    const { w } = await mountAt()
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(
      'Ya se reenvió a las 11:21H'
    )
  })

  it.each([
    ['all_confirmed', 'dismissed', 'Ya no hace falta: han confirmado todos'],
    ['deadline_passed', 'expired', 'La actividad ya ha empezado: ya no se puede reenviar el aviso'],
    [
      'activity_gone',
      'dismissed',
      'La actividad se ha cancelado: ya no hace falta reenviar el aviso',
    ],
    [
      'plan_limit_reached',
      'dismissed',
      'No se ha reenviado: la gira no tiene cupo de WhatsApp disponible',
    ],
    [
      'tour_notifications_blocked',
      'dismissed',
      'No se ha reenviado: los avisos de la gira están en pausa',
    ],
    ['stale', 'rejected_stale', 'La actividad ha cambiado de hora: revísala en Giras'],
  ] as const)('al aprobar, close_reason %s (status %s) → «%s»', async (reason, status, text) => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(resend())
    routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
      jsonResponse(
        resend({
          status,
          close_reason: reason,
          outcome: 'stale',
          resolved_at: '2026-12-20T17:21:00Z',
        })
      )
    const { w } = await mountAt()
    await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(text)
  })

  it.each(['plan_limit_reached', 'tour_notifications_blocked'] as const)(
    'OK cerrado por %s con outcome executed: manda el motivo, no «Hecho»',
    async (reason) => {
      routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(resend())
      routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
        jsonResponse(
          resend({
            status: 'executed',
            close_reason: reason,
            outcome: 'executed',
            resolved_at: '2026-12-20T17:21:00Z',
            result: { reminders_sent: 0, reminders_reason: reason },
          })
        )
      const { w } = await mountAt()
      await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
      await flushPromises()
      const text = w.get('[data-testid="tm-action-link-result"]').text()
      expect(text).toMatch(/^No se ha reenviado: /)
    }
  )

  it.each(['executed', 'already_executed'] as const)(
    'outcome %s con reminders_sent 0 → «No se ha reenviado a nadie»',
    async (outcome) => {
      routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(resend())
      routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
        jsonResponse(
          resend({
            status: 'executed',
            outcome,
            resolved_at: '2026-12-20T17:21:00Z',
            result: { reminders_sent: 0, reminders_skipped_at_cap: 2 },
          })
        )
      const { w } = await mountAt()
      await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
      await flushPromises()
      expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(
        'No se ha reenviado a nadie'
      )
    }
  )

  it.each([
    ['plan_limit_unavailable', 'No se ha reenviado: la gira no tiene cupo de WhatsApp disponible'],
    ['tour_notifications_blocked', 'No se ha reenviado: los avisos de la gira están en pausa'],
  ] as const)('executed sin close_reason y reminders_reason %s → «%s»', async (reason, text) => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(resend())
    routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
      jsonResponse(
        resend({
          status: 'executed',
          outcome: 'executed',
          resolved_at: '2026-12-20T17:21:00Z',
          result: { reminders_sent: 0, reminders_reason: reason },
        })
      )
    const { w } = await mountAt()
    await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(text)
  })

  it.each(['dismissed', 'expired'] as const)(
    'sin close_reason (status %s): texto neutro, sin suponer el motivo',
    async (status) => {
      routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(resend())
      routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
        jsonResponse(resend({ status, outcome: 'stale', resolved_at: '2026-12-20T17:21:00Z' }))
      const { w } = await mountAt()
      await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
      await flushPromises()
      expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(
        'Esta acción ya no está pendiente'
      )
    }
  )

  it.each([
    ['executed', null, 'Ya se reenvió a las 18:21H'],
    ['dismissed', 'all_confirmed', 'Ya no hace falta: han confirmado todos'],
    ['expired', 'deadline_passed', 'La actividad ya ha empezado: ya no se puede reenviar el aviso'],
    ['expired', null, 'Esta acción ya no está pendiente'],
  ] as const)(
    'ya resuelta al abrir (%s, %s): «%s» y sin botón de aprobar',
    async (status, close_reason, text) => {
      routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
        jsonResponse(resend({ status, close_reason, resolved_at: '2026-12-20T17:21:00Z' }))
      const { w } = await mountAt()
      expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(text)
      expect(w.find('[data-testid="tm-action-link-approve-btn"]').exists()).toBe(false)
      expect(w.find('[data-testid="tm-action-link-review-btn"]').exists()).toBe(true)
    }
  )

  it('sin `type` en la respuesta: textos genéricos del lote', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(linkView({ status: 'dismissed', resolved_at: '2026-12-20T17:21:00Z' }))
    const { w } = await mountAt()
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(
      'Este cambio ya no está vigente, revísalo en la app'
    )
  })

  it('EN: textos traducidos', async () => {
    i18n.global.locale.value = 'en'
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(
        resend({
          status: 'expired',
          close_reason: 'deadline_passed',
          resolved_at: '2026-12-20T17:40:00Z',
        })
      )
    const { w } = await mountAt()
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(
      'The activity has already started: the notice can no longer be resent'
    )
  })

  it('EN: sin cupo, sin importes', async () => {
    i18n.global.locale.value = 'en'
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(
        resend({
          status: 'dismissed',
          close_reason: 'plan_limit_reached',
          resolved_at: '2026-12-20T17:40:00Z',
        })
      )
    const { w } = await mountAt()
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(
      'Not resent: the tour has no WhatsApp quota available'
    )
  })
})

describe('TmActionLinkView: cambio de vuelo (cirium_flight_notice, C4)', () => {
  const cirium = (overrides: Partial<TmLinkView> = {}) =>
    linkView({
      type: 'cirium_flight_notice',
      headline: 'Vuelo IB3100 retrasado 45 min',
      ...overrides,
    })

  it('pendiente: pregunta de aviso del vuelo y hora límite en la zona de la acción', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(cirium())
    const { w } = await mountAt()
    const card = w.get('[data-testid="tm-action-link-approve"]')
    expect(card.text()).toContain('¿Avisar ahora del cambio de vuelo en la gira Gira 2026?')
    expect(w.get('[data-testid="tm-action-link-headline"]').text()).toBe(
      'Vuelo IB3100 retrasado 45 min'
    )
    expect(w.get('[data-testid="tm-action-link-deadline"]').text()).toBe(
      'Si no contestas, se enviará solo a las 18:40H'
    )
    expect(card.text()).not.toMatch(/USD|\$/)
  })

  it('«OK, adelante» → «hecho»', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(cirium())
    routes[`/tm-actions/links/${TOKEN}/approve/`] = () =>
      jsonResponse(
        cirium({
          status: 'executed',
          outcome: 'executed',
          resolved_at: '2026-12-20T17:21:00Z',
          result: { notices_sent: 6, email_fallback: 0 },
        })
      )
    const { w } = await mountAt()
    await w.get('[data-testid="tm-action-link-approve-btn"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(
      'Hecho: el aviso del vuelo está en camino'
    )
  })

  it('compone el titular desde headline_parts en ES y EN (pendiente y resuelta)', async () => {
    const parts = { kind: 'early', flight_number: 'IB3100', delay_minutes: 0, shift_minutes: -20 }
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(cirium({ headline: 'Respaldo', headline_parts: parts }))
    let { w } = await mountAt()
    expect(w.get('[data-testid="tm-action-link-headline"]').text()).toBe(
      'Vuelo IB3100 adelantado 20 min'
    )
    w.unmount()

    i18n.global.locale.value = 'en'
    ;({ w } = await mountAt())
    expect(w.get('[data-testid="tm-action-link-headline"]').text()).toBe(
      'Flight IB3100 early by 20 min'
    )
    w.unmount()

    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(
        cirium({
          status: 'executed',
          resolved_at: '2026-12-20T17:21:00Z',
          headline_parts: { ...parts, kind: 'cancelled' },
        })
      )
    ;({ w } = await mountAt())
    expect(w.get('[data-testid="tm-action-link-result-headline"]').text()).toBe(
      'Gira 2026 · Flight IB3100 cancelled'
    )
  })

  it('headline_parts null: usa headline del backend', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(cirium({ headline_parts: null }))
    const { w } = await mountAt()
    expect(w.get('[data-testid="tm-action-link-headline"]').text()).toBe(
      'Vuelo IB3100 retrasado 45 min'
    )
  })

  it('el vuelo ya ha despegado', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(cirium({ status: 'dismissed', close_reason: 'flight_departed' }))
    const { w } = await mountAt()
    expect(w.get('[data-testid="tm-action-link-result"]').text()).toBe(
      'El vuelo ya ha despegado: ya no hace falta avisar'
    )
  })
})

describe('TmActionLinkView: revisar', () => {
  it('con sesión → setActiveTourByUuid y replace a Mi Gira → Avisos con la acción', async () => {
    login()
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(linkView({ purpose: 'review' }))
    const tours = useToursStore()
    const loadTours = vi.spyOn(tours, 'loadTours').mockResolvedValue()
    const setActive = vi.spyOn(tours, 'setActiveTourByUuid').mockReturnValue(true)

    const { replace, router } = await mountAt()

    expect(loadTours).toHaveBeenCalled()
    expect(setActive).toHaveBeenCalledWith('tour-1')
    expect(replace).toHaveBeenCalledWith('/tour?tab=notices&approval=act-1')
    expect(router.currentRoute.value.fullPath).toBe('/tour?tab=notices&approval=act-1')
    // `review` no pasa por la presencia aquí: la mantiene la hoja de Mi Gira (C3).
    expect(fetchFn.mock.calls.some(([u]) => String(u).includes('/presence/'))).toBe(false)
  })

  it('con review_path → fija la gira activa y navega a esa ruta', async () => {
    login()
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(
        linkView({
          purpose: 'review',
          type: 'resend_unconfirmed',
          review_path: '/events?activity=act-9',
        })
      )
    const tours = useToursStore()
    vi.spyOn(tours, 'loadTours').mockResolvedValue()
    const setActive = vi.spyOn(tours, 'setActiveTourByUuid').mockReturnValue(true)

    const { replace, router } = await mountAt()

    expect(setActive).toHaveBeenCalledWith('tour-1')
    expect(setActive.mock.invocationCallOrder[0]).toBeLessThan(replace.mock.invocationCallOrder[0])
    expect(replace).toHaveBeenCalledWith('/events?activity=act-9')
    expect(router.currentRoute.value.fullPath).toBe('/events?activity=act-9')
  })

  it('«Revisar en Giras» desde la tarjeta de aprobar también usa review_path', async () => {
    login()
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(linkView({ type: 'resend_unconfirmed', review_path: '/events?activity=act-9' }))
    const tours = useToursStore()
    vi.spyOn(tours, 'loadTours').mockResolvedValue()
    const setActive = vi.spyOn(tours, 'setActiveTourByUuid').mockReturnValue(true)
    const { w, replace } = await mountAt()
    await w.get('[data-testid="tm-action-link-review-btn"]').trigger('click')
    await flushPromises()
    expect(setActive).toHaveBeenCalledWith('tour-1')
    expect(replace).toHaveBeenCalledWith('/events?activity=act-9')
  })

  it.each([
    ['null', null],
    ['externa', 'https://evil.example/x'],
    ['protocol-relative', '//evil.example/x'],
    ['barra invertida', '/\\evil.example/x'],
    ['relativa', 'events?activity=1'],
  ])('review_path %s → la ruta de siempre', async (_label, review_path) => {
    login()
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(linkView({ purpose: 'review', review_path }))
    const tours = useToursStore()
    vi.spyOn(tours, 'loadTours').mockResolvedValue()
    vi.spyOn(tours, 'setActiveTourByUuid').mockReturnValue(true)
    const { replace } = await mountAt()
    expect(replace).toHaveBeenCalledWith('/tour?tab=notices&approval=act-1')
  })

  it('con sesión y la gira no está en las suyas → «Este enlace es de otra cuenta»', async () => {
    login()
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(linkView({ purpose: 'review' }))
    const tours = useToursStore()
    vi.spyOn(tours, 'loadTours').mockResolvedValue()
    vi.spyOn(tours, 'setActiveTourByUuid').mockReturnValue(false)

    const { w, replace } = await mountAt()

    expect(w.get('[data-testid="tm-action-link-other-account"]').text()).toContain(
      'Este enlace es de otra cuenta. Entra con la cuenta que recibió el mensaje.'
    )
    expect(replace).not.toHaveBeenCalled()
  })

  it('sin sesión → guarda la vuelta y va a /login', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      jsonResponse(linkView({ purpose: 'review' }))
    const { replace } = await mountAt()

    expect(replace).toHaveBeenCalledWith('/login')
    const saved = JSON.parse(localStorage.getItem(POST_LOGIN_REDIRECT_KEY) ?? 'null')
    expect(saved.path).toBe(`/tours/acciones/${TOKEN}`)
  })
})

describe('TmActionLinkView: errores', () => {
  it.each([
    [404, 'link_invalid'],
    [410, 'link_expired'],
  ])('%i %s → «Este enlace ya no es válido» con botón al inicio', async (status, code) => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => coded(status, code)
    const { w, replace } = await mountAt()
    const box = w.get('[data-testid="tm-action-link-invalid"]')
    expect(box.text()).toContain('Este enlace ya no es válido')
    expect(w.text()).not.toContain('link_')
    await box.get('button').trigger('click')
    expect(replace).toHaveBeenCalledWith('/home')
  })

  it('500 → texto propio (no el del backend) y «Reintentar» vuelve a abrir', async () => {
    let n = 0
    routes[`/tm-actions/links/${TOKEN}/open/`] = () =>
      n++ === 0 ? jsonResponse({ detail: 'Server exploded' }, 500) : jsonResponse(linkView())
    const { w } = await mountAt()
    const box = w.get('[data-testid="tm-action-link-error"]')
    expect(box.text()).toContain('No hemos podido abrir el enlace')
    expect(w.text()).not.toContain('Server exploded')
    await box.get('button').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="tm-action-link-approve"]').exists()).toBe(true)
  })

  it('429 → common.tooManyRequests', async () => {
    routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse({ detail: 'Throttled' }, 429)
    const { w } = await mountAt()
    expect(w.get('[data-testid="tm-action-link-error"]').text()).toContain(
      'Has hecho demasiadas solicitudes'
    )
  })

  it('EN: textos traducidos', async () => {
    i18n.global.locale.value = 'en'
    try {
      routes[`/tm-actions/links/${TOKEN}/open/`] = () => jsonResponse(linkView())
      const { w } = await mountAt()
      expect(w.text()).toContain('Send the notices of Gira 2026 to your team now?')
      expect(w.text()).toContain('OK, go ahead')
      expect(w.text()).toContain('Review in Giras')
    } finally {
      i18n.global.locale.value = 'es'
    }
  })
})
