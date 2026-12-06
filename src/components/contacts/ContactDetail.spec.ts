import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import type { Contact } from '@/types'
import { useContactsStore } from '@/stores/contacts'
import ContactDetail from './ContactDetail.vue'

function listItem(over: Partial<Contact> = {}): Contact {
  return {
    uuid: 'c1',
    contact_type: 'person',
    first_name: 'Ana',
    last_name: 'Pérez',
    full_name: 'Ana Pérez',
    primary_email: 'ana@x.es',
    primary_phone: '+34600000001',
    is_favorite: false,
    is_emergency: false,
    ...over,
  }
}

function detail(over: Partial<Contact> = {}): Contact {
  return {
    ...listItem(),
    phones: [{ id: 7, phone: '+34915550000', label: 'work', is_primary: false }],
    emails: [],
    phone_options: [
      { phone: '+34600000001', label: '', is_primary: true, status: 'valid' },
      { phone: '+34915550000', label: 'work', is_primary: false, status: 'not_mobile' },
    ],
    ...over,
  }
}

const SWAPPED = detail({
  primary_phone: '+34915550000',
  phones: [{ id: 8, phone: '+34600000001', label: 'other', is_primary: false }],
  phone_options: [
    { phone: '+34915550000', label: '', is_primary: true, status: 'not_mobile' },
    { phone: '+34600000001', label: 'other', is_primary: false, status: 'valid' },
  ],
})

type Handler = (init: RequestInit) => Response | Promise<Response>

