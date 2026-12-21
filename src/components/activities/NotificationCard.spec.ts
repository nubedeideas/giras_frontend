import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import type { NotificationListItem, NotificationRecipient } from '@/composables/useNotifications'
import NotificationCard from './NotificationCard.vue'

function notification(over: Partial<NotificationListItem> = {}): NotificationListItem {
  return {
    uuid: 'N1',
    title: 'Recordatorio prueba de sonido',
    notification_type: 'reminder',
    channel: 'whatsapp',
    priority: 'normal',
    status: 'scheduled',
    sender_name: 'Oscar',
    recipient_count: 1,
    confirmed_count: 0,
    confirmable: false,
    scheduled_for: '2027-03-03T18:00:00Z',
    send_timezone: 'Europe/Madrid',
    sent_at: null,
    created_at: '2027-03-01T10:00:00Z',
    ...over,
  }
}

const recipient: NotificationRecipient = {
  contact_uuid: 'C1',
  contact_name: 'Ana Pérez',
  contact_email: 'ana@example.com',
  contact_phone: '+34600000000',
  email: null,
  phone: null,
  status: 'pending',
  sent_at: null,
  delivered_at: null,
  read_at: null,
  confirmed_at: null,
  error_message: null,
  attempts: 0,
  external_id: '',
  recipient_display: 'Ana Pérez',
  reminder_count: 0,
  last_reminded_at: null,
  last_reminder_error: '',
  created_at: '2027-03-01T10:00:00Z',
}

async function mountExpanded(n: NotificationListItem, isTourManager: boolean) {
  const w = mount(NotificationCard, {
    props: { notification: n, activityUuid: 'A1', isTourManager },
    global: {
      plugins: [i18n],
      stubs: {
        AddContactsToNotificationModal: true,
        EditNotificationModal: true,
        EditRecipientModal: true,
        RemindUnconfirmedButton: true,
      },
    },
  })
  await w.find('button').trigger('click')
  await flushPromises()
  return w
}

const ACTIONS = ['Editar', 'Agregar contactos', 'Enviar ahora', 'Cancelar', 'Eliminar']

