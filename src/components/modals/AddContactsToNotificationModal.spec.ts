import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import type { ContactListItem } from '@/composables/useNotifications'
import AddContactsToNotificationModal from './AddContactsToNotificationModal.vue'

function contact(uuid: string, name: string): ContactListItem {
  return {
    uuid,
    full_name: name,
    first_name: name,
    last_name: '',
    company_name: '',
    primary_email: `${uuid}@example.com`,
    primary_phone: '+34600000000',
    role: null,
  }
}

const CONTACTS = [contact('C1', 'Ana'), contact('C2', 'Bea')]

function stubApi(add: () => Response) {
  const fn = vi.fn<typeof fetch>((input) => {
    const url = String(input)
    if (url.includes('/notifications/N1/contacts/add/')) return Promise.resolve(add())
    if (url.includes('/notifications/N1/')) return Promise.resolve(jsonResponse({ uuid: 'N1', tour: null }))
    if (url.includes('/notifications/groups/')) {
      return Promise.resolve(jsonResponse({ count: 0, next: null, previous: null, results: [] }))
    }
    if (url.includes('/contacts/')) return Promise.resolve(jsonResponse(CONTACTS))
    return Promise.resolve(jsonResponse({}, 404))
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

async function mountOpen() {
  const w = mount(AddContactsToNotificationModal, {
    props: { show: false, notificationUuid: 'N1', channel: 'whatsapp' as const },
    global: { plugins: [i18n] },
  })
  await w.setProps({ show: true })
  await flushPromises()
  return w
}

function row(w: Awaited<ReturnType<typeof mountOpen>>, name: string) {
  const found = w.findAll('button').find((b) => b.text().includes(name))
  if (!found) throw new Error(`sin fila ${name}`)
  return found
}

function saveButton(w: Awaited<ReturnType<typeof mountOpen>>) {
  return w.get('[data-test="add-selected"]')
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

describe('AddContactsToNotificationModal › contact_not_in_tour', () => {
  it('desmarca y señala los rechazados de details.contacts', async () => {
    stubApi(() =>
      jsonResponse(
        {
          success: false,
          error: {
            message: 'Validation failed',
            status_code: 400,
            details: {
              recipient_contacts: ['Algunos contactos no son de esta gira o no existen.'],
              contacts: ['C2'],
              code: ['contact_not_in_tour'],
            },
          },
        },
        400
      )
    )
    const w = await mountOpen()
    await row(w, 'Ana').trigger('click')
    await row(w, 'Bea').trigger('click')
    await saveButton(w).trigger('click')
    await flushPromises()

    expect(row(w, 'Bea').attributes('data-rejected')).toBe('true')
    expect(row(w, 'Bea').classes()).not.toContain('bg-acid-dim')
    expect(row(w, 'Ana').classes()).toContain('bg-acid-dim')
    expect(w.text()).toContain('Hemos desmarcado 1 contacto que no es de la gira')
    expect(w.text()).not.toContain('contact_not_in_tour')
    expect(w.emitted('added')).toBeUndefined()
  })

  it('400 sin código conocido: texto genérico, no el mensaje crudo', async () => {
    stubApi(() => jsonResponse({ contact_uuids: ['This field is required.'] }, 400))
    const w = await mountOpen()
    await row(w, 'Ana').trigger('click')
    await saveButton(w).trigger('click')
    await flushPromises()
    expect(w.text()).toContain('No se han podido añadir los contactos')
    expect(w.text()).not.toContain('This field is required')
  })
})
