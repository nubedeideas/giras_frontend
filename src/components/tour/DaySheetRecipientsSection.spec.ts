import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import es from '@/i18n/es'
import { jsonResponse } from '@/test/http'
import { recipientRow, recipientsPayload } from '@/test/daySheetRecipients'
import type { DaySheetRecipients } from '@/composables/useDaySheetRecipients'
import DaySheetRecipientsSection from './DaySheetRecipientsSection.vue'

const R = es.tourHub.crew.daySheetRecipients

type Handler = (path: string, init?: RequestInit) => Response | Promise<Response>

function stub(handler: Handler) {
  const fn = vi.fn<typeof fetch>(async (input, init) =>
    handler(new URL(String(input)).pathname, init)
  )
  vi.stubGlobal('fetch', fn)
  return fn
}

/** GET fijo y PUT que devuelve el payload con la selección enviada. */
function stubApi(payload: DaySheetRecipients, putStatus: number[] = []) {
  const puts: unknown[] = []
  const fn = stub((_path, init) => {
    if (init?.method === 'PUT') {
      const body = JSON.parse(String(init.body)) as {
        contact_uuids: string[]
        whatsapp_enabled: boolean
      }
      puts.push(body)
      const status = putStatus.shift() ?? 200
      if (status !== 200) {
        // Forma real del backend (`_crew_error`, cbbe04a): 400 plano con `code`.
        return status === 400
          ? jsonResponse(
              {
                code: 'contact_not_in_tour',
                detail: 'Algún contacto no está en la gira.',
                contact_uuids: body.contact_uuids,
              },
              400
            )
          : jsonResponse({ success: false, error: { message: 'x', status_code: status } }, status)
      }
      return jsonResponse({
        ...payload,
        results: payload.results.map((r) => ({
          ...r,
          selected: body.contact_uuids.includes(r.contact.uuid),
        })),
        channels: { ...payload.channels, whatsapp_enabled: body.whatsapp_enabled },
      })
    }
    return jsonResponse(payload)
  })
  return { fn, puts }
}

function mountSection(props: Partial<{ tourUuid: string; refreshKey: number; canImport: boolean }> = {}) {
  return mount(DaySheetRecipientsSection, {
    props: { tourUuid: 'T1', ...props },
    global: { plugins: [i18n] },
  })
}

type W = ReturnType<typeof mountSection>

