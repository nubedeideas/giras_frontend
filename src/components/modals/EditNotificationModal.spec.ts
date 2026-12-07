import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import type { Notification } from '@/composables/useNotifications'
import type { NotificationTemplateListItem } from '@/composables/useNotificationTemplates'
import EditNotificationModal from './EditNotificationModal.vue'

function notification(over: Partial<Notification> = {}): Notification {
  return {
    uuid: 'N1',
    title: 'Recordatorio del show',
    message: '',
    notification_type: 'show_reminder',
    channel: 'whatsapp',
    priority: 'normal',
    status: 'scheduled',
    tour: 'T1',
    tour_name: 'Gira',
    event: null,
    activity: 'A1',
    template: { uuid: 'TPL1', name: 'Recordatorio show', slug: 'show_reminder' },
    sender: null,
    sender_name: null,
    scheduled_for: '2026-12-10T18:00:00+01:00',
    send_timezone: 'Europe/Madrid',
    sent_at: null,
    metadata: null,
    recipients: [],
    recipient_count: 0,
    sent_count: 0,
    failed_count: 0,
    confirmed_count: 0,
    confirmable: false,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    ...over,
  }
}

function template(uuid: string, name: string, over: Partial<NotificationTemplateListItem> = {}) {
  return {
    uuid,
    name,
    slug: uuid.toLowerCase(),
    notification_type: 'show_reminder',
    channel: 'whatsapp',
    is_active: true,
    is_default: false,
    twilio_template_sid: 'HX1',
    ...over,
  } as NotificationTemplateListItem
}

const TEMPLATES = [
  template('TPL1', 'Recordatorio show'),
  template('TPL2', 'Recordatorio corto', { is_default: true }),
  template('MAIL', 'Email', { channel: 'email' }),
]

/** Mock por URL: GET del detalle, listado de plantillas y PATCH (respuesta configurable). */
function stubApi(n: Notification, patch: () => Response = () => jsonResponse(n)) {
  const fn = vi.fn<typeof fetch>((input, init) => {
    const url = String(input)
    if (url.includes('/notifications/templates/')) {
      return Promise.resolve(
        jsonResponse({ count: TEMPLATES.length, next: null, previous: null, results: TEMPLATES })
      )
    }
    if (url.includes('/notifications/N1/')) {
      return Promise.resolve(init?.method === 'PATCH' ? patch() : jsonResponse(n))
    }
    return Promise.resolve(jsonResponse({}, 404))
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function patchBody(fn: ReturnType<typeof stubApi>): Record<string, unknown> {
  const call = fn.mock.calls.find(([, init]) => init?.method === 'PATCH')
  if (!call) throw new Error('sin PATCH')
  return JSON.parse(String(call[1]!.body))
}

async function mountOpen() {
  const w = mount(EditNotificationModal, {
    props: { show: false, notificationUuid: 'N1' },
    global: { plugins: [i18n] },
  })
  await w.setProps({ show: true })
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('EditNotificationModal › plantilla de WhatsApp (spec 2026-12-07 T)', () => {
  it('sin cambiar la plantilla, el PATCH no lleva `template`', async () => {
    const fn = stubApi(notification())
    const w = await mountOpen()
    await w.get('[data-test="edit-notif-save"]').trigger('click')
    await flushPromises()
    expect(patchBody(fn)).not.toHaveProperty('template')
    expect(w.emitted('saved')).toHaveLength(1)
  })

  it('al cambiarla, el PATCH lleva el uuid nuevo', async () => {
    const fn = stubApi(notification())
    const w = await mountOpen()
    await w.get('[data-test="edit-notif-template"]').setValue('TPL2')
    await w.get('[data-test="edit-notif-save"]').trigger('click')
    await flushPromises()
    expect(patchBody(fn).template).toBe('TPL2')
  })

  it('no ofrece «Sin template»; solo plantillas de WhatsApp, con etiqueta i18n', async () => {
    stubApi(notification())
    const w = await mountOpen()
    expect(w.text()).not.toContain('Sin template')
    expect(w.text()).toContain('Plantilla de WhatsApp')
    const options = w.findAll('[data-test="edit-notif-template"] option')
    expect(options.map((o) => o.attributes('value'))).toEqual(['TPL1', 'TPL2'])
    expect(options[1].text()).toBe('Recordatorio corto (predeterminada)')
  })

  it('sin plantilla: arranca en «Elige una plantilla» deshabilitada y no manda `template`', async () => {
    const fn = stubApi(notification({ template: null }))
    const w = await mountOpen()
    const placeholder = w.findAll('[data-test="edit-notif-template"] option')[0]
    expect(placeholder.text()).toBe('Elige una plantilla')
    expect(placeholder.attributes('disabled')).toBeDefined()
    await w.get('[data-test="edit-notif-save"]').trigger('click')
    await flushPromises()
    expect(patchBody(fn)).not.toHaveProperty('template')
  })

  it('la plantilla actual fuera del listado (inactiva) sigue en el selector', async () => {
    stubApi(notification({ template: { uuid: 'OLD', name: 'Antigua', slug: 'old' } }))
    const w = await mountOpen()
    const select = w.get('[data-test="edit-notif-template"]').element as HTMLSelectElement
    expect(select.value).toBe('OLD')
  })

  it('un 400 template_not_editable pinta su texto, nunca el código crudo', async () => {
    stubApi(notification(), () =>
      jsonResponse(
        {
          success: false,
          error: {
            message: 'Esta notificación ya no admite cambiar de plantilla.',
            status_code: 400,
            details: {
              template: ['Esta notificación ya no admite cambiar de plantilla.'],
              code: ['template_not_editable'],
            },
          },
        },
        400
      )
    )
    const w = await mountOpen()
    await w.get('[data-test="edit-notif-template"]').setValue('TPL2')
    await w.get('[data-test="edit-notif-save"]').trigger('click')
    await flushPromises()
    expect(w.text()).toContain(String(i18n.global.t('notif.errors.template_not_editable')))
    expect(w.text()).not.toContain('template_not_editable')
    expect(w.emitted('saved')).toBeUndefined()
  })

  it('un 400 scheduled_in_past al cambiar la hora pinta su texto, no el genérico', async () => {
    stubApi(notification(), () =>
      jsonResponse(
        {
          success: false,
          error: {
            message: 'La fecha programada debe ser futura.',
            status_code: 400,
            details: {
              scheduled_for: ['La fecha programada debe ser futura.'],
              code: ['scheduled_in_past'],
            },
          },
        },
        400
      )
    )
    const w = await mountOpen()
    await w.get('[data-test="edit-notif-save"]').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('La hora de envío ya ha pasado. Elige una hora futura.')
    expect(w.text()).not.toContain('No se han podido guardar los cambios')
    expect(w.text()).not.toContain('scheduled_in_past')
  })

  it('un 400 sin código conocido pinta el texto genérico, no el de DRF', async () => {
    stubApi(notification(), () => jsonResponse({ title: ['This field may not be blank.'] }, 400))
    const w = await mountOpen()
    await w.get('[data-test="edit-notif-save"]').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('No se han podido guardar los cambios. Inténtalo de nuevo.')
    expect(w.text()).not.toContain('This field may not be blank')
  })
})
