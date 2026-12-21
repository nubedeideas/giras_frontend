import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RouterLinkStub, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch, stubMatchMedia } from '@/test/reminders'
import { ciriumActionDetail, tmActionDetail, tmError } from '@/test/tmActions'
import type { TmActionDetail } from '@/composables/useTmActions'
import { useTmActionsStore } from '@/stores/tmActions'
import TmActionSheet from './TmActionSheet.vue'

// Hoja del lote (spec 2026-12-19-conector §7.3, C3). Horas en la zona de la acción
// (Europe/Madrid, UTC+1 en diciembre), no en la del runner.

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})

enableAutoUnmount(afterEach)

interface Setup {
  details?: TmActionDetail[]
  approve?: () => Response
  presence?: Record<string, unknown>
}

/** fetch por URL: cada GET del detalle saca el siguiente de `details` (se queda en el último). */
function setup({ details = [tmActionDetail()], approve, presence }: Setup = {}) {
  let i = 0
  return stubFetch((url, init) => {
    const path = url.pathname
    if (path.endsWith('/presence/')) {
      return jsonResponse(
        presence ?? {
          status: 'pending',
          deadline_at: '2099-12-11T17:40:00Z',
          hard_deadline_at: '2099-12-12T12:45:00Z',
          paused: false,
          heartbeat_seconds: 60,
        }
      )
    }
    if (path.endsWith('/approve/') && approve) return approve()
    if (path === '/api/tm-actions/TA1/' && (!init?.method || init.method === 'GET')) {
      const d = details[Math.min(i, details.length - 1)]
      i++
      return jsonResponse(d)
    }
    if (path === '/api/tm-actions/') {
      return jsonResponse({ count: 0, next: null, previous: null, results: [] })
    }
    return jsonResponse({ count: 0, next: null, previous: null, results: [] })
  })
}

function calls(fn: ReturnType<typeof setup>, suffix: string) {
  return fn.mock.calls.filter(([u]) => new URL(String(u)).pathname.endsWith(suffix))
}

function presenceStates(fn: ReturnType<typeof setup>) {
  return calls(fn, '/presence/').map(([, init]) => JSON.parse(String(init?.body)).state as string)
}

async function mountSheet(props: Record<string, unknown> = {}) {
  const w = mount(TmActionSheet, {
    props: { show: true, actionUuid: 'TA1', tourUuid: 'T1', ...props },
    global: {
      plugins: [i18n],
      stubs: { ChangeNoticeSheet: true, NoticeSheet: true, RouterLink: RouterLinkStub },
    },
    attachTo: document.body,
  })
  await flushPromises()
  return w
}

