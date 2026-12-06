import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import type { Contact } from '@/types'
import { useContactsStore } from '@/stores/contacts'
import ContactForm from './ContactForm.vue'

/** Contacto como llega de la lista (`ContactListSerializer`): sin `phones` ni `emails`. */
function listItem(uuid: string, over: Partial<Contact> = {}): Contact {
  return {
    uuid,
    contact_type: 'person',
    first_name: 'Ana',
    last_name: uuid,
    full_name: `Ana ${uuid}`,
    primary_email: 'ana@x.es',
    primary_phone: '+34600000001',
    is_favorite: false,
    is_emergency: false,
    ...over,
  }
}

/** Detalle con forma A: el principal en `primary_phone` y las filas solo con los extra. */
function detailA(uuid: string, over: Partial<Contact> = {}): Contact {
  return {
    ...listItem(uuid),
    phones: [{ id: 7, phone: '+34600000002', label: 'work', is_primary: false }],
    emails: [{ id: 9, email: 'ana@trabajo.es', label: 'work', is_primary: false }],
    ...over,
  }
}

type Handler = (init: RequestInit) => Response | Promise<Response>

/** fetch por URL: roles, detalle de cada contacto y PATCH. */
function stubApi(details: Record<string, Handler>, patch?: Handler) {
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/contacts/roles/')) return jsonResponse([])
    const m = /\/contacts\/([^/]+)\/$/.exec(url.pathname)
    if (m && (init?.method ?? 'GET') === 'PATCH') {
      return patch ? patch(init ?? {}) : jsonResponse({}, 500)
    }
    if (m && details[m[1]]) return details[m[1]](init ?? {})
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function patchBodies(fn: ReturnType<typeof stubApi>) {
  return fn.mock.calls
    .filter(([, init]) => init?.method === 'PATCH')
    .map(([, init]) => JSON.parse(String(init?.body)))
}

function deferred() {
  let resolve: (r: Response) => void = () => {}
  const promise = new Promise<Response>((r) => (resolve = r))
  return { promise, resolve }
}

function phoneValues(w: ReturnType<typeof mount>) {
  return w
    .findAll('[data-testid="contact-form-phone"] input')
    .map((i) => (i.element as HTMLInputElement).value)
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

describe('ContactForm', () => {
  it('carga el detalle antes de editar y deja «Guardar» desactivado mientras carga', async () => {
    const gate = deferred()
    const fn = stubApi({ c1: () => gate.promise })
    const w = mount(ContactForm, {
      props: { contact: listItem('c1') },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    expect(fn.mock.calls.some(([u]) => String(u).endsWith('/contacts/c1/'))).toBe(true)
    expect(w.find('[data-testid="contact-form-loading"]').exists()).toBe(true)
    expect(w.get('[data-testid="contact-form-save"]').attributes('disabled')).toBeDefined()

    gate.resolve(jsonResponse(detailA('c1')))
    await flushPromises()
    expect(w.find('[data-testid="contact-form-loading"]').exists()).toBe(false)
    expect(w.get('[data-testid="contact-form-save"]').attributes('disabled')).toBeUndefined()
    // Principal primero y después el extra (forma A).
    expect(phoneValues(w)).toEqual(['+34600000001', '+34600000002'])
    expect(w.get('[data-testid="contact-form-primary-help"]').text()).toBe(
      'Recibe los avisos por WhatsApp'
    )
  })

  it('manda el principal más los extra, con `is_primary` correcto, y no pierde los emails', async () => {
    const fn = stubApi({ c1: () => jsonResponse(detailA('c1')) }, () =>
      jsonResponse(detailA('c1', { notes: 'nota' }))
    )
    const w = mount(ContactForm, {
      props: { contact: listItem('c1') },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    await w.get('textarea').setValue('nota')
    await w.get('[data-testid="contact-form-save"]').trigger('click')
    await flushPromises()

    const [body] = patchBodies(fn)
    expect(body.phones).toEqual([
      { phone: '+34600000001', label: 'mobile', is_primary: true },
      { phone: '+34600000002', label: 'work', is_primary: false },
    ])
    expect(body.emails).toEqual([
      { email: 'ana@x.es', label: 'work', is_primary: true },
      { email: 'ana@trabajo.es', label: 'work', is_primary: false },
    ])
    expect(w.emitted('saved')).toHaveLength(1)
  })

  it('con la forma antigua (el principal también como fila) no lo repite', async () => {
    const fn = stubApi(
      {
        c1: () =>
          jsonResponse(
            detailA('c1', {
              phones: [
                { id: 1, phone: '+34600000001', label: 'mobile', is_primary: true },
                { id: 2, phone: '+34 600 000 002', label: 'home', is_primary: false },
              ],
            })
          ),
      },
      () => jsonResponse(detailA('c1'))
    )
    const w = mount(ContactForm, {
      props: { contact: listItem('c1') },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    expect(phoneValues(w)).toEqual(['+34600000001', '+34 600 000 002'])

    // Cambiar el principal desde el formulario.
    const toggles = w.findAll('[data-testid="contact-form-phone"] button[aria-pressed]')
    await toggles[1].trigger('click')
    await w.get('[data-testid="contact-form-save"]').trigger('click')
    await flushPromises()
    const [body] = patchBodies(fn)
    expect(body.phones).toEqual([
      { phone: '+34600000001', label: 'mobile', is_primary: false },
      { phone: '+34 600 000 002', label: 'home', is_primary: true },
    ])
  })

  it('si falla la carga enseña el error y no deja guardar', async () => {
    const fn = stubApi({ c1: () => jsonResponse({ detail: 'boom' }, 500) })
    const w = mount(ContactForm, {
      props: { contact: listItem('c1') },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    expect(w.get('[data-testid="contact-form-error"]').text()).toContain(
      'No se ha podido cargar el contacto.'
    )
    expect(w.text()).not.toContain('boom')
    expect(w.get('[data-testid="contact-form-error"] [role="alert"]').text()).toBe(
      'No se ha podido cargar el contacto.'
    )
    const save = w.get('[data-testid="contact-form-save"]')
    expect(save.attributes('disabled')).toBeDefined()
    await save.trigger('click')
    expect(patchBodies(fn)).toEqual([])
  })

  it('ignora la respuesta vieja si el TM cambia de contacto a mitad de carga', async () => {
    const slow = deferred()
    stubApi({
      c1: () => slow.promise,
      c2: () =>
        jsonResponse(
          detailA('c2', {
            primary_phone: '+34611111111',
            phones: [],
          })
        ),
    })
    const w = mount(ContactForm, {
      props: { contact: listItem('c1') },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    await w.setProps({ contact: listItem('c2', { primary_phone: '+34611111111' }) })
    await flushPromises()
    expect(phoneValues(w)).toEqual(['+34611111111'])

    slow.resolve(jsonResponse(detailA('c1')))
    await flushPromises()
    expect(phoneValues(w)).toEqual(['+34611111111'])
    expect(w.get('[data-testid="contact-form-save"]').attributes('disabled')).toBeUndefined()
  })

  it('tras guardar actualiza el contacto en el store', async () => {
    stubApi({ c1: () => jsonResponse(detailA('c1')) }, () =>
      jsonResponse(detailA('c1', { first_name: 'Ana María' }))
    )
    const store = useContactsStore()
    store.contacts = [listItem('c1')]
    const w = mount(ContactForm, {
      props: { contact: listItem('c1') },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    await w.get('[data-testid="contact-form-save"]').trigger('click')
    await flushPromises()
    expect(store.contacts[0].first_name).toBe('Ana María')
    expect(store.contacts[0].phones).toHaveLength(1)
  })

  it('un 400 al guardar enseña el texto i18n, nunca el mensaje crudo; otro error, el genérico', async () => {
    let status = 400
    stubApi({ c1: () => jsonResponse(detailA('c1')) }, () =>
      jsonResponse(
        {
          success: false,
          error: {
            message: 'Validation error',
            status_code: status,
            details: { phones: ['Enter a valid phone number.'] },
          },
        },
        status
      )
    )
    const w = mount(ContactForm, {
      props: { contact: listItem('c1') },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    await w.get('[data-testid="contact-form-save"]').trigger('click')
    await flushPromises()
    const err = w.get('[data-testid="contact-form-save-error"]')
    expect(err.attributes('role')).toBe('alert')
    expect(err.text()).toBe(
      'No se ha podido guardar el contacto. Revisa los datos e inténtalo de nuevo.'
    )
    expect(w.text()).not.toContain('Validation error')
    expect(w.text()).not.toContain('Enter a valid phone number.')
    expect(w.emitted('saved')).toBeUndefined()

    status = 500
    await w.get('[data-testid="contact-form-save"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="contact-form-save-error"]').text()).toBe(
      'No se ha podido guardar el contacto. Inténtalo de nuevo.'
    )
  })

  it('Guardar y Cancelar por i18n; aria-label del principal y de quitar por fila', async () => {
    stubApi({ c1: () => jsonResponse(detailA('c1')) })
    i18n.global.locale.value = 'en'
    const w = mount(ContactForm, {
      props: { contact: listItem('c1') },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    expect(w.get('[data-testid="contact-form-save"]').text()).toBe('Save')
    expect(w.text()).toContain('Cancel')
    const primary = w.findAll('[data-testid="contact-form-phone-primary"]')
    expect(primary.map((b) => b.attributes('aria-label'))).toEqual([
      'Receives WhatsApp notifications',
      'Use for notifications',
    ])
    expect(primary.map((b) => b.attributes('aria-pressed'))).toEqual(['true', 'false'])
    const remove = w.findAll('[data-testid="contact-form-phone-remove"]')
    expect(remove.map((b) => b.attributes('aria-label'))).toEqual([
      'Remove number 1',
      'Remove number 2',
    ])
    await primary[1].trigger('click')
    expect(
      w.findAll('[data-testid="contact-form-phone-primary"]').map((b) => b.attributes('aria-label'))
    ).toEqual(['Use for notifications', 'Receives WhatsApp notifications'])
  })
})