const rowsOf = (w: W) => w.findAll('[data-testid="dsr-row"]')
const checks = (w: W) => w.findAll<HTMLInputElement>('[data-testid="dsr-check"]')
const checked = (w: W) => checks(w).map((c) => c.element.checked)
const saveBtn = (w: W) => w.get('[data-testid="dsr-save"]')

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('DaySheetRecipientsSection', () => {
  it('pinta la lista con Equipo, notas de cada fila y avisos de los elegidos bloqueados', async () => {
    stubApi(
      recipientsPayload({
        results: [
          recipientRow('a', { in_team: true, selected: true, will_receive: true }),
          recipientRow('b', {}, { has_email: false }),
          recipientRow('c', {}, { has_phone: false }),
          recipientRow('d', {}, { has_phone: false, has_email: false }),
          recipientRow('e', {
            selected: true,
            link_state: 'revoked',
            blocked_reason: 'link_revoked',
          }),
          recipientRow('f', { selected: true, in_tour: false, will_receive: true }),
        ],
      })
    )
    const w = mountSection()
    await flushPromises()
    const rows = rowsOf(w)
    expect(rows).toHaveLength(6)
    expect(rows[0].find('[data-testid="dsr-team"]').text()).toBe(R.team)
    expect(rows[1].find('[data-testid="dsr-team"]').exists()).toBe(false)
    expect(rows[1].get('[data-testid="dsr-contact-note"]').text()).toBe(R.noEmail)
    expect(rows[2].get('[data-testid="dsr-contact-note"]').text()).toBe(R.noPhone)
    expect(rows[3].get('[data-testid="dsr-contact-note"]').text()).toBe(R.noContact)
    // Sin teléfono ni email y sin marcar: casilla desactivada.
    expect(checks(w)[3].attributes('disabled')).toBeDefined()
    // Elegido con el enlace revocado: aviso con badge failed.
    const blocked = rows[4].get('[data-testid="dsr-blocked"]')
    expect(blocked.find('[data-status="failed"]').text()).toBe(R.wontReceive)
    expect(blocked.text()).toContain(R.blocked.link_revoked)
    // Fuera de la gira pero elegido: se puede desmarcar y lo dice.
    expect(rows[5].get('[data-testid="dsr-not-in-tour"]').text()).toBe(R.notInTour)
    expect(checks(w)[5].attributes('disabled')).toBeUndefined()
    expect(checks(w)[0].attributes('aria-label')).toBe('Enviar el day sheet a Persona a')
    expect(w.get('[data-testid="dsr-admins-note"]').text()).toBe(R.admins.email)
    expect(w.text()).not.toContain('link_revoked')
  })

  it('cada elegido muestra sus canales; sin ninguno, aviso de que no recibirá nada', async () => {
    stubApi(
      recipientsPayload({
        channels: { whatsapp_enabled: true, whatsapp_ready: false },
        results: [
          recipientRow('a', { selected: true, will_receive: true, channels: ['email'] }),
          // Solo teléfono y plantilla sin SID: el backend da channels=[] y will_receive=false.
          recipientRow('b', { selected: true, channels: [] }, { has_email: false }),
          recipientRow('c', { channels: ['email'] }),
        ],
      })
    )
    const w = mountSection()
    await flushPromises()
    const rows = rowsOf(w)
    expect(rows[0].get('[data-testid="dsr-channels"]').text()).toBe(R.receivesBy.email)
    expect(rows[0].find('[data-testid="dsr-blocked"]').exists()).toBe(false)
    const none = rows[1].get('[data-testid="dsr-blocked"]')
    expect(none.find('[data-status="failed"]').text()).toBe(R.wontReceive)
    expect(none.text()).toContain(R.noChannels)
    expect(rows[1].find('[data-testid="dsr-channels"]').exists()).toBe(false)
    // No elegido: ni canales ni aviso.
    expect(rows[2].find('[data-testid="dsr-channels"]').exists()).toBe(false)
    expect(rows[2].find('[data-testid="dsr-blocked"]').exists()).toBe(false)
    // La estimación no lo cuenta: 1 email (a) + 1 del admin, 0 WhatsApp.
    expect(w.get('[data-testid="dsr-estimate-body"]').text()).toContain(
      'Cada noche: 2 emails y 0 WhatsApp.'
    )
  })

  it('elegido cuyo email ya recibe un admin sin ficha: lo explica, sin aviso de que no recibirá', async () => {
    stubApi(
      recipientsPayload({
        plan: null,
        results: [
          // Ficha del TM, solo email: el backend da channels=[] y will_receive=false sin bloqueo.
          recipientRow('tm', { selected: true, channels: [] }, { has_phone: false }),
          // Con teléfono: le llega por WhatsApp y el email ya lo cubre el admin.
          recipientRow('tm2', { selected: true, will_receive: true, channels: ['whatsapp'] }),
          // Sin email de verdad: no es el caso del admin.
          recipientRow('ne', { selected: true, will_receive: true, channels: ['whatsapp'] }, {
            has_email: false,
          }),
          // No elegido: `channels` son los datos del contacto, no se interpreta.
          recipientRow('ns', { channels: [] }, { has_phone: false }),
          // Bloqueado: manda el motivo del bloqueo.
          recipientRow('bl', {
            selected: true,
            channels: [],
            blocked_reason: 'link_revoked',
          }, { has_phone: false }),
        ],
      })
    )
    const w = mountSection()
    await flushPromises()
    const rows = rowsOf(w)
    const note = (i: number) => rows[i].find('[data-testid="dsr-email-as-admin"]')

    expect(note(0).text()).toBe(R.emailAsAdmin)
    expect(rows[0].find('[data-testid="dsr-blocked"]').exists()).toBe(false)
    expect(rows[0].find('[data-testid="dsr-channels"]').exists()).toBe(false)
    expect(w.text()).not.toContain(R.noChannels)

    expect(note(1).text()).toBe(R.emailAsAdmin)
    expect(rows[1].get('[data-testid="dsr-channels"]').text()).toBe(R.receivesBy.whatsapp)

    expect(note(2).exists()).toBe(false)
    expect(note(3).exists()).toBe(false)
    expect(note(4).exists()).toBe(false)
    expect(rows[4].get('[data-testid="dsr-blocked"]').text()).toContain(R.blocked.link_revoked)

    // Emails: solo el del admin; WhatsApp: tm2 y ne.
    expect(w.get('[data-testid="dsr-estimate-body"]').text()).toContain(
      'Cada noche: 1 email y 2 WhatsApp.'
    )

    // Con el WhatsApp apagado en local tm2 se queda sin canal, pero su email sigue cubierto.
    await w.get('[data-testid="dsr-whatsapp"]').trigger('click')
    expect(rowsOf(w)[1].find('[data-testid="dsr-blocked"]').exists()).toBe(false)
    expect(rowsOf(w)[1].get('[data-testid="dsr-email-as-admin"]').text()).toBe(R.emailAsAdmin)

    // Desmarcado en local: ya no se explica nada.
    await checks(w)[0].setValue(false)
    expect(rowsOf(w)[0].find('[data-testid="dsr-email-as-admin"]').exists()).toBe(false)
  })

  it('en inglés también', async () => {
    i18n.global.locale.value = 'en'
    stubApi(
      recipientsPayload({
        results: [recipientRow('tm', { selected: true, channels: [] }, { has_phone: false })],
      })
    )
    const w = mountSection()
    await flushPromises()
    expect(w.get('[data-testid="dsr-email-as-admin"]').text()).toBe(
      'Their email already gets the day sheet as a tour admin'
    )
  })

  it('filas bloqueadas con canales: ni «Lo recibirá por …» ni cuentan, tampoco con cambios locales', async () => {
    stubApi(
      recipientsPayload({
        plan: null,
        results: [
          // Bloqueados: `channels` reflejan sus datos, no lo que recibirán.
          recipientRow('bs', {
            selected: true,
            channels: ['email', 'whatsapp'],
            blocked_reason: 'link_revoked',
          }),
          recipientRow('bn', { channels: ['email', 'whatsapp'], blocked_reason: 'not_crew' }),
        ],
      })
    )
    const w = mountSection()
    await flushPromises()
    const body = () => w.get('[data-testid="dsr-estimate-body"]').text()
    expect(body()).toContain('Cada noche: 1 email y 0 WhatsApp.')
    // Marcado en local (sin guardar) y con el interruptor cambiado: el cálculo ya no usa
    // will_receive, pero el bloqueo sigue mandando.
    await checks(w)[1].setValue(true)
    await w.get('[data-testid="dsr-whatsapp"]').trigger('click')
    await w.get('[data-testid="dsr-whatsapp"]').trigger('click')
    await w.get('[data-testid="dsr-whatsapp"]').trigger('click')
    for (const row of rowsOf(w)) {
      expect(row.find('[data-testid="dsr-channels"]').exists()).toBe(false)
      expect(row.find('[data-testid="dsr-email-as-admin"]').exists()).toBe(false)
      expect(row.find('[data-testid="dsr-blocked"]').exists()).toBe(true)
    }
    expect(rowsOf(w)[1].get('[data-testid="dsr-blocked"]').text()).toContain(R.blocked.not_crew)
    expect(body()).toContain('Cada noche: 1 email y 0 WhatsApp.')
  })

  it('fila as_admin: «Lo recibe como admin de la gira», sin canales ni aviso y sin contar doble', async () => {
    stubApi(
      recipientsPayload({
        admins: { count: 1, with_email: 1, with_phone: 1, contact_uuids: ['adm'] },
        plan: null,
        results: [
          recipientRow('adm', { selected: true, as_admin: true, will_receive: true }),
          recipientRow('adm2', { as_admin: true }),
        ],
      })
    )
    const w = mountSection()
    await flushPromises()
    const rows = rowsOf(w)
    expect(rows[0].get('[data-testid="dsr-as-admin"]').text()).toBe(R.asAdmin)
    expect(rows[0].find('[data-testid="dsr-channels"]').exists()).toBe(false)
    expect(rows[0].find('[data-testid="dsr-blocked"]').exists()).toBe(false)
    expect(rows[1].get('[data-testid="dsr-as-admin"]').text()).toBe(R.asAdmin)
    // Marcar la otra ficha de admin tampoco suma: ya cuenta en `admins`.
    await checks(w)[1].setValue(true)
    expect(w.get('[data-testid="dsr-estimate-body"]').text()).toContain(
      'Cada noche: 1 email y 1 WhatsApp.'
    )
  })

  it('el interruptor local recalcula canales y estimación sin esperar a guardar', async () => {
    // Guardado: WhatsApp apagado → el backend no lista whatsapp en ninguna fila.
    stubApi(
      recipientsPayload({
        channels: { whatsapp_enabled: false, whatsapp_ready: true },
        admins: { count: 1, with_email: 1, with_phone: 1, contact_uuids: [] },
        plan: null,
        results: [
          recipientRow('a', { selected: true, will_receive: true, channels: ['email'] }),
          recipientRow('b', { selected: true, channels: [] }, { has_email: false }),
        ],
      })
    )
    const w = mountSection()
    await flushPromises()
    const body = () => w.get('[data-testid="dsr-estimate-body"]').text()
    expect(body()).toContain('Cada noche: 2 emails y 0 WhatsApp.')
    expect(rowsOf(w)[1].get('[data-testid="dsr-blocked"]').text()).toContain(R.noChannels)

    await w.get('[data-testid="dsr-whatsapp"]').trigger('click')
    expect(body()).toContain('Cada noche: 2 emails y 3 WhatsApp.')
    expect(rowsOf(w)[0].get('[data-testid="dsr-channels"]').text()).toBe(R.receivesBy.both)
    expect(rowsOf(w)[1].get('[data-testid="dsr-channels"]').text()).toBe(R.receivesBy.whatsapp)
    expect(rowsOf(w)[1].find('[data-testid="dsr-blocked"]').exists()).toBe(false)
  })

  it('fuera de la gira y sin marcar: no se puede marcar', async () => {
    stubApi(recipientsPayload({ results: [recipientRow('f', { in_tour: false })] }))
    const w = mountSection()
    await flushPromises()
    expect(checks(w)[0].attributes('disabled')).toBeDefined()
  })

  it('«Seleccionar todo el Equipo» marca solo Equipo con teléfono o email y no desmarca', async () => {
    stubApi(
      recipientsPayload({
        results: [
          recipientRow('a', { in_team: true }),
          recipientRow('b', { in_team: true }, { has_phone: false }),
          recipientRow('c', { in_team: true }, { has_phone: false, has_email: false }),
          recipientRow('d', { selected: true, will_receive: true }),
          recipientRow('e'),
        ],
      })
    )
    const w = mountSection()
    await flushPromises()
    expect(w.get('[data-testid="dsr-count"]').text()).toBe('1 seleccionado')
    await w.get('[data-testid="dsr-select-team"]').trigger('click')
    expect(checked(w)).toEqual([true, true, false, true, false])
    expect(w.get('[data-testid="dsr-count"]').text()).toBe('3 seleccionados')

    await w.get('[data-testid="dsr-clear"]').trigger('click')
    expect(checked(w)).toEqual([false, false, false, false, false])
    expect(w.get('[data-testid="dsr-count"]').text()).toBe('0 seleccionados')
  })

  it('sin nadie del Equipo, el botón está desactivado', async () => {
    stubApi(recipientsPayload({ results: [recipientRow('a')] }))
    const w = mountSection()
    await flushPromises()
    expect(w.get('[data-testid="dsr-select-team"]').attributes('disabled')).toBeDefined()
  })

  it('Guardar solo con cambios; manda el conjunto completo y whatsapp_enabled', async () => {
    const { puts } = stubApi(
      recipientsPayload({
        results: [
          recipientRow('a', { selected: true, will_receive: true }),
          recipientRow('b'),
          recipientRow('c'),
        ],
      })
    )
    const w = mountSection()
    await flushPromises()
    expect(saveBtn(w).attributes('disabled')).toBeDefined()

    await checks(w)[2].setValue(true)
    expect(saveBtn(w).attributes('disabled')).toBeUndefined()
    // Desmarcar lo marcado vuelve a lo guardado: sin cambios.
    await checks(w)[2].setValue(false)
    expect(saveBtn(w).attributes('disabled')).toBeDefined()

    await checks(w)[2].setValue(true)
    await w.get('[data-testid="dsr-whatsapp"]').trigger('click')
    expect(w.get('[data-testid="dsr-whatsapp"]').attributes('aria-checked')).toBe('false')
    await saveBtn(w).trigger('click')
    await flushPromises()
    expect(puts).toEqual([{ contact_uuids: ['a', 'c'], whatsapp_enabled: false }])
    expect(w.get('[data-testid="dsr-saved"]').text()).toBe(R.saved)
    expect(saveBtn(w).attributes('disabled')).toBeDefined()
    expect(checked(w)).toEqual([true, false, true])
  })

  it('si el PUT falla, conserva la selección, resalta los rechazados y muestra el error mapeado', async () => {
    const { puts } = stubApi(recipientsPayload({ results: [recipientRow('a'), recipientRow('b')] }), [
      400,
    ])
    const w = mountSection()
    await flushPromises()
    await checks(w)[1].setValue(true)
    await saveBtn(w).trigger('click')
    await flushPromises()
    expect(puts).toHaveLength(1)
    expect(checked(w)).toEqual([false, true])
    expect(w.get('[data-testid="dsr-save-error"]').text()).toBe(R.errors.contact_not_in_tour)
    expect(w.get('[data-testid="dsr-save-error"]').text()).toBe(
      'Desmarca a quien ya no está en la gira.'
    )
    expect(w.text()).not.toContain('contact_not_in_tour')
    // El mock rechaza los UUID enviados: la fila b se resalta, la a no.
    const rows = rowsOf(w)
    expect(rows[1].attributes('data-invalid')).toBe('true')
    expect(rows[1].classes()).toContain('bg-failed-bg')
    expect(rows[1].get('[data-testid="dsr-not-in-tour"]').text()).toBe(R.notInTour)
    expect(rows[0].attributes('data-invalid')).toBeUndefined()
    expect(rows[0].classes()).toContain('bg-transparent')
    // Al desmarcarla deja de resaltarse.
    await checks(w)[1].setValue(false)
    expect(rowsOf(w)[1].attributes('data-invalid')).toBeUndefined()
  })

  it('un elegido fuera de la gira bloquea Guardar con aviso, también si solo cambia el canal', async () => {
    const { puts } = stubApi(
      recipientsPayload({
        results: [
          recipientRow('a', { selected: true, will_receive: true }),
          recipientRow('f', { selected: true, in_tour: false, will_receive: true }),
        ],
      })
    )
    const w = mountSection()
    await flushPromises()
    await w.get('[data-testid="dsr-whatsapp"]').trigger('click')
    expect(saveBtn(w).attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="dsr-must-uncheck"]').text()).toBe(R.mustUncheck)
    await saveBtn(w).trigger('click')
    await flushPromises()
    expect(puts).toEqual([])

    await checks(w)[1].setValue(false)
    expect(w.find('[data-testid="dsr-must-uncheck"]').exists()).toBe(false)
    expect(saveBtn(w).attributes('disabled')).toBeUndefined()
    await saveBtn(w).trigger('click')
    await flushPromises()
    expect(puts).toEqual([{ contact_uuids: ['a'], whatsapp_enabled: false }])
  })

  it('un 500 al guardar da el error genérico', async () => {
    stubApi(recipientsPayload({ results: [recipientRow('a')] }), [500])
    const w = mountSection()
    await flushPromises()
    await checks(w)[0].setValue(true)
    await saveBtn(w).trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="dsr-save-error"]').text()).toBe(R.errors.generic)
  })

  it('la estimación se recalcula en vivo al marcar', async () => {
    stubApi(
      recipientsPayload({
        results: [recipientRow('a'), recipientRow('b', {}, { has_email: false })],
        admins: { count: 1, with_email: 1, with_phone: 0, contact_uuids: [] },
        plan: null,
      })
    )
    const w = mountSection()
    await flushPromises()
    const body = () => w.get('[data-testid="dsr-estimate-body"]').text()
    expect(body()).toContain('Cada noche: 1 email y 0 WhatsApp.')
    await checks(w)[0].setValue(true)
    await checks(w)[1].setValue(true)
    expect(body()).toContain('Cada noche: 2 emails y 2 WhatsApp.')
    expect(body()).toContain('Hasta el 10 dic 2026: 20 WhatsApp.')
    expect(w.text()).not.toMatch(/US\$|USD/)
    await w.get('[data-testid="dsr-whatsapp"]').trigger('click')
    expect(body()).toContain('Cada noche: 2 emails y 0 WhatsApp.')
  })

  it('nights=10 y whatsapp_nights=6: total y cupo solo con las noches con actividades', async () => {
    const results = ['a', 'b', 'c', 'd', 'e'].map((u) =>
      recipientRow(u, { selected: true, will_receive: true })
    )
    const schedule = {
      runs: true,
      from: '2026-12-01',
      to: '2026-12-10',
      nights: 10,
      whatsapp_nights: 6,
    }
    // 5 WhatsApp por noche × 6 = 30: cabe justo en 30 (con 10 noches serían 50).
    stubApi(
      recipientsPayload({
        results,
        schedule,
        plan: { limit: 30, used: 0, remaining: 30, percentage: 0, is_unlimited: false },
      })
    )
    const w = mountSection()
    await flushPromises()
    expect(w.get('[data-testid="dsr-estimate-body"]').text()).toContain(
      'Hasta el 10 dic 2026: 30 WhatsApp.'
    )
    expect(w.find('[data-testid="dsr-over-quota"]').exists()).toBe(false)
    expect(w.get('[data-testid="dsr-email-only-days"]').text()).toBe(R.estimate.emailOnlyDays)
  })

  it('payload sin cost_per_whatsapp_usd (el backend lo omite al TM): ni NaN ni importes', async () => {
    const payload = recipientsPayload({
      results: [recipientRow('a', { selected: true, will_receive: true })],
    })
    delete payload.cost_per_whatsapp_usd
    stubApi(payload)
    const w = mountSection()
    await flushPromises()
    expect(w.get('[data-testid="dsr-estimate-body"]').text()).toBe(
      'Cada noche: 2 emails y 1 WhatsApp. Hasta el 10 dic 2026: 10 WhatsApp.'
    )
    expect(w.text()).not.toMatch(/NaN|USD|US\$/)
  })

  it('Free (3) con 4 personas con teléfono: aviso de cupo', async () => {
    stubApi(
      recipientsPayload({
        results: ['a', 'b', 'c', 'd'].map((u) => recipientRow(u, { in_team: true })),
        plan: { limit: 3, used: 0, remaining: 3, percentage: 0, is_unlimited: false },
      })
    )
    const w = mountSection()
    await flushPromises()
    expect(w.find('[data-testid="dsr-over-quota"]').exists()).toBe(false)
    await w.get('[data-testid="dsr-select-team"]').trigger('click')
    // Los admins del payload no tienen teléfono: sin «ni siquiera el tuyo».
    expect(w.get('[data-testid="dsr-over-quota"]').text()).toContain(R.estimate.noQuotaNoAdmin)
  })

  it('aviso de portal apagado en cabecera', async () => {
    stubApi(
      recipientsPayload({
        results: [recipientRow('a')],
        portal: { enabled: false, block_code: 'disabled' },
      })
    )
    const w = mountSection()
    await flushPromises()
    const box = w.get('[data-testid="dsr-portal-blocked"]')
    expect(box.find('[data-status="pending"]').exists()).toBe(true)
    expect(box.text()).toContain(R.blocked.portal_disabled)
  })

  it('portal caducado: aviso de no disponible', async () => {
    stubApi(recipientsPayload({ portal: { enabled: true, block_code: 'expired' } }))
    const w = mountSection()
    await flushPromises()
    expect(w.get('[data-testid="dsr-portal-blocked"]').text()).toContain(
      R.blocked.portal_unavailable
    )
  })

  it('runs=false: la estimación dice que no se envía', async () => {
    stubApi(
      recipientsPayload({
        results: [recipientRow('a', { selected: true, will_receive: true })],
        schedule: {
          runs: false,
          from: '2026-12-01',
          to: '2026-12-10',
          nights: 10,
          whatsapp_nights: 10,
        },
      })
    )
    const w = mountSection()
    await flushPromises()
    expect(w.get('[data-testid="dsr-estimate-body"]').text()).toBe(R.estimate.none)
  })

  it.each([
    [{ count: 1, with_email: 1, with_phone: 1 }, true, 'both'],
    [{ count: 1, with_email: 1, with_phone: 0 }, true, 'email'],
    [{ count: 1, with_email: 0, with_phone: 1 }, true, 'whatsapp'],
    [{ count: 1, with_email: 0, with_phone: 1 }, false, 'none'],
  ] as const)('nota de admins %o (plantilla lista: %s) → %s', async (admins, ready, key) => {
    stubApi(
      recipientsPayload({
        admins: { ...admins, contact_uuids: [] },
        channels: { whatsapp_enabled: true, whatsapp_ready: ready },
      })
    )
    const w = mountSection()
    await flushPromises()
    const note = w.get('[data-testid="dsr-admins-note"]').text()
    expect(note).toBe(R.admins[key])
    expect(note).not.toContain('siempre')
  })

  it('sin admins: sin nota', async () => {
    stubApi(recipientsPayload({ admins: { count: 0, with_email: 0, with_phone: 0, contact_uuids: [] } }))
    const w = mountSection()
    await flushPromises()
    expect(w.find('[data-testid="dsr-admins-note"]').exists()).toBe(false)
  })

  it('plantilla sin aprobar: aviso whatsappPending y nota de admins solo por email', async () => {
    stubApi(
      recipientsPayload({
        results: [recipientRow('a')],
        channels: { whatsapp_enabled: true, whatsapp_ready: false },
        admins: { count: 1, with_email: 1, with_phone: 1, contact_uuids: [] },
      })
    )
    const w = mountSection()
    await flushPromises()
    expect(w.get('[data-testid="dsr-whatsapp-pending"]').text()).toBe(R.whatsappPending)
    expect(w.get('[data-testid="dsr-admins-note"]').text()).toBe(R.admins.email)
  })

  it('admins con teléfono y WhatsApp listo: nota con WhatsApp', async () => {
    stubApi(
      recipientsPayload({ admins: { count: 1, with_email: 1, with_phone: 1, contact_uuids: [] } })
    )
    const w = mountSection()
    await flushPromises()
    expect(w.find('[data-testid="dsr-whatsapp-pending"]').exists()).toBe(false)
    expect(w.get('[data-testid="dsr-admins-note"]').text()).toBe(R.admins.both)
  })

  it.each([
    [
      'notRunning',
      { runs: false, from: '2026-12-01', to: '2026-12-10', nights: 10, whatsapp_nights: 10 },
      'dsr-not-running',
    ],
    [
      'noNights',
      { runs: true, from: null, to: null, nights: 0, whatsapp_nights: 0 },
      'dsr-no-nights',
    ],
  ])('aviso %s', async (key, schedule, testid) => {
    stubApi(recipientsPayload({ results: [recipientRow('a')], schedule }))
    const w = mountSection()
    await flushPromises()
    expect(w.get(`[data-testid="${testid}"]`).text()).toBe(R[key as 'notRunning' | 'noNights'])
  })

  it('el interruptor de WhatsApp mide 44 px y es un switch', async () => {
    stubApi(recipientsPayload({ results: [recipientRow('a')] }))
    const w = mountSection()
    await flushPromises()
    const sw = w.get('[data-testid="dsr-whatsapp"]')
    expect(sw.attributes('role')).toBe('switch')
    expect(sw.attributes('aria-checked')).toBe('true')
    expect(sw.classes()).toContain('min-h-[44px]')
    expect(w.get('[data-testid="dsr-row"] label').classes()).toContain('min-h-[44px]')
  })

  it('guard al cambiar de gira: la respuesta tardía de la anterior no se pinta', async () => {
    let releaseT1: (r: Response) => void = () => {}
    stub((path) => {
      if (path === '/api/tours/T1/day-sheet-recipients/') {
        return new Promise<Response>((resolve) => {
          releaseT1 = resolve
        })
      }
      return jsonResponse(recipientsPayload({ results: [recipientRow('t2')] }))
    })
    const w = mountSection({ tourUuid: 'T1' })
    await w.setProps({ tourUuid: 'T2' })
    await flushPromises()
    releaseT1(jsonResponse(recipientsPayload({ results: [recipientRow('t1')] })))
    await flushPromises()
    const rows = rowsOf(w)
    expect(rows).toHaveLength(1)
    expect(rows[0].text()).toContain('Persona t2')
  })

  it('recarga al cambiar refreshKey, sin esqueleto ni perder lo que no se ha guardado', async () => {
    let payload = recipientsPayload({
      results: [recipientRow('a', { selected: true, will_receive: true }), recipientRow('b'), recipientRow('c')],
    })
    const fn = stub(() => jsonResponse(payload))
    const w = mountSection()
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(1)
    // Cambios sin guardar: marca b y apaga el WhatsApp.
    await checks(w)[1].setValue(true)
    await w.get('[data-testid="dsr-whatsapp"]').trigger('click')

    // El backend ya no lista a c y a revoca su enlace.
    payload = recipientsPayload({
      results: [
        recipientRow('a', { selected: true, link_state: 'revoked', blocked_reason: 'link_revoked' }),
        recipientRow('b'),
      ],
    })
    await w.setProps({ refreshKey: 1 })
    expect(w.find('[data-testid="dsr-loading"]').exists()).toBe(false)
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(2)
    expect(rowsOf(w)).toHaveLength(2)
    expect(checked(w)).toEqual([true, true])
    expect(w.get('[data-testid="dsr-whatsapp"]').attributes('aria-checked')).toBe('false')
    expect(rowsOf(w)[0].find('[data-testid="dsr-blocked"]').text()).toContain(R.blocked.link_revoked)
    expect(saveBtn(w).attributes('disabled')).toBeUndefined()
  })

  it('recarga sin cambios locales: toma la selección del backend', async () => {
    let payload = recipientsPayload({ results: [recipientRow('a'), recipientRow('b')] })
    stub(() => jsonResponse(payload))
    const w = mountSection()
    await flushPromises()
    payload = recipientsPayload({
      results: [recipientRow('a'), recipientRow('b', { selected: true, will_receive: true })],
    })
    await w.setProps({ refreshKey: 1 })
    await flushPromises()
    expect(checked(w)).toEqual([false, true])
    expect(saveBtn(w).attributes('disabled')).toBeDefined()
  })

  it('un payload inesperado cae en el error de carga sin romper', async () => {
    stub(() => jsonResponse({ uuid: 'T1', status: 'active' }))
    const w = mountSection()
    await flushPromises()
    expect(w.find('[data-testid="dsr-error"]').exists()).toBe(true)
  })

  it('estado vacío con el botón de importar, que se reemite', async () => {
    stubApi(recipientsPayload({ results: [] }))
    const w = mountSection({ canImport: true })
    await flushPromises()
    expect(w.get('[data-testid="dsr-empty"]').text()).toContain(R.empty)
    await w.get('[data-testid="dsr-empty-import"]').trigger('click')
    expect(w.emitted('importTeam')).toHaveLength(1)
  })

  it('estado vacío sin canImport: solo el texto', async () => {
    stubApi(recipientsPayload({ results: [] }))
    const w = mountSection()
    await flushPromises()
    expect(w.find('[data-testid="dsr-empty-import"]').exists()).toBe(false)
  })

  it('carga: esqueleto; error: texto y Reintentar', async () => {
    let calls = 0
    let release: (r: Response) => void = () => {}
    stub(() => {
      calls++
      if (calls === 1) return new Promise<Response>((r) => (release = r))
      return jsonResponse(recipientsPayload({ results: [recipientRow('a')] }))
    })
    const w = mountSection()
    await flushPromises()
    expect(w.find('[data-testid="dsr-loading"]').exists()).toBe(true)
    release(jsonResponse({ detail: 'x' }, 500))
    await flushPromises()
    expect(w.get('[data-testid="dsr-error"]').text()).toContain(R.loadError)
    await w.get('[data-testid="dsr-retry"]').trigger('click')
    await flushPromises()
    expect(rowsOf(w)).toHaveLength(1)
  })
})
