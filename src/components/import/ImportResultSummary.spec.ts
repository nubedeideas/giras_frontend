import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImportJob, ImportResult } from '@/composables/useImportJobs'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { importJob } from '@/test/importJobs'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
import type { Tour } from '@/types'
import ImportResultSummary from './ImportResultSummary.vue'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const result: ImportResult = {
  contacts_created: 3,
  // `contacts_linked` ya incluye `linked_late` (como lo guarda commit_team).
  contacts_linked: 2,
  linked_late: 1,
  already_in_tour: 1,
  added_to_group: 4,
  skipped: 2,
  team_group_uuid: 'G1',
  team_group_is_default: false,
  contact_uuids: [],
}

describe('ImportResultSummary', () => {
  it('recuentos, aviso de grupo por defecto ajeno e "Importar más"', async () => {
    const w = mount(ImportResultSummary, {
      props: {
        job: {
          result,
          team_group: { uuid: 'G1', name: 'Equipo de la gira', exists: true, is_default: false, default_group_name: 'Todos' },
        },
      },
      global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    })
    expect(w.get('[data-test="import-result-summary"]').text()).toBe(
      'Contactos nuevos: 3 · Vinculados: 2 · En el Equipo de la gira: 4'
    )
    expect(w.text()).toContain('1 ya estaba en la gira')
    expect(w.text()).toContain('2 omitidos')
    expect(w.get('[data-test="import-result-not-default"]').text()).toContain('«Todos»')
    expect(w.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'contacts' })
    await w.get('[data-test="import-result-more"]').trigger('click')
    expect(w.emitted('importMore')).toHaveLength(1)
  })

  it('el enlace a contactos usa la clase de BtnPrimary y sin confirmer_in_team no hay aviso', () => {
    const w = mount(ImportResultSummary, {
      props: { job: { result: { ...result, team_group_is_default: true }, team_group: null } },
      global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    })
    const link = w.get('[data-test="import-result-contacts"]')
    expect(link.classes()).toEqual(expect.arrayContaining(['bg-acid', 'text-night', 'min-h-[44px]']))
    expect(w.find('[data-test="import-result-confirmer-outside"]').exists()).toBe(false)
  })

  it('D10: confirmer_in_team=false avisa de que los avisos solo llegarán en la app', () => {
    const mountWith = (confirmer_in_team: boolean) =>
      mount(ImportResultSummary, {
        props: { job: { result: { ...result, confirmer_in_team }, team_group: null } },
        global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
      })
    expect(mountWith(false).get('[data-test="import-result-confirmer-outside"]').text()).toBe(
      'Tú no estás en el Equipo de la gira: los avisos solo te llegarán en la app.'
    )
    expect(mountWith(true).find('[data-test="import-result-confirmer-outside"]').exists()).toBe(false)
  })

  describe('F2: actividades', () => {
    const f2Result = (o: Partial<ImportResult> = {}): ImportResult => ({
      ...result,
      contacts_created: 0,
      contacts_linked: 0,
      linked_late: 0,
      already_in_tour: 0,
      added_to_group: 0,
      skipped: 0,
      team_group_is_default: true,
      activities_created: 44,
      activities_replaced: 1,
      activities_skipped: 2,
      flights_to_enrich: 6,
      tour_activated: true,
      notifications_paused: false,
      post_import: { status: 'done', reminders_created: 120, first_send_at: '2026-11-30T08:00:00Z' },
      ...o,
    })
    const tour = (o: Partial<Tour> = {}) =>
      ({
        id: 1,
        uuid: 'T1',
        name: 'Gira',
        status: 'active',
        timezone: 'Europe/Madrid',
        current_user_is_admin: true,
        enable_notifications: true,
        notifications_paused_at: null,
        ...o,
      }) as Tour
    const mountWith = (r: ImportResult) =>
      mount(ImportResultSummary, {
        props: { job: { uuid: 'J1', tour: 'T1', result: r, team_group: null } },
        global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
      })

    it('recuentos, vuelos, recordatorios con primer envío y enlaces', () => {
      useToursStore().tours = [tour()]
      const w = mountWith(f2Result())
      expect(w.text()).toContain('Importación completada')
      expect(w.get('[data-test="import-result-activities"]').text()).toBe(
        'Actividades creadas: 44 · Sustituidas: 1 · Omitidas: 2'
      )
      expect(
        i18n.global.t('importer.result.activities', { created: 1, replaced: 0, skipped: 0 }, { locale: 'en' })
      ).toBe('Activities created: 1 · Replaced: 0 · Skipped: 0')
      // Sin equipo en el job: no se pinta la línea de contactos.
      expect(w.find('[data-test="import-result-summary"]').exists()).toBe(false)
      expect(w.get('[data-test="import-result-flights"]').text()).toBe(
        '6 vuelos se completarán con los datos de la aerolínea'
      )
      const reminders = w.get('[data-test="import-result-reminders"]')
      expect(reminders.text()).toContain('120 recordatorios programados · primer envío')
      // 08:00 UTC = 09:00 en Madrid, en Space Mono.
      expect(reminders.get('.font-time.tnum').text()).toContain('09:00')
      const links = w.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
      expect(links).toContainEqual({ name: 'events' })
      expect(links).toContainEqual({ name: 'tour', query: { tab: 'crew' } })
      expect(w.get('[data-test="import-result-tour-state"]').text()).toContain('La gira ha pasado a activa.')
      expect(w.find('[data-testid="notif-pause"]').exists()).toBe(true)
    })

    it('con messages_by_channel pinta mensajes por canal en lugar de pasos', () => {
      useToursStore().tours = [tour()]
      const w = mountWith(
        f2Result({
          post_import: {
            status: 'done',
            reminders_created: 120,
            first_send_at: '2026-11-30T08:00:00Z',
            messages_by_channel: { whatsapp: 300, email: 180, in_app: 40 },
          },
        })
      )
      expect(w.find('[data-test="import-result-reminders"]').exists()).toBe(false)
      const total = w.get('[data-test="import-result-messages-total"]')
      expect(total.text()).toContain('520 mensajes programados · primer envío')
      expect(total.get('.font-time.tnum').text()).toContain('09:00')
      expect(w.get('[data-test="import-result-messages-channels"]').text()).toBe(
        'WhatsApp 300 · Email 180 · En la app 40'
      )

      const one = mountWith(
        f2Result({
          post_import: {
            status: 'done',
            reminders_created: 1,
            first_send_at: null,
            messages_by_channel: { whatsapp: 0, email: 1, in_app: 0 },
          },
        })
      )
      expect(one.get('[data-test="import-result-messages-total"]').text()).toBe('1 mensaje programado')

      // Pasos creados pero ningún mensaje (nadie en el grupo): no se cuentan como enviados.
      const none = mountWith(
        f2Result({
          post_import: {
            status: 'done',
            reminders_created: 6,
            first_send_at: null,
            messages_by_channel: { whatsapp: 0, email: 0, in_app: 0 },
          },
        })
      )
      expect(none.get('[data-test="import-result-reminders-none"]').text()).toBe(
        'No hay mensajes programados para estas actividades.'
      )
    })

    it('sin admin no hay "Gestionar enlaces" ni "Comparte la agenda"', () => {
      useToursStore().tours = [tour({ current_user_is_admin: false })]
      const fn = vi.fn<typeof fetch>()
      vi.stubGlobal('fetch', fn)
      const w = mountWith(f2Result({ contact_uuids: ['C1'] }))
      expect(w.find('[data-test="import-result-portal"]').exists()).toBe(false)
      expect(w.find('[data-test="import-crew-links"]').exists()).toBe(false)
      expect(fn).not.toHaveBeenCalled()
    })

    it('en la cuenta demo, aunque administre, no hay enlaces del portal', () => {
      useToursStore().tours = [tour()]
      useAuthStore().isDemoMode = true
      const fn = vi.fn<typeof fetch>()
      vi.stubGlobal('fetch', fn)
      const w = mountWith(f2Result({ contact_uuids: ['C1'] }))
      expect(w.find('[data-test="import-result-portal"]').exists()).toBe(false)
      expect(w.find('[data-test="import-crew-links"]').exists()).toBe(false)
      expect(fn).not.toHaveBeenCalled()
    })

    it('F5a: "Gestionar enlaces" y, con personas confirmadas, "Comparte la agenda con tu equipo"', async () => {
      useToursStore().tours = [tour()]
      const row = {
        contact: { uuid: 'C1', display_name: 'Ana', has_phone: true, has_email: false },
        sources: ['default_group'],
        state: 'none',
        link: null,
      }
      const fn = vi.fn<typeof fetch>(async () =>
        jsonResponse({ count: 1, next: null, previous: null, results: [row] })
      )
      vi.stubGlobal('fetch', fn)
      const w = mountWith(f2Result())
      expect(w.get('[data-test="import-result-portal"]').text()).toBe('Gestionar enlaces')
      // Sin contactos confirmados no se piden enlaces.
      expect(w.find('[data-test="import-crew-links"]').exists()).toBe(false)
      expect(fn).not.toHaveBeenCalled()
      const withPeople = mountWith(f2Result({ contact_uuids: ['C1'] }))
      await flushPromises()
      expect(String(fn.mock.calls[0][0])).toContain('/tours/T1/crew-links/')
      expect(withPeople.get('[data-test="import-crew-links"]').text()).toContain('Ana')
    })

    it('"Programando avisos…" mientras post_import está pending: sondea cada 2 s', async () => {
      vi.useFakeTimers()
      const done = importJob({
        status: 'done',
        result: f2Result({ post_import: { status: 'done', reminders_created: 3, first_send_at: null } }),
      })
      const fn = vi.fn<typeof fetch>(async () => jsonResponse(done))
      vi.stubGlobal('fetch', fn)
      const w = mountWith(
        f2Result({ post_import: { status: 'pending', reminders_created: null, first_send_at: null } })
      )
      expect(w.get('[data-test="import-result-scheduling"]').text()).toBe('Programando avisos…')
      expect(fn).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()
      expect(fn).toHaveBeenCalledTimes(1)
      expect(String(fn.mock.calls[0][0])).toContain('/integrations/import-jobs/J1/')
      const updated = w.emitted('updated') as [ImportJob][]
      expect(updated[0][0].result).toMatchObject({ post_import: { status: 'done' } })
      await w.setProps({ job: { uuid: 'J1', tour: 'T1', result: updated[0][0].result, team_group: null } })
      expect(w.get('[data-test="import-result-reminders"]').text()).toBe('3 recordatorios programados')
      await vi.advanceTimersByTimeAsync(4000)
      expect(fn).toHaveBeenCalledTimes(1)
    })

    it('pending más de 60 s o failed → "Los avisos se programarán en unos minutos"', async () => {
      vi.useFakeTimers()
      const pending = f2Result({ post_import: { status: 'pending', reminders_created: null, first_send_at: null } })
      const fn = vi.fn<typeof fetch>(async () => jsonResponse(importJob({ status: 'done', result: pending })))
      vi.stubGlobal('fetch', fn)
      const w = mountWith(pending)
      await vi.advanceTimersByTimeAsync(62_000)
      await flushPromises()
      expect(w.get('[data-test="import-result-scheduling-later"]').text()).toBe(
        'Los avisos se programarán en unos minutos.'
      )
      expect(fn.mock.calls.length).toBeLessThanOrEqual(30)

      const failed = mountWith(
        f2Result({ post_import: { status: 'failed', reminders_created: null, first_send_at: null } })
      )
      expect(failed.find('[data-test="import-result-scheduling-later"]').exists()).toBe(true)
    })

    it('"Volver a borrador" pide confirmación y llama a updateTour({status: "draft"})', async () => {
      const tours = useToursStore()
      tours.tours = [tour()]
      const updateTour = vi.spyOn(tours, 'updateTour').mockImplementation(async () => {
        tours.tours = [tour({ status: 'draft' })]
        return tours.tours[0]
      })
      const pause = vi.spyOn(tours, 'pauseNotifications').mockImplementation(async () => {
        tours.tours = [tour({ status: 'draft', enable_notifications: false })]
        return { enable_notifications: false, notifications_paused_at: null, changed: true, held: 0 }
      })
      const w = mountWith(f2Result())
      await w.get('[data-test="import-result-back-to-draft"]').trigger('click')
      expect(updateTour).not.toHaveBeenCalled()
      const modal = w.get('[data-test="import-result-back-to-draft-modal"]')
      expect(modal.text()).toContain('Los recordatorios siguen programados')
      // F3 (decisión de Oscar): "Pausar también los avisos", marcada por defecto.
      const box = w.get<HTMLInputElement>('[data-test="import-result-back-to-draft-pause"]')
      expect(box.element.checked).toBe(true)
      expect(modal.text()).toContain('Pausar también los avisos')
      await w.get('[data-test="import-result-back-to-draft-confirm"]').trigger('click')
      await flushPromises()
      expect(updateTour).toHaveBeenCalledWith('T1', { status: 'draft' })
      expect(pause).toHaveBeenCalledWith('T1')
      expect(updateTour.mock.invocationCallOrder[0]).toBeLessThan(pause.mock.invocationCallOrder[0])
      const state = w.get('[data-test="import-result-tour-state"]')
      expect(state.text()).toContain('La gira está en borrador.')
      expect(w.get('[data-test="import-result-paused"]').text()).toBe('Avisos en pausa')
      expect(w.find('[data-test="import-result-back-to-draft"]').exists()).toBe(false)
    })

    it('"Volver a borrador" sin la casilla no pausa; si la pausa falla, se dice aparte', async () => {
      const tours = useToursStore()
      tours.tours = [tour()]
      vi.spyOn(tours, 'updateTour').mockResolvedValue(tour({ status: 'draft' }))
      const pause = vi.spyOn(tours, 'pauseNotifications').mockRejectedValue(new Error('boom'))
      let w = mountWith(f2Result())
      await w.get('[data-test="import-result-back-to-draft"]').trigger('click')
      await w.get('[data-test="import-result-back-to-draft-pause"]').setValue(false)
      await w.get('[data-test="import-result-back-to-draft-confirm"]').trigger('click')
      await flushPromises()
      expect(pause).not.toHaveBeenCalled()
      expect(w.get('[data-test="import-result-tour-state"]').text()).toBe('La gira está en borrador.')
      expect(w.find('[data-test="import-result-paused"]').exists()).toBe(false)

      w = mountWith(f2Result())
      await w.get('[data-test="import-result-back-to-draft"]').trigger('click')
      await w.get('[data-test="import-result-back-to-draft-confirm"]').trigger('click')
      await flushPromises()
      expect(pause).toHaveBeenCalledTimes(1)
      expect(w.get('[data-test="import-result-tour-state"]').text()).toContain('La gira está en borrador.')
      expect(w.get('[data-test="import-result-pause-error"]').text()).toBe(
        'La gira está en borrador, pero no se han podido pausar los avisos. Páusalos con el interruptor.'
      )
      expect(w.find('[data-test="import-result-back-to-draft-modal"]').exists()).toBe(false)
    })

    it('con los avisos ya en pausa no hay casilla y no se vuelve a pausar', async () => {
      const tours = useToursStore()
      tours.tours = [tour({ enable_notifications: false })]
      vi.spyOn(tours, 'updateTour').mockResolvedValue(tour({ status: 'draft' }))
      const pause = vi.spyOn(tours, 'pauseNotifications')
      const w = mountWith(f2Result())
      await w.get('[data-test="import-result-back-to-draft"]').trigger('click')
      expect(w.find('[data-test="import-result-back-to-draft-pause"]').exists()).toBe(false)
      await w.get('[data-test="import-result-back-to-draft-confirm"]').trigger('click')
      await flushPromises()
      expect(pause).not.toHaveBeenCalled()
      expect(w.get('[data-test="import-result-paused"]').text()).toBe('Avisos en pausa')
    })

    it('F3: actividades canceladas por el calendario y las que ya no se podían cancelar', () => {
      useToursStore().tours = [tour()]
      const w = mountWith(
        f2Result({
          activities_created: 0,
          activities_replaced: 0,
          activities_cancelled: 2,
          cancel_skipped: 1,
          cancelled_uuids: ['A1', 'A2'],
        })
      )
      expect(w.get('[data-test="import-result-cancelled"]').text()).toBe('2 actividades canceladas')
      expect(w.get('[data-test="import-result-cancel-skipped"]').text()).toContain(
        '1 ya no se podía cancelar'
      )
      // Solo cancela: "Ver agenda" sigue disponible.
      expect(w.find('[data-test="import-result-schedule"]').exists()).toBe(true)

      // Sin `activities_cancelled`, el recuento de post_import.
      const fromPost = mountWith(
        f2Result({
          post_import: { status: 'done', reminders_created: 0, first_send_at: null, cancelled: 1 },
        })
      )
      expect(fromPost.get('[data-test="import-result-cancelled"]').text()).toBe('1 actividad cancelada')
      expect(mountWith(f2Result()).find('[data-test="import-result-cancelled"]').exists()).toBe(false)
      expect(
        i18n.global.t('importer.result.cancelled', { n: 3 }, { locale: 'en', plural: 3 })
      ).toBe('3 activities cancelled')
    })

    it('recién confirmada con la gira aún en draft en el store: se fía de tour_activated', () => {
      // `loadTours()` todavía no ha respondido: el store sigue con la gira en borrador.
      useToursStore().tours = [tour({ status: 'draft' })]
      const w = mountWith(f2Result())
      expect(w.get('[data-test="import-result-tour-state"]').text()).toContain('La gira ha pasado a activa.')
      expect(w.find('[data-test="import-result-back-to-draft"]').exists()).toBe(true)
    })

    it('error al volver a borrador se muestra traducido', async () => {
      const tours = useToursStore()
      tours.tours = [tour()]
      vi.spyOn(tours, 'updateTour').mockRejectedValue(new Error('boom'))
      const w = mountWith(f2Result())
      await w.get('[data-test="import-result-back-to-draft"]').trigger('click')
      await w.get('[data-test="import-result-back-to-draft-confirm"]').trigger('click')
      await flushPromises()
      expect(w.get('[data-test="import-result-back-to-draft-error"]').text()).toBe(
        'No se ha podido cambiar el estado de la gira. Inténtalo de nuevo.'
      )
    })

    it('si cambia el job mientras vuelve a borrador, el botón no se queda bloqueado', async () => {
      const tours = useToursStore()
      tours.tours = [tour()]
      let resolve!: () => void
      const updateTour = vi.spyOn(tours, 'updateTour').mockImplementation(
        () => new Promise<Tour>((r) => (resolve = () => r(tour({ status: 'draft' }))))
      )
      vi.spyOn(tours, 'pauseNotifications').mockResolvedValue({
        enable_notifications: false,
        notifications_paused_at: null,
        changed: true,
        held: 0,
      })
      const w = mountWith(f2Result())
      await w.get('[data-test="import-result-back-to-draft"]').trigger('click')
      await w.get('[data-test="import-result-back-to-draft-confirm"]').trigger('click')
      expect(
        w.get('[data-test="import-result-back-to-draft-confirm"]').attributes('disabled')
      ).toBeDefined()
      // Otro job en pantalla antes de que responda el PATCH.
      await w.setProps({ job: { uuid: 'J2', tour: 'T1', result: f2Result(), team_group: null } })
      resolve()
      await flushPromises()
      expect(
        w.get('[data-test="import-result-back-to-draft-confirm"]').attributes('disabled')
      ).toBeUndefined()
      await w.get('[data-test="import-result-back-to-draft-confirm"]').trigger('click')
      expect(updateTour).toHaveBeenCalledTimes(2)
    })
  })
})

