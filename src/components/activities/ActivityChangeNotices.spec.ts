import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { Settings } from 'luxon'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch, stubMatchMedia } from '@/test/reminders'
import {
  changeDetail,
  changeNotice,
  heldDetail,
  heldNotice,
  page,
  wrappedError,
} from '@/test/changeNotices'
import type { ChangeNotice, ChangeNoticeDetail } from '@/composables/useChangeNotices'
import ActivityChangeNotices from './ActivityChangeNotices.vue'

// Banner de avisos de cambios de la ficha (spec 2026-12-19, §5.14 y §5.16).

const NOW = Date.parse('2099-12-11T17:00:00Z')

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
  Settings.now = () => NOW
})

afterEach(() => {
  Settings.now = () => Date.now()
})

enableAutoUnmount(afterEach)

interface Opts {
  list: ChangeNotice[]
  detail?: ChangeNoticeDetail
  sendResponse?: Response
  cancelResponse?: Response
  notifyResponse?: Response
  scheduledAt?: string
}

async function mountBanner(opts: Opts) {
  const fn = stubFetch((url, init) => {
    const path = url.pathname
    if (path === '/api/notifications/change-notices/' && (!init?.method || init.method === 'GET')) {
      return jsonResponse(page(opts.list))
    }
    if (path.endsWith('/send/')) return opts.sendResponse ?? jsonResponse(changeDetail())
    if (path.endsWith('/cancel/')) return opts.cancelResponse ?? jsonResponse(changeDetail())
    if (path.endsWith('/notify/')) return opts.notifyResponse ?? jsonResponse({}, 500)
    if (/\/change-notices\/[^/]+\/$/.test(path)) {
      return jsonResponse(opts.detail ?? changeDetail())
    }
    if (path === '/api/contacts/') {
      return jsonResponse(
        page([
          { uuid: 'K1', full_name: 'Marta Ruiz', first_name: 'Marta', last_name: 'Ruiz' },
          { uuid: 'K2', full_name: 'Pablo Sanz', first_name: 'Pablo', last_name: 'Sanz' },
        ])
      )
    }
    return jsonResponse({}, 404)
  })
  const w = mount(ActivityChangeNotices, {
    props: {
      activityUuid: 'A1',
      tourUuid: 'T1',
      scheduledAt: opts.scheduledAt ?? '2099-12-12T15:00:00Z',
    },
    global: { plugins: [i18n], stubs: { ChangeNoticeSheet: true } },
    attachTo: document.body,
  })
  await flushPromises()
  return { w, fn }
}

function calls(fn: ReturnType<typeof stubFetch>, suffix: string) {
  return fn.mock.calls.filter(([u]) => new URL(String(u)).pathname.endsWith(suffix))
}

