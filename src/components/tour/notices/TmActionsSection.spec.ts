import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch, stubMatchMedia } from '@/test/reminders'
import { tmAction, tmPage } from '@/test/tmActions'
import type { TmAction } from '@/composables/useTmActions'
import { TM_ACTIONS_POLL_MS } from '@/stores/tmActions'
import TmActionsSection from './TmActionsSection.vue'

// Historial «Acciones por WhatsApp» de la pestaña Avisos (spec 2026-12-19-conector §7.3, C3).

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.useRealTimers()
})

function setup(list: TmAction[] | (() => Response)) {
  return stubFetch((url) => {
    if (url.pathname === '/api/tm-actions/') {
      return typeof list === 'function' ? list() : jsonResponse(tmPage(list))
    }
    return jsonResponse({})
  })
}

function listCalls(fn: ReturnType<typeof setup>) {
  return fn.mock.calls.filter(([u]) => new URL(String(u)).pathname === '/api/tm-actions/')
}

async function mountSection(props: Record<string, unknown> = {}) {
  const w = mount(TmActionsSection, {
    props: { tourUuid: 'T1', ...props },
    global: { plugins: [i18n], stubs: { TmActionSheet: true } },
  })
  await flushPromises()
  return w
}

const executed = tmAction({
  uuid: 'TA0',
  status: 'executed',
  resolved_via: 'whatsapp',
  resolved_at: '2099-12-10T17:22:00Z',
  headline: '2 cambios · 5 avisos',
})