describe('ImportResultSummary · hoja de Google (F4)', () => {
  it('actividades vinculadas a la hoja', () => {
    const job = importJob({
      result: {
        ...result,
        activities_created: 1,
        activities_replaced: 0,
        activities_skipped: 0,
        activities_linked: 2,
        linked_uuids: ['ACT-3', 'ACT-4'],
      },
    })
    const w = mount(ImportResultSummary, {
      props: { job },
      global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    })
    expect(w.get('[data-test="import-result-linked"]').text()).toBe(
      '2 actividades vinculadas a la hoja'
    )
  })

  it('sin activities_linked (o 0), nada', () => {
    const w = mount(ImportResultSummary, {
      props: { job: importJob({ result: { ...result, activities_linked: 0 } }) },
      global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    })
    expect(w.find('[data-test="import-result-linked"]').exists()).toBe(false)
  })
})

describe('ImportResultSummary · propuestas de Giras', () => {
  const mountWith = (o: Partial<ImportResult>) =>
    mount(ImportResultSummary, {
      props: {
        job: {
          result: { ...result, activities_created: 12, activities_replaced: 0, activities_skipped: 1, ...o },
          team_group: null,
        },
      },
      global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    })

  it('la línea con proposals_created; nada con 0 o sin la clave', () => {
    expect(mountWith({ proposals_created: 7 }).get('[data-test="import-result-proposals"]').text()).toBe(
      'De ellas, 7 propuestas por Giras'
    )
    expect(mountWith({ proposals_created: 1 }).get('[data-test="import-result-proposals"]').text()).toBe(
      'De ellas, 1 propuesta por Giras'
    )
    expect(mountWith({ proposals_created: 0 }).find('[data-test="import-result-proposals"]').exists()).toBe(
      false
    )
    expect(mountWith({}).find('[data-test="import-result-proposals"]').exists()).toBe(false)
  })

  // Forma real (backend F3): el cierre automático trae la de un `confirm` con recuentos a 0.
  const autoApplied = { count: 2, activity_uuids: ['A1', 'A2'], applied_at: '2026-12-02T10:00:00Z' }
  const autoClosed: ImportResult = {
    contacts_created: 0,
    contacts_linked: 0,
    linked_late: 0,
    already_in_tour: 0,
    added_to_group: 0,
    skipped: 0,
    team_group_uuid: '',
    team_group_is_default: true,
    contact_uuids: [],
    activities_created: 0,
    activities_replaced: 2,
    activities_skipped: 0,
    activity_uuids: ['A1', 'A2'],
    post_import: { status: 'done', reminders_created: null, first_send_at: null },
    auto_applied: autoApplied,
    closed_by: 'auto_apply',
  }

  it('F3: closed_by=auto_apply → «Aplicado automáticamente», sin recuentos ni «sin recordatorios»', () => {
    const w = mount(ImportResultSummary, {
      props: { job: { result: autoClosed, team_group: null } },
      global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    })
    expect(w.get('[data-test="import-result-badge"]').text()).toBe('Aplicado automáticamente')
    expect(w.get('[data-test="import-result-auto-applied"]').text()).toContain(
      'El equipo recibe el aviso según tus reglas.'
    )
    expect(w.find('[data-test="import-result-summary"]').exists()).toBe(false)
    expect(w.find('[data-test="import-result-activities"]').exists()).toBe(false)
    expect(w.find('[data-test="import-result-reminders-none"]').exists()).toBe(false)
    expect(w.find('[data-test="import-result-reminders"]').exists()).toBe(false)
    expect(w.find('[data-test="import-result-contacts"]').exists()).toBe(false)
  })

  it('F3: confirm manual con auto_applied previo → el resumen de siempre', () => {
    const w = mount(ImportResultSummary, {
      props: {
        job: {
          result: { ...result, auto_applied: { count: 1 } },
          team_group: null,
        },
      },
      global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    })
    expect(w.find('[data-test="import-result-auto-applied"]').exists()).toBe(false)
    expect(w.get('[data-test="import-result-badge"]').text()).not.toBe('Aplicado automáticamente')
    expect(w.find('[data-test="import-result-summary"]').exists()).toBe(true)
  })
})