describe('ActivityChangeNotices', () => {
  it('pide los cambios de la actividad (`?tour=&activity=`)', async () => {
    const { fn } = await mountBanner({ list: [] })
    const url = new URL(String(fn.mock.calls[0][0]))
    expect(url.pathname).toBe('/api/notifications/change-notices/')
    expect(url.searchParams.get('tour')).toBe('T1')
    expect(url.searchParams.get('activity')).toBe('A1')
  })

  it('sin cambios: ni banner ni «Avisar a alguien más»', async () => {
    const { w } = await mountBanner({ list: [] })
    expect(w.find('[data-test="activity-change-notices"]').exists()).toBe(false)
  })

  it('pending (automático): a quién y a qué hora, en la zona de la actividad', async () => {
    const { w } = await mountBanner({ list: [changeNotice()] })
    const banner = w.get('[data-test="activity-change-banner"]')
    expect(banner.text()).toContain('Se avisará a 2 personas a las 18:10H')
    expect(banner.get('[data-test="activity-change-time"]').classes()).toEqual(
      expect.arrayContaining(['font-time', 'tnum'])
    )
    expect(banner.text()).toContain('Antes: 12/12 a las 15:00 · Hotel Arts')
    expect(banner.get('[data-status]').attributes('data-status')).toBe('scheduled')
    expect(banner.find('[data-test="activity-change-cancel"]').exists()).toBe(true)
  })

  it('enseña el más reciente con estado distinto de `none`', async () => {
    const { w } = await mountBanner({
      list: [
        changeNotice({ uuid: 'C3', created_at: '2099-12-11T18:00:00Z', status: 'none' }),
        changeNotice({
          uuid: 'C2',
          created_at: '2099-12-11T17:30:00Z',
          status: 'day_sheet',
          due_at: null,
        }),
        changeNotice(),
      ],
    })
    expect(w.get('[data-test="activity-change-headline"]').text()).toBe(
      'Irá actualizado en el Day Sheet de esta noche'
    )
  })

  it('sent: automático, por ti y con fallos', async () => {
    const sent = changeNotice({
      status: 'partial',
      released_via: 'auto',
      due_at: null,
      counts: { ...changeNotice().counts, pending: 0, sent: 2, failed: 1 },
    })
    const { w } = await mountBanner({ list: [sent] })
    const text = w.get('[data-test="activity-change-headline"]').text()
    expect(text).toContain('Avisado automáticamente a 3 personas')
    expect(text).toContain('1 sin entregar')
    expect(w.get('[data-test="activity-change-banner"] [data-status]').attributes('data-status')).toBe('failed')
    expect(w.get('[data-test="activity-change-detail"]').text()).toBe('Ver detalle')
  })

  it('sent por el TM: «Enviado por ti a…»', async () => {
    const sent = changeNotice({
      status: 'sent',
      released_via: 'app',
      due_at: null,
      counts: { ...changeNotice().counts, pending: 0, sent: 1 },
    })
    const { w } = await mountBanner({ list: [sent] })
    expect(w.get('[data-test="activity-change-headline"]').text()).toBe(
      'Enviado por ti a 1 persona'
    )
  })

  it('held (manual): avisos preparados, resumen con recordatorios movidos y «Enviar»', async () => {
    const sentDetail = changeDetail({
      ...heldNotice(),
      status: 'pending',
      channel_note: 'email_fallback',
      counts: { ...heldNotice().counts, held: 0, pending: 1 },
    })
    const { w, fn } = await mountBanner({
      list: [heldNotice()],
      detail: heldDetail(),
      sendResponse: jsonResponse(sentDetail),
    })
    const banner = w.get('[data-test="activity-change-banner"]')
    expect(banner.text()).toContain('Hay 1 aviso preparado para 1 persona')
    expect(banner.get('[data-test="activity-change-reminder"]').text()).toBe(
      'Recordatorio de 2 h: 14:00H → 15:00H'
    )
    expect(banner.text()).toContain('Ana Pérez')
    await banner.get('[data-test="activity-change-send"]').trigger('click')
    await flushPromises()
    expect(calls(fn, '/C1/send/')[0][1]?.method).toBe('POST')
    // Tras enviar, el banner pasa a «en espera» y avisa de que sale por email.
    expect(w.get('[data-test="activity-change-email-fallback"]').text()).toBe(
      'Saldrán por email: no queda cupo de WhatsApp'
    )
  })

  it('«Descartar» pide confirmación y llama a cancel/', async () => {
    const { w, fn } = await mountBanner({
      list: [heldNotice()],
      detail: heldDetail(),
      cancelResponse: jsonResponse(
        changeDetail({ ...heldNotice(), status: 'cancelled', people: [] })
      ),
    })
    await w.get('[data-test="activity-change-discard"]').trigger('click')
    const confirm = w.get('[data-test="change-notice-confirm"]')
    expect(confirm.text()).toContain('¿Descartar estos avisos?')
    expect(calls(fn, '/cancel/')).toHaveLength(0)
    await w.get('[data-test="change-notice-confirm-ok"]').trigger('click')
    await flushPromises()
    expect(calls(fn, '/C1/cancel/')).toHaveLength(1)
    expect(w.get('[data-test="activity-change-headline"]').text()).toContain('Aviso cancelado')
  })

  it('«Cancelar envío» con confirmación; Escape la cierra sin cancelar', async () => {
    const { w, fn } = await mountBanner({ list: [changeNotice()] })
    await w.get('[data-test="activity-change-cancel"]').trigger('click')
    expect(w.get('[data-test="change-notice-confirm"]').text()).toContain(
      '¿Cancelar este aviso? Los recordatorios saldrán igualmente a su hora.'
    )
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(w.find('[data-test="change-notice-confirm"]').exists()).toBe(false)
    expect(calls(fn, '/cancel/')).toHaveLength(0)
  })

  it('409 nothing_held: «Ya no hay nada pendiente», nunca el código', async () => {
    const { w } = await mountBanner({
      list: [heldNotice()],
      detail: heldDetail(),
      sendResponse: jsonResponse(wrappedError('nothing_held'), 409),
    })
    await w.get('[data-test="activity-change-send"]').trigger('click')
    await flushPromises()
    const err = w.get('[data-test="activity-change-error"]').text()
    expect(err).toBe('Ya no hay nada pendiente')
    expect(err).not.toContain('nothing_held')
  })

  it('sin permiso (403) no pinta nada ni rompe la ficha', async () => {
    stubFetch(() => jsonResponse({ detail: 'x' }, 403))
    const w = mount(ActivityChangeNotices, {
      props: { activityUuid: 'A1', tourUuid: 'T1' },
      global: { plugins: [i18n], stubs: { ChangeNoticeSheet: true } },
    })
    await flushPromises()
    expect(w.find('[data-test="activity-change-notices"]').exists()).toBe(false)
  })

  describe('«Avisar a alguien más»', () => {
    it('visible con algún cambio registrado y la actividad sin empezar', async () => {
      const { w } = await mountBanner({ list: [changeNotice({ status: 'none' })] })
      expect(w.find('[data-test="activity-change-banner"]').exists()).toBe(false)
      expect(w.find('[data-test="activity-notify-extra"]').exists()).toBe(true)
    })

    it('oculto si la actividad ya ha empezado (reloj de luxon fijado)', async () => {
      const { w } = await mountBanner({
        list: [changeNotice()],
        scheduledAt: '2099-12-11T16:59:00Z',
      })
      expect(w.find('[data-test="activity-notify-extra"]').exists()).toBe(false)
    })

    it('oculto si solo hay cambios de personas', async () => {
      const { w } = await mountBanner({ list: [changeNotice({ kind: 'audience', status: 'none' })] })
      expect(w.find('[data-test="activity-notify-extra"]').exists()).toBe(false)
    })

    async function openAndPick(w: Awaited<ReturnType<typeof mountBanner>>['w']) {
      await w.get('[data-test="activity-notify-extra"]').trigger('click')
      await w.get('[data-test="tour-contact-search"]').setValue('ma')
      await new Promise((r) => setTimeout(r, 350))
      await flushPromises()
      await w.findAll('[data-test="tour-contact-option"]')[0].trigger('click')
    }

    it('modal con resumen, buscador, envío y aviso con `skipped`', async () => {
      const { w, fn } = await mountBanner({
        list: [changeNotice({ status: 'none' })],
        notifyResponse: jsonResponse(
          {
            change: changeDetail({ status: 'sent', released_via: 'app' }),
            sent: [{ contact_uuid: 'K1', channel: 'whatsapp' }],
            skipped: [{ contact_uuid: 'K9', reason: 'already_notified' }],
          },
          201
        ),
      })
      await w.get('[data-test="activity-notify-extra"]').trigger('click')
      const modal = w.get('[data-test="notify-extra-modal"]')
      expect(modal.get('[data-test="notify-extra-summary"]').text()).toBe(
        'Antes: 12/12 a las 15:00 · Hotel Arts · Ahora: 12/12 a las 16:00 · Hotel Arts'
      )
      expect(modal.text()).toContain('Recibirán este aviso ahora.')
      expect(document.activeElement?.id).toBe('notify-extra-title')
      await w.get('[data-test="tour-contact-search"]').setValue('ma')
      await new Promise((r) => setTimeout(r, 350))
      await flushPromises()
      const search = fn.mock.calls
        .map(([u]) => new URL(String(u)))
        .find((u) => u.pathname === '/api/contacts/')
      expect(search?.searchParams.get('tour')).toBe('T1')
      expect(search?.searchParams.get('search')).toBe('ma')
      await w.findAll('[data-test="tour-contact-option"]')[0].trigger('click')
      // Ya elegido: no se vuelve a ofrecer.
      expect(w.findAll('[data-test="tour-contact-option"]').map((o) => o.text())).not.toContain(
        'Marta Ruiz'
      )
      await w.get('[data-test="notify-extra-send"]').trigger('click')
      await flushPromises()
      const body = JSON.parse(String(calls(fn, '/notify/')[0][1]?.body))
      expect(body).toEqual({ activity: 'A1', contacts: ['K1'] })
      expect(w.find('[data-test="notify-extra-modal"]').exists()).toBe(false)
      expect(w.get('[data-test="activity-notify-extra-ok"]').text()).toBe(
        'Enviado a 1 · 1 ya lo habían recibido'
      )
    })

    it('cancelada: «Cancelada, prevista el …»', async () => {
      const { w } = await mountBanner({
        list: [changeNotice({ kind: 'cancelled', status: 'none', after_line: 'Cancelada' })],
      })
      await w.get('[data-test="activity-notify-extra"]').trigger('click')
      expect(w.get('[data-test="notify-extra-summary"]').text()).toBe(
        'Cancelada, prevista el 12/12 a las 15:00 · Hotel Arts'
      )
    })

    it.each([
      ['no_change_recorded', 'Esta actividad no tiene cambios registrados que avisar'],
      ['activity_started', 'La actividad ya ha empezado'],
    ])('mapea %s', async (code, text) => {
      const { w } = await mountBanner({
        list: [changeNotice({ status: 'none' })],
        notifyResponse: jsonResponse(wrappedError(code), 409),
      })
      await openAndPick(w)
      await w.get('[data-test="notify-extra-send"]').trigger('click')
      await flushPromises()
      expect(w.get('[data-test="notify-extra-error"]').text()).toBe(text)
    })

    it('400 sin código conocido: texto propio, no el de DRF', async () => {
      const { w } = await mountBanner({
        list: [changeNotice({ status: 'none' })],
        notifyResponse: jsonResponse({ contacts: ['Ensure this field has no more than 20 elements.'] }, 400),
      })
      await openAndPick(w)
      await w.get('[data-test="notify-extra-send"]').trigger('click')
      await flushPromises()
      expect(w.get('[data-test="notify-extra-error"]').text()).toBe(
        'No se ha podido enviar el aviso.'
      )
    })
  })
})