beforeEach(() => {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input) =>
      Promise.resolve(
        String(input).includes('/notifications/N1/contacts/')
          ? jsonResponse([recipient])
          : jsonResponse({}, 404)
      )
    )
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('NotificationCard: solo el TM gestiona', () => {
  it('can_manage=false: sin acciones, aviso de solo lectura y destinatarios no editables', async () => {
    const w = await mountExpanded(notification({ can_manage: false }), true)
    for (const label of ACTIONS) expect(w.text()).not.toContain(label)
    expect(w.find('[data-testid="notification-read-only"]').text()).toBe(
      'Solo lectura: la gestiona el tour manager de la gira.'
    )
    const row = w.find('[data-testid="notification-recipient"]')
    expect(row.exists()).toBe(true)
    expect(row.element.tagName).toBe('DIV')
    await row.trigger('click')
    expect(w.findComponent({ name: 'EditRecipientModal' }).exists()).toBe(false)
  })

  it('can_manage=false oculta también el recordatorio a quien no ha confirmado', async () => {
    const w = await mountExpanded(
      notification({
        can_manage: false,
        status: 'sent',
        confirmable: true,
        confirmed_count: 0,
        recipient_count: 1,
        sent_at: '2027-03-01T10:00:00Z',
      }),
      true
    )
    expect(w.findComponent({ name: 'RemindUnconfirmedButton' }).exists()).toBe(false)
  })

  it('can_manage=true: acciones según el estado y destinatarios editables', async () => {
    const w = await mountExpanded(notification({ can_manage: true }), false)
    for (const label of ACTIONS) expect(w.text()).toContain(label)
    expect(w.find('[data-testid="notification-read-only"]').exists()).toBe(false)
    expect(w.find('[data-testid="notification-recipient"]').element.tagName).toBe('BUTTON')
  })

  it('sin can_manage (backend anterior) decide si el usuario es TM de la gira', async () => {
    const crew = await mountExpanded(notification(), false)
    for (const label of ACTIONS) expect(crew.text()).not.toContain(label)
    expect(crew.find('[data-testid="notification-read-only"]').exists()).toBe(true)

    const tm = await mountExpanded(notification(), true)
    expect(tm.text()).toContain('Enviar ahora')
    expect(tm.find('[data-testid="notification-read-only"]').exists()).toBe(false)
  })

  it('un 403 al enviar pinta el texto i18n, no el mensaje del backend', async () => {
    const w = await mountExpanded(notification({ can_manage: true }), true)
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse(
        {
          success: false,
          error: { message: 'Solo el tour manager de la gira…', status_code: 403, details: {} },
        },
        403
      )
    )
    const send = w.findAll('button').find((b) => b.text().includes('Enviar ahora'))!
    await send.trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Solo el tour manager puede gestionar esta notificación.')
    expect(w.text()).not.toContain('Solo el tour manager de la gira…')
  })
  const coded = (code: string) =>
    jsonResponse(
      {
        success: false,
        error: { message: 'Bad request', status_code: 400, details: { code: [code] } },
      },
      400
    )

  it('400 no_pending_recipients al enviar: mensaje accionable', async () => {
    const w = await mountExpanded(notification({ can_manage: true }), true)
    vi.mocked(fetch).mockResolvedValueOnce(coded('no_pending_recipients'))
    await w.findAll('button').find((b) => b.text().includes('Enviar ahora'))!.trigger('click')
    await flushPromises()
    expect(w.text()).toContain('No queda ningún destinatario pendiente de envío')
    expect(w.text()).not.toContain('no_pending_recipients')
  })

  it('400 cancel_before_delete al borrar: pide cancelar antes', async () => {
    const w = await mountExpanded(notification({ can_manage: true }), true)
    await w.findAll('button').find((b) => b.text().includes('Eliminar'))!.trigger('click')
    vi.mocked(fetch).mockResolvedValueOnce(coded('cancel_before_delete'))
    await w.findAll('button').find((b) => b.text().includes('Confirmar'))!.trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Cancela la notificación antes de eliminarla.')
  })

  it('400 sin código conocido al enviar: texto genérico', async () => {
    const w = await mountExpanded(notification({ can_manage: true }), true)
    vi.mocked(fetch).mockResolvedValueOnce(coded('otro_codigo'))
    await w.findAll('button').find((b) => b.text().includes('Enviar ahora'))!.trigger('click')
    await flushPromises()
    expect(w.text()).toContain('No se ha podido enviar la notificación.')
    expect(w.text()).not.toContain('Bad request')
  })
})

describe('NotificationCard: también en Wallet (W5, B-3)', () => {
  function stubRecipients(list: NotificationRecipient[]) {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input) =>
        Promise.resolve(
          String(input).includes('/notifications/N1/contacts/')
            ? jsonResponse(list)
            : jsonResponse({}, 404)
        )
      )
    )
  }

  it('in_wallet true: marca «También en Wallet» sin cambiar el chip de estado', async () => {
    stubRecipients([{ ...recipient, status: 'sent', in_wallet: true }])
    const w = await mountExpanded(notification(), true)
    const row = w.get('[data-testid="notification-recipient"]')
    expect(row.get('[data-testid="recipient-in-wallet"]').text()).toBe('También en Wallet')
    stubRecipients([{ ...recipient, status: 'sent', in_wallet: false }])
    const plain = await mountExpanded(notification(), true)
    const plainRow = plain.get('[data-testid="notification-recipient"]')
    // El chip y el punto son los mismos con y sin la marca
    const squash = (x: string) => x.replace(/\s+/g, '')
    expect(squash(row.text().replace('También en Wallet', ''))).toBe(squash(plainRow.text()))
  })

  it.each([
    ['false', false],
    ['ausente', undefined],
  ])('in_wallet %s: sin marca', async (_n, inWallet) => {
    stubRecipients([{ ...recipient, in_wallet: inWallet }])
    const w = await mountExpanded(notification(), true)
    expect(w.find('[data-testid="notification-recipient"]').exists()).toBe(true)
    expect(w.find('[data-testid="recipient-in-wallet"]').exists()).toBe(false)
  })
})
