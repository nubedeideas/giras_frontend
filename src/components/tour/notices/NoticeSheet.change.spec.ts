import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch, stubMatchMedia, wrappedError } from '@/test/reminders'
import { changeNotice, groupedNotice, preview } from '@/test/notices'
import type { Notice, NoticeDetail, NoticePreview } from '@/composables/useNotices'
import { useNoticesStore } from '@/stores/notices'
import NoticeSheet from './NoticeSheet.vue'

// Hoja de un aviso de cambio o cancelación (plantillas v2, §4.4).

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
})

function emailPreview(over: Partial<NoticePreview> = {}): NoticePreview {
  return preview({
    channel: 'email',
    template_slug: null,
    editable_keys: [
      { key: 'title', max_length: 120, value: 'Cambio en «Show»' },
      { key: 'message', max_length: 1000, value: 'Cambio en «Show».' },
    ],
    rendered: { title: 'Cambio en «Show»', body: 'Cambio en «Show».' },
    variables: null,
    allowed_channels: ['email', 'in_app'],
    allowed_templates: [],
    ...over,
  })
}

function detail(base: Notice, p: NoticePreview): NoticeDetail {
  return {
    ...base,
    selection: { use_activity_audience: true, groups: [], contacts: [], excluded_contacts: [] },
    preview: p,
  }
}

async function mountSheet(uuid: string) {
  const w = mount(NoticeSheet, {
    props: { show: true, noticeUuid: uuid, tourUuid: 'T1', drafts: {} },
    global: { plugins: [i18n] },
  })
  await flushPromises()
  return w
}

describe('NoticeSheet › cambios de actividad', () => {
  it('cambio sin plantilla aprobada: Antes/Ahora, campos cambiados y WhatsApp no ofrecido', async () => {
    stubFetch(() => jsonResponse(detail(changeNotice(), emailPreview())))
    const w = await mountSheet('NC1')
    expect(w.get('[data-test="notice-origin"]').text()).toBe('Cambio de actividad')
    expect(w.get('[data-test="notice-summary"]').text()).toBe(
      'Antes: sáb 12 dic · 21:00H · Sala Apolo · Ahora: sáb 12 dic · 22:00H · Sala Apolo'
    )
    expect(w.get('[data-test="notice-changed-fields"]').text()).toBe(
      'Ha cambiado: hora de inicio, hora de fin'
    )
    expect(w.find('[data-test="notice-channel-whatsapp"]').exists()).toBe(false)
    expect(w.get('[data-test="notice-channel-note"]').text()).toBe(
      'El aviso por WhatsApp estará disponible cuando Meta apruebe la plantilla'
    )
  })

  it('cambio con WhatsApp: «Nota para el equipo» editable con contador de 120 y sin nota', async () => {
    const p = preview({
      channel: 'whatsapp',
      template_slug: 'whatsapp_activity_changed',
      editable_keys: [{ key: 'activity_note_line', max_length: 120, value: '' }],
      allowed_channels: ['whatsapp', 'email', 'in_app'],
      allowed_templates: [
        { slug: 'whatsapp_activity_changed', name: 'Cambio', approved: true },
      ],
    })
    stubFetch(() => jsonResponse(detail(changeNotice({ channel: 'whatsapp' }), p)))
    const w = await mountSheet('NC1')
    expect(w.find('[data-test="notice-channel-note"]').exists()).toBe(false)
    const field = w.get('[data-test="notice-field-activity_note_line"]')
    expect(field.attributes('maxlength')).toBe('120')
    expect(w.text()).toContain('Nota para el equipo')
    expect(w.text()).toContain('0/120')
  })

  it('agrupado: una fila por actividad (canceladas tachadas) y sin nota de WhatsApp', async () => {
    stubFetch(() => jsonResponse(detail(groupedNotice(), emailPreview())))
    const w = await mountSheet('NG1')
    const rows = w.findAll('[data-test="notice-grouped-item"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toBe('Show · antes 21:00H → ahora 22:00H')
    expect(rows[1].attributes('data-kind')).toBe('cancelled')
    expect(rows[1].get('.line-through').text()).toBe('Prensa')
    expect(w.find('[data-test="notice-channel-note"]').exists()).toBe(false)
  })

  it('409 activity_unavailable al enviar: mensaje propio y se refresca el listado', async () => {
    const store = useNoticesStore()
    const fn = stubFetch((url, init) => {
      if (url.pathname.endsWith('/send/') && init?.method === 'POST') {
        return wrappedError(
          409,
          'activity_unavailable',
          'activity',
          'La actividad ya no está disponible.'
        )
      }
      if (url.pathname === '/api/notifications/notices/') {
        return jsonResponse({ count: 0, next: null, previous: null, results: [] })
      }
      return jsonResponse(detail(changeNotice(), emailPreview()))
    })
    store.reset('T1')
    const w = await mountSheet('NC1')
    await w.get('[data-test="notice-send"]').trigger('click')
    await w.get('[data-test="notice-confirm-send-yes"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="notice-action-error"]').text()).toBe(
      'La actividad ya no está disponible.'
    )
    const listCalls = fn.mock.calls.filter(
      ([u, init]) =>
        (init?.method ?? 'GET') === 'GET' &&
        new URL(String(u)).pathname === '/api/notifications/notices/'
    )
    expect(listCalls.length).toBeGreaterThanOrEqual(1)
  })
})