describe('TmActionsSection', () => {
  it('pendiente arriba con su hora límite; historial con estado, vía y hora', async () => {
    const fn = setup([tmAction(), executed])
    const w = await mountSection()
    expect(new URL(String(listCalls(fn)[0][0])).searchParams.get('tour')).toBe('T1')
    const pending = w.get('[data-test="tm-action-pending"]')
    expect(pending.text()).toContain('1 cambio · 2 avisos')
    expect(pending.text()).toContain('Pendiente')
    expect(w.get('[data-test="tm-action-pending-countdown"]').text()).toBe(
      'Si no haces nada, se enviará solo a las 18:40H'
    )
    const rows = w.findAll('[data-test="tm-action-row"]')
    expect(rows).toHaveLength(1)
    expect(rows[0].text()).toContain('2 cambios · 5 avisos')
    expect(rows[0].text()).toContain('Aprobado')
    expect(rows[0].text()).toContain('Por WhatsApp')
    expect(rows[0].get('[data-test="tm-action-row-time"]').text()).toContain('18:22H')
    expect(rows[0].find('[data-status="sent"]').exists()).toBe(true)
  })

  it('historial: un cierre con motivo enseña el motivo, no «Resuelto en la app»', async () => {
    setup([
      tmAction({ uuid: 'TA5', status: 'dismissed', close_reason: 'approver_lost' }),
      tmAction({ uuid: 'TA6', status: 'dismissed', close_reason: 'no_recipient' }),
    ])
    const w = await mountSection()
    const rows = w.findAll('[data-test="tm-action-row"]')
    expect(rows[0].text()).toContain('Quien aprobaba ya no es TM de la gira')
    expect(rows[1].text()).toContain('Quien debía aprobarlo ya no es TM; se pedirá al aprobador actual')
  })

  it('titular de Cirium desde headline_parts en ES y EN; headline si es null (C4)', async () => {
    const parts = { kind: 'delay', flight_number: 'IB3100', delay_minutes: 45, shift_minutes: 45 }
    const list = [
      tmAction({
        uuid: 'TC1',
        type: 'cirium_flight_notice',
        headline: 'Vuelo IB3100 retrasado 45 min',
        headline_parts: parts,
      }),
      tmAction({
        uuid: 'TC2',
        type: 'cirium_flight_notice',
        status: 'executed',
        resolved_at: '2099-12-10T17:22:00Z',
        headline: 'Respaldo',
        headline_parts: { ...parts, kind: 'diverted', flight_number: '' },
      }),
      { ...executed, headline_parts: null },
    ]
    setup(list)
    let w = await mountSection()
    expect(w.get('[data-test="tm-action-pending"]').text()).toContain(
      'Vuelo IB3100 retrasado 45 min'
    )
    let rows = w.findAll('[data-test="tm-action-row"]')
    expect(rows[0].text()).toContain('Vuelo sin número desviado')
    expect(rows[1].text()).toContain('2 cambios · 5 avisos')
    w.unmount()

    i18n.global.locale.value = 'en'
    w = await mountSection()
    expect(w.get('[data-test="tm-action-pending"]').text()).toContain(
      'Flight IB3100 delayed 45 min'
    )
    rows = w.findAll('[data-test="tm-action-row"]')
    expect(rows[0].text()).toContain('Flight no number diverted')
    expect(rows[1].text()).toContain('2 cambios · 5 avisos')
  })

  it('al pulsar una fila abre la hoja con esa acción', async () => {
    setup([tmAction(), executed])
    const w = await mountSection()
    await w.get('[data-test="tm-action-row"]').trigger('click')
    const sheet = w.findComponent({ name: 'TmActionSheet' })
    expect(sheet.props('show')).toBe(true)
    expect(sheet.props('actionUuid')).toBe('TA0')
  })

  it('sin acciones y fuera del modo aprobación: no se ve', async () => {
    setup([])
    const w = await mountSection()
    expect(w.find('[data-test="tm-actions-section"]').exists()).toBe(false)
  })

  it('en modo aprobación sin acciones: vacío visible', async () => {
    setup([])
    const w = await mountSection({ approvalMode: true })
    expect(w.get('[data-test="tm-actions-empty"]').text()).toBe('Aún no hay acciones por WhatsApp')
  })

  it('error de carga: texto i18n y reintentar', async () => {
    const fn = setup(() => jsonResponse({ detail: 'Server Error' }, 500))
    const w = await mountSection({ approvalMode: true })
    expect(w.get('[data-test="tm-actions-error"]').text()).toContain(
      'No se han podido cargar las acciones por WhatsApp.'
    )
    await w.get('[data-test="tm-actions-retry"]').trigger('click')
    await flushPromises()
    expect(listCalls(fn)).toHaveLength(2)
  })

  it('403 tm_only: la sección no se ve', async () => {
    setup(() =>
      jsonResponse(
        { success: false, error: { message: 'x', status_code: 403, details: { code: ['tm_only'] } } },
        403
      )
    )
    const w = await mountSection({ approvalMode: true })
    expect(w.find('[data-test="tm-actions-section"]').exists()).toBe(false)
  })

  it('enlace profundo: abre la hoja aunque no haya lista y avisa de que lo ha consumido', async () => {
    setup([])
    const w = await mountSection({ initialApproval: 'TA9' })
    expect(w.findComponent({ name: 'TmActionSheet' }).props('actionUuid')).toBe('TA9')
    expect(w.emitted('initial-consumed')).toHaveLength(1)
  })

  it('sondeo de 30 s solo con una pendiente', async () => {
    vi.useFakeTimers()
    const fn = setup([tmAction()])
    await mountSection()
    expect(listCalls(fn)).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(TM_ACTIONS_POLL_MS)
    expect(listCalls(fn)).toHaveLength(2)
  })

  it('sin pendiente no hay sondeo', async () => {
    vi.useFakeTimers()
    const fn = setup([executed])
    await mountSection()
    await vi.advanceTimersByTimeAsync(TM_ACTIONS_POLL_MS * 2)
    expect(listCalls(fn)).toHaveLength(1)
  })

  it('cambio de gira: no pinta la respuesta atrasada de la anterior', async () => {
    let resolveFirst: (r: Response) => void = () => undefined
    const fn = stubFetch((url) => {
      if (url.searchParams.get('tour') === 'T1') {
        return new Promise<Response>((r) => {
          resolveFirst = r
        }) as unknown as Response
      }
      return jsonResponse(tmPage([]))
    })
    const w = mount(TmActionsSection, {
      props: { tourUuid: 'T1' },
      global: { plugins: [i18n], stubs: { TmActionSheet: true } },
    })
    await flushPromises()
    await w.setProps({ tourUuid: 'T2' })
    await flushPromises()
    resolveFirst(jsonResponse(tmPage([tmAction()])))
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(2)
    expect(w.find('[data-test="tm-action-pending"]').exists()).toBe(false)
  })
})