function stubApi(opts: { detail?: Handler; setPrimary?: Handler; history?: unknown[] } = {}) {
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input))
    const path = url.pathname.replace(/^\/api/, '')
    if (path === '/notifications/reports/contact-history/') {
      const results = opts.history ?? []
      return jsonResponse({ count: results.length, next: null, previous: null, results })
    }
    if (path === '/contacts/c1/set-primary-phone/') {
      return opts.setPrimary ? opts.setPrimary(init ?? {}) : jsonResponse({}, 500)
    }
    if (path === '/contacts/c1/') {
      return opts.detail ? opts.detail(init ?? {}) : jsonResponse(detail())
    }
    if (path === '/contacts/c2/') {
      return jsonResponse(detail({ uuid: 'c2', first_name: 'Luis', full_name: 'Luis Pérez' }))
    }
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function mountDetail() {
  return mount(ContactDetail, {
    props: { contact: listItem() },
    global: { plugins: [i18n] },
  })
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

describe('ContactDetail: teléfono para los avisos', () => {
  it('pinta cada teléfono con su estado y la ayuda del principal', async () => {
    stubApi()
    const w = mountDetail()
    await flushPromises()
    const rows = w.findAll('[data-testid="contact-phone-option"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('+34600000001')
    expect(rows[0].text()).toContain('Móvil')
    expect(rows[0].text()).toContain('Recibe los avisos por WhatsApp')
    expect(rows[0].find('[data-testid="contact-use-for-notices"]').exists()).toBe(false)
    expect(rows[1].text()).toContain('Fijo: WhatsApp no llegará')
    expect(rows[1].find('[data-status="pending"]').exists()).toBe(true)
    expect(rows[1].text()).toContain('Usar para los avisos')
  })

  it('«Usar para los avisos» llama a set-primary-phone y actualiza la ficha y el store', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const fn = stubApi({
      setPrimary: async () => {
        await gate
        return jsonResponse(SWAPPED)
      },
    })
    const store = useContactsStore()
    store.contacts = [listItem()]
    const w = mountDetail()
    await flushPromises()
    const btn = w.get('[data-testid="contact-use-for-notices"]')
    await btn.trigger('click')
    // En curso: la acción queda desactivada.
    expect(w.get('[data-testid="contact-use-for-notices"]').attributes('disabled')).toBeDefined()
    release()
    await flushPromises()

    const call = fn.mock.calls.find(([u]) => String(u).includes('set-primary-phone'))
    expect(call?.[1]?.method).toBe('POST')
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ phone: '+34915550000' })
    const rows = w.findAll('[data-testid="contact-phone-option"]')
    expect(rows[0].text()).toContain('+34915550000')
    expect(rows[0].text()).toContain('Recibe los avisos por WhatsApp')
    expect(store.contacts[0].primary_phone).toBe('+34915550000')
  })

  it('un 400 de phone_not_found enseña el texto i18n, no el código ni el mensaje crudo', async () => {
    stubApi({
      setPrimary: () =>
        jsonResponse(
          {
            success: false,
            error: {
              message: 'Error de validación',
              status_code: 400,
              details: { phone: ['Ese teléfono no es de este contacto.'] },
            },
          },
          400
        ),
    })
    const w = mountDetail()
    await flushPromises()
    await w.get('[data-testid="contact-use-for-notices"]').trigger('click')
    await flushPromises()
    const err = w.get('[data-testid="contact-phone-error"]').text()
    expect(err).toBe('Ese teléfono ya no está en el contacto. Recarga la ficha.')
    expect(w.text()).not.toContain('phone_not_found')
    expect(w.text()).not.toContain('Ese teléfono no es de este contacto.')
  })

  it('con details.code manda el código: invalid_phone aunque la ficha lo diera por válido', async () => {
    stubApi({
      setPrimary: () =>
        jsonResponse(
          {
            success: false,
            error: {
              message: 'Error de validación',
              status_code: 400,
              details: { phone: ['Teléfono no válido.'], code: ['invalid_phone'] },
            },
          },
          400
        ),
    })
    const w = mountDetail()
    await flushPromises()
    await w.get('[data-testid="contact-use-for-notices"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="contact-phone-error"]').text()).toBe(
      'Ese teléfono no es válido para WhatsApp.'
    )
    expect(w.text()).not.toContain('invalid_phone')
  })

  it('un teléfono no válido no ofrece «Usar para los avisos»', async () => {
    stubApi({
      detail: () =>
        jsonResponse(
          detail({
            phone_options: [
              { phone: '+34600000001', label: '', is_primary: true, status: 'valid' },
              { phone: '123', label: 'other', is_primary: false, status: 'invalid' },
              { phone: '+34915550000', label: 'work', is_primary: false, status: 'not_mobile' },
            ],
          })
        ),
    })
    const w = mountDetail()
    await flushPromises()
    const rows = w.findAll('[data-testid="contact-phone-option"]')
    expect(rows).toHaveLength(3)
    expect(rows[1].text()).toContain('No válido')
    expect(rows[1].find('[data-testid="contact-use-for-notices"]').exists()).toBe(false)
    expect(rows[2].find('[data-testid="contact-use-for-notices"]').exists()).toBe(true)
  })

  it('cambiar de contacto con la petición en vuelo: botones libres y el store se actualiza igual', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    stubApi({
      setPrimary: async () => {
        await gate
        return jsonResponse(SWAPPED)
      },
    })
    const store = useContactsStore()
    store.contacts = [listItem(), listItem({ uuid: 'c2', first_name: 'Luis', full_name: 'Luis Pérez' })]
    const w = mountDetail()
    await flushPromises()
    await w.get('[data-testid="contact-use-for-notices"]').trigger('click')
    expect(w.get('[data-testid="contact-use-for-notices"]').attributes('disabled')).toBeDefined()

    await w.setProps({ contact: store.contacts[1] })
    await flushPromises()
    expect(w.get('[data-testid="contact-use-for-notices"]').attributes('disabled')).toBeUndefined()

    release()
    await flushPromises()
    // La ficha sigue siendo la de c2 (sin el intercambio de c1) y el store de c1 se actualiza.
    const rows = w.findAll('[data-testid="contact-phone-option"]')
    expect(rows[0].text()).toContain('+34600000001')
    expect(rows[0].text()).toContain('Recibe los avisos por WhatsApp')
    expect(w.get('[data-testid="contact-use-for-notices"]').attributes('disabled')).toBeUndefined()
    expect(store.contacts[0].primary_phone).toBe('+34915550000')
    expect(store.contacts[1].primary_phone).toBe('+34600000001')
  })

  it('un 500 enseña el texto genérico', async () => {
    stubApi({ setPrimary: () => jsonResponse({ detail: 'boom' }, 500) })
    const w = mountDetail()
    await flushPromises()
    await w.get('[data-testid="contact-use-for-notices"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="contact-phone-error"]').text()).toBe(
      'No se ha podido cambiar el teléfono principal.'
    )
  })

  it('con un solo teléfono no ofrece la acción', async () => {
    stubApi({
      detail: () =>
        jsonResponse(
          detail({
            phones: [],
            phone_options: [{ phone: '+34600000001', label: '', is_primary: true, status: 'valid' }],
          })
        ),
    })
    const w = mountDetail()
    await flushPromises()
    expect(w.findAll('[data-testid="contact-phone-option"]')).toHaveLength(1)
    expect(w.find('[data-testid="contact-use-for-notices"]').exists()).toBe(false)
  })

  it('si el detalle falla, pinta el principal de la lista sin acciones', async () => {
    stubApi({ detail: () => jsonResponse({}, 500) })
    const w = mountDetail()
    await flushPromises()
    expect(w.find('[data-testid="contact-phone-option"]').exists()).toBe(false)
    expect(w.text()).toContain('+34600000001')
  })

  it('historial: un omitido por mismo número dice a quién le llegó', async () => {
    stubApi({
      history: [
        {
          notification_uuid: 'n1',
          title: 'Day sheet',
          notification_type: 'day_sheet',
          channel: 'whatsapp',
          notification_status: 'sent',
          confirmable: false,
          tour_uuid: 'T1',
          tour_name: 'Gira',
          activity_uuid: null,
          activity_title: null,
          reference_at: '2026-12-05T22:55:00Z',
          status: 'skipped',
          sent_at: null,
          delivered_at: null,
          read_at: null,
          confirmed_at: null,
          error_message: '',
          reminder_count: 0,
          skip_reason: 'duplicate_phone',
          duplicate_of_name: 'Luis Gil',
        },
      ],
    })
    const w = mountDetail()
    await flushPromises()
    expect(w.get('[data-testid="contact-history-skipped"]').text()).toBe(
      'No enviado: le llegó a Luis Gil (mismo número)'
    )
    expect(w.text()).toContain('Mismo número')
  })
})