describe('TmActionSheet', () => {
  it('pendiente: titular, cuenta atrás en la zona de la acción y resumen del lote', async () => {
    setup()
    const w = await mountSheet()
    expect(w.get('[data-test="tm-sheet-headline"]').text()).toBe('1 cambio · 2 avisos')
    expect(w.get('[data-test="tm-sheet-countdown"]').text()).toBe(
      'Si no haces nada, se enviará solo a las 18:40H'
    )
    const changes = w.get('[data-test="tm-sheet-changes"]').text()
    expect(changes).toContain('Traslado al recinto')
    expect(changes).toContain('Antes: 12/12 a las 15:00 · Hotel Arts')
    const notices = w.get('[data-test="tm-sheet-notices"]').text()
    expect(notices).toContain('2 avisos de cambio · se enviarán en 1 WhatsApp y 1 email')
    expect(notices).toContain('Luis')
    expect(notices).toContain('Marta')
    expect(notices).toContain('(Añadido)')
    expect(w.get('[data-test="tm-sheet-excluded"]').text()).toContain('Pablo')
    expect(w.get('[data-test="tm-sheet-reminders-now"]').text()).toContain('Prueba de sonido')
    const moved = w.get('[data-test="tm-sheet-reminders-moved"]').text()
    expect(moved).toContain('13:00H')
    expect(moved).toContain('14:00H')
    expect(w.get('[data-test="tm-sheet-how-to-skip"]').text()).toContain('antes de las 18:40H')
    expect(w.getComponent(RouterLinkStub).props('to')).toEqual({
      path: '/events',
      query: { activity: 'A1' },
    })
    // No hay botón de rechazar.
    expect(w.text()).not.toContain('Rechazar')
  })

  it('presencia: open al abrir, la pausa se refleja y closed al cerrar la hoja', async () => {
    const fn = setup({
      presence: {
        status: 'pending',
        deadline_at: '2099-12-11T17:40:00Z',
        hard_deadline_at: '2099-12-12T12:45:00Z',
        paused: true,
        heartbeat_seconds: 60,
      },
    })
    const w = await mountSheet()
    expect(presenceStates(fn)).toEqual(['open'])
    expect(w.get('[data-test="tm-sheet-countdown"]').text()).toBe(
      'En pausa mientras lo revisas · como tarde a las 13:45H'
    )
    await w.setProps({ show: false })
    await flushPromises()
    expect(presenceStates(fn)).toEqual(['open', 'closed'])
    const closed = calls(fn, '/presence/')[1][1]
    expect(closed?.keepalive).toBe(true)
  })

  it('sin ejecución automática no abre presencia', async () => {
    const fn = setup({ details: [tmActionDetail({ auto_execute: false })] })
    await mountSheet()
    expect(presenceStates(fn)).toEqual([])
  })

  it('«Enviar ahora» manda la versión y enseña el estado aprobado', async () => {
    const approved = tmActionDetail({
      status: 'executed',
      resolved_via: 'app',
      resolved_at: '2099-12-11T17:22:00Z',
    })
    const fn = setup({ approve: () => jsonResponse(approved) })
    const w = await mountSheet()
    await w.get('[data-test="tm-sheet-approve"]').trigger('click')
    await flushPromises()
    const [, init] = calls(fn, '/approve/')[0]
    expect(JSON.parse(String(init?.body))).toEqual({ version: 'v1' })
    expect(w.get('[data-test="tm-sheet-status"]').text()).toBe('Aprobado en la app a las 18:22H')
    expect(w.find('[data-test="tm-sheet-approve"]').exists()).toBe(false)
    expect(w.find('[data-test="tm-sheet-countdown"]').exists()).toBe(false)
  })

  it('cifras en una sola unidad: el número es `counts.notices` y el desglose son mensajes', async () => {
    const d = tmActionDetail({ counts: { changes: 1, notices: 7 } })
    d.summary.notices = { count: 5, by_channel: { whatsapp: 4, email: 1, in_app: 0 } }
    setup({ details: [d] })
    const w = await mountSheet()
    expect(w.get('[data-test="tm-sheet-notices"]').text()).toContain(
      '7 avisos de cambio · se enviarán en 4 WhatsApp y 1 email'
    )
  })

  it('cambiar de gira con «Enviar ahora» en curso: la respuesta no entra en la nueva', async () => {
    const approved = tmActionDetail({ status: 'executed', resolved_via: 'app' })
    let resolve: (r: Response) => void = () => undefined
    const fn = setup()
    const base = fn.getMockImplementation()!
    fn.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/approve/')) {
        return new Promise<Response>((r) => {
          resolve = r
        })
      }
      return base(input, init)
    })
    const store = useTmActionsStore()
    store.reset('T1')
    const w = await mountSheet()
    await w.get('[data-test="tm-sheet-approve"]').trigger('click')
    await flushPromises()
    // Cambio de gira con el envío en vuelo.
    store.reset('T2')
    await w.setProps({ tourUuid: 'T2' })
    resolve(jsonResponse(approved))
    await flushPromises()
    expect(store.tourUuid).toBe('T2')
    expect(store.details.has('TA1')).toBe(false)
    expect(store.items).toEqual([])
  })

  it('409 action_stale: mensaje i18n y recarga el detalle con la versión nueva', async () => {
    const fn = setup({
      details: [tmActionDetail(), tmActionDetail({ version: 'v2', headline: '2 cambios · 3 avisos' })],
      approve: () => jsonResponse(tmError(409, { code: ['action_stale'] }), 409),
    })
    const w = await mountSheet()
    await w.get('[data-test="tm-sheet-approve"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="tm-sheet-action-error"]').text()).toBe(
      'El lote ha cambiado. Revisa el resumen actualizado.'
    )
    expect(w.get('[data-test="tm-sheet-headline"]').text()).toBe('2 cambios · 3 avisos')
    expect(calls(fn, '/api/tm-actions/TA1/').length).toBeGreaterThanOrEqual(2)
    expect(w.text()).not.toContain('action_stale')
  })

  it('409 action_not_pending con close_reason: el motivo, no el código', async () => {
    setup({
      details: [
        tmActionDetail(),
        tmActionDetail({ status: 'dismissed', close_reason: 'plan_limit_reached' }),
      ],
      approve: () =>
        jsonResponse(
          tmError(409, {
            code: ['action_not_pending'],
            status: ['dismissed'],
            close_reason: ['plan_limit_reached'],
          }),
          409
        ),
    })
    const w = await mountSheet()
    await w.get('[data-test="tm-sheet-approve"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="tm-sheet-action-error"]').text()).toBe(
      'No se ha enviado: la gira no tiene cupo de WhatsApp disponible'
    )
    expect(w.find('[data-test="tm-sheet-approve"]').exists()).toBe(false)
    expect(w.text()).not.toContain('action_not_pending')
  })

  it.each([
    [
      { status: 'executed', resolved_via: 'whatsapp', resolved_at: '2099-12-11T17:22:00Z' },
      'Aprobado por WhatsApp a las 18:22H',
    ],
    [
      { status: 'auto_executed', resolved_via: 'auto', resolved_at: '2099-12-11T17:40:00Z' },
      'Enviado solo a la hora límite (18:40H)',
    ],
    [{ status: 'superseded' }, 'Sustituido por un aviso más reciente'],
    [{ status: 'rejected_stale' }, 'Ya no vigente'],
  ] as const)('resuelta %o', async (overrides, text) => {
    setup({
      details: [
        tmActionDetail({
          ...(overrides as Partial<TmActionDetail>),
          result: { notices_sent: 6, notices_failed: 1 },
        }),
      ],
    })
    const w = await mountSheet()
    expect(w.get('[data-test="tm-sheet-status"]').text()).toBe(text)
    expect(w.get('[data-test="tm-sheet-result"]').text()).toBe('6 avisos enviados · 1 sin entregar')
    expect(w.find('[data-test="tm-sheet-approve"]').exists()).toBe(false)
  })

  it('sustituida: «Ver el aviso más reciente» abre `superseded_by`', async () => {
    const fn = stubFetch((url) => {
      if (url.pathname === '/api/tm-actions/TA1/') {
        return jsonResponse(tmActionDetail({ status: 'superseded', superseded_by: 'TA2' }))
      }
      if (url.pathname === '/api/tm-actions/TA2/') {
        return jsonResponse(tmActionDetail({ uuid: 'TA2', headline: '3 cambios · 9 avisos' }))
      }
      return jsonResponse({ status: 'pending', deadline_at: null, hard_deadline_at: null, paused: false, heartbeat_seconds: 60 })
    })
    const w = await mountSheet()
    expect(w.get('[data-test="tm-sheet-status"]').text()).toBe('Sustituido por un aviso más reciente')
    await w.get('[data-test="tm-sheet-newer"]').trigger('click')
    await flushPromises()
    expect(fn.mock.calls.some(([u]) => String(u).includes('/tm-actions/TA2/'))).toBe(true)
    expect(w.get('[data-test="tm-sheet-headline"]').text()).toBe('3 cambios · 9 avisos')
  })

  it('sustituida sin `superseded_by`: sin enlace', async () => {
    setup({ details: [tmActionDetail({ status: 'superseded', superseded_by: null })] })
    const w = await mountSheet()
    expect(w.find('[data-test="tm-sheet-newer"]').exists()).toBe(false)
  })

  it('«Ver y editar destinatarios» abre la hoja del cambio y al cerrarla recarga el detalle', async () => {
    const fn = setup()
    const w = await mountSheet()
    await w.get('[data-test="tm-sheet-edit-recipients"]').trigger('click')
    const inner = w.findComponent({ name: 'ChangeNoticeSheet' })
    expect(inner.props('show')).toBe(true)
    expect(inner.props('changeUuid')).toBe('C1')
    const before = calls(fn, '/api/tm-actions/TA1/').length
    inner.vm.$emit('close')
    await flushPromises()
    expect(calls(fn, '/api/tm-actions/TA1/').length).toBe(before + 1)
    expect(w.findComponent({ name: 'ChangeNoticeSheet' }).props('show')).toBe(false)
  })

  it('error al cargar: texto i18n y reintentar', async () => {
    stubFetch((url) =>
      url.pathname === '/api/tm-actions/TA1/'
        ? jsonResponse({ detail: 'Not found.' }, 404)
        : jsonResponse({})
    )
    const w = await mountSheet()
    expect(w.get('[data-test="tm-sheet-error"]').text()).toBe('Esta acción ya no existe.')
    expect(w.find('[data-test="tm-sheet-retry"]').exists()).toBe(true)
  })

  // ─── C4: cambio de vuelo de Cirium ─────────────────────────────────────────

  describe('cirium_flight_notice', () => {
    it('pinta el vuelo, el tipo de cambio, la nueva salida en Madrid y las personas por canal', async () => {
      setup({
        details: [ciriumActionDetail()],
        presence: {
          status: 'pending',
          deadline_at: '2099-12-12T09:55:00Z',
          hard_deadline_at: '2099-12-12T10:00:00Z',
          paused: false,
          heartbeat_seconds: 60,
        },
      })
      const w = await mountSheet()
      const block = w.get('[data-test="tm-sheet-cirium"]')
      expect(block.get('[data-test="tm-sheet-cirium-flight"]').text()).toBe(
        'Cambio en el vuelo IB3100 · MAD→BCN'
      )
      const kind = block.get('[data-test="tm-sheet-cirium-kind"]')
      expect(kind.text()).toBe('Retrasado')
      expect(kind.attributes('data-status')).toBe('pending')
      // 10:15Z → 11:15H en Europe/Madrid, aunque el runner vaya en UTC.
      expect(block.get('[data-test="tm-sheet-cirium-departure"]').text()).toContain('11:15H')
      expect(block.get('[data-test="tm-sheet-cirium-people"]').text()).toBe(
        'Avisará a 6 personas por WhatsApp'
      )
      expect(block.find('[data-test="tm-sheet-cirium-no-quota"]').exists()).toBe(false)
      expect(w.get('[data-test="tm-sheet-countdown"]').text()).toBe(
        'Si no haces nada, se enviará solo a las 10:55H'
      )
      expect(block.get('[data-test="tm-sheet-cirium-skip"]').text()).toContain('10:55H')
      // Sin el «deshaz el cambio en la actividad» del lote, ni importes.
      expect(w.find('[data-test="tm-sheet-how-to-skip"]').exists()).toBe(false)
      expect(w.text()).not.toMatch(/USD|\$/)
      expect(w.get('[data-test="tm-sheet-approve"]').text()).toBe('OK, adelante')
    })

    it('cancelado: badge de peligro, sin nueva salida; sin cupo enseña la nota de email', async () => {
      const d = ciriumActionDetail()
      d.summary = {
        ...d.summary,
        kind: 'cancelled',
        expected_departure: null,
        email_fallback_expected: true,
        by_channel: { email: 6 },
      }
      setup({ details: [d] })
      const w = await mountSheet()
      expect(w.get('[data-test="tm-sheet-cirium-kind"]').attributes('data-status')).toBe('failed')
      expect(w.find('[data-test="tm-sheet-cirium-departure"]').exists()).toBe(false)
      expect(w.get('[data-test="tm-sheet-cirium-no-quota"]').text()).toBe(
        'Sin cupo de WhatsApp: el aviso saldrá por email'
      )
      expect(w.get('[data-test="tm-sheet-cirium-people"]').text()).toBe(
        'Avisará a 6 personas por email'
      )
    })

    it('titular compuesto en el idioma de la app desde summary; headline solo como fallback', async () => {
      setup({ details: [ciriumActionDetail({ headline: 'Titular del backend' })] })
      const w = await mountSheet()
      expect(w.get('[data-test="tm-sheet-headline"]').text()).toBe('Vuelo IB3100 retrasado 45 min')
      i18n.global.locale.value = 'en'
      await flushPromises()
      expect(w.get('[data-test="tm-sheet-headline"]').text()).toBe('Flight IB3100 delayed 45 min')
      expect(w.get('[data-test="tm-sheet-cirium-people"]').text()).toBe(
        'Will notify 6 people by WhatsApp'
      )
      i18n.global.locale.value = 'es'
    })

    it('kind desconocido: el headline del backend', async () => {
      const d = ciriumActionDetail({ headline: 'Vuelo IB3100 con cambios' })
      d.summary = { ...d.summary, kind: 'gate_change' }
      setup({ details: [d] })
      const w = await mountSheet()
      expect(w.get('[data-test="tm-sheet-headline"]').text()).toBe('Vuelo IB3100 con cambios')
    })

    it('«OK, adelante» manda la versión', async () => {
      const done = ciriumActionDetail({
        status: 'executed',
        resolved_via: 'app',
        resolved_at: '2099-12-12T09:40:00Z',
        result: { notices_sent: 6, email_fallback: 1 },
      })
      const fn = setup({ details: [ciriumActionDetail()], approve: () => jsonResponse(done) })
      const w = await mountSheet()
      await w.get('[data-test="tm-sheet-approve"]').trigger('click')
      await flushPromises()
      expect(JSON.parse(String(calls(fn, '/approve/')[0][1]?.body))).toEqual({ version: 'cv1' })
      expect(w.get('[data-test="tm-sheet-status"]').text()).toBe('Aprobado en la app a las 10:40H')
      expect(w.get('[data-test="tm-sheet-result"]').text()).toBe(
        'Avisadas 6 personas del vuelo · 1 por email'
      )
      expect(w.get('[data-test="tm-sheet-cirium-people"]').text()).toBe(
        '6 personas del vuelo por WhatsApp'
      )
      expect(w.find('[data-test="tm-sheet-cirium-edit"]').exists()).toBe(false)
    })

    it('«Editar el aviso» abre NoticeSheet con el borrador y la presencia sigue activa', async () => {
      const fn = setup({ details: [ciriumActionDetail()] })
      const w = await mountSheet()
      expect(presenceStates(fn)).toEqual(['open'])
      await w.get('[data-test="tm-sheet-cirium-edit"]').trigger('click')
      await flushPromises()
      const inner = w.findComponent({ name: 'NoticeSheet' })
      expect(inner.props('show')).toBe(true)
      expect(inner.props('noticeUuid')).toBe('N1')
      expect(inner.props('externalPresence')).toBe(true)
      // Con el aviso encima, la hoja de la acción sigue montada y no manda `closed`.
      expect(presenceStates(fn)).toEqual(['open'])
      const before = calls(fn, '/api/tm-actions/TA1/').length
      inner.vm.$emit('close')
      await flushPromises()
      expect(w.findComponent({ name: 'NoticeSheet' }).props('show')).toBe(false)
      expect(calls(fn, '/api/tm-actions/TA1/').length).toBe(before + 1)
      expect(presenceStates(fn)).toEqual(['open'])
    })

    it('cerrada por descartar el aviso en la app: el motivo propio', async () => {
      setup({
        details: [
          ciriumActionDetail({
            status: 'dismissed',
            resolved_at: '2099-12-12T09:40:00Z',
            close_reason: 'notice_discarded',
          }),
        ],
      })
      const w = await mountSheet()
      expect(w.get('[data-test="tm-sheet-status"]').text()).toBe('Descartaste este aviso en la app')
    })
  })
})
