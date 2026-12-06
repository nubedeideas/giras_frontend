import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import type { ContactListItem } from '@/composables/useNotifications'
import ManageGroupContactsModal from './ManageGroupContactsModal.vue'

function contact(uuid: string, name: string): ContactListItem {
  return {
    uuid,
    full_name: name,
    first_name: name,
    last_name: '',
    company_name: '',
    primary_email: `${uuid}@example.com`,
    primary_phone: '',
    role: null,
  }
}

const CONTACTS = [contact('C1', 'Ana'), contact('C2', 'Bea'), contact('C3', 'Carla')]

const notInTour = () =>
  jsonResponse(
    {
      success: false,
      error: {
        message: 'Validation failed',
        status_code: 400,
        details: {
          contact_uuids: ['Algunos contactos no son de esta gira o no existen.'],
          contacts: ['C2'],
          code: ['contact_not_in_tour'],
        },
      },
    },
    400
  )

/** Mock por URL: getGroup y contacts van en paralelo. */
function stubApi(handlers: { add?: () => Response; remove?: () => Response }) {
  const fn = vi.fn<typeof fetch>((input) => {
    const url = String(input)
    if (url.includes('/contacts/add/')) {
      return Promise.resolve(handlers.add?.() ?? jsonResponse({ total_contacts: 2 }))
    }
    if (url.includes('/contacts/remove/')) {
      return Promise.resolve(handlers.remove?.() ?? jsonResponse({ total_contacts: 1 }))
    }
    if (url.includes('/notifications/groups/G1/')) {
      return Promise.resolve(
        jsonResponse({ uuid: 'G1', name: 'Banda', contacts: [CONTACTS[0]], contact_count: 1 })
      )
    }
    if (url.includes('/contacts/')) return Promise.resolve(jsonResponse(CONTACTS))
    return Promise.resolve(jsonResponse({}, 404))
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

async function mountOpen() {
  const w = mount(ManageGroupContactsModal, {
    props: { show: false, groupUuid: 'G1' },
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

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ManageGroupContactsModal', () => {
  it('textos por i18n', async () => {
    stubApi({})
    const w = await mountOpen()
    expect(w.text()).toContain('Gestionar contactos')
    expect(w.text()).toContain('1 seleccionado')
    i18n.global.locale.value = 'en'
    await flushPromises()
    expect(w.text()).toContain('Manage contacts')
  })

  it('contact_not_in_tour en add: mensaje i18n, marca el rechazado y no llega a quitar', async () => {
    const fn = stubApi({ add: notInTour })
    const w = await mountOpen()
    await row(w, 'Ana').trigger('click') // quitar
    await row(w, 'Bea').trigger('click') // añadir (rechazado)
    await w.get('[data-test="save"]').trigger('click')
    await flushPromises()

    const err = w.get('[data-test="save-error"]').text()
    expect(err).toContain('Alguno de los contactos ya no está en la gira')
    expect(err).toContain('No se ha guardado ningún cambio.')
    expect(err).not.toContain('contact_not_in_tour')
    expect(row(w, 'Bea').attributes('data-rejected')).toBe('true')
    expect(row(w, 'Bea').text()).toContain('No es de la gira')
    expect(row(w, 'Carla').attributes('data-rejected')).toBeUndefined()
    expect(fn.mock.calls.some(([u]) => String(u).includes('/contacts/remove/'))).toBe(false)
    expect(w.emitted('saved')).toBeUndefined()
  })

  it('add bien y remove mal: dice qué se aplicó y al cerrar emite el total aplicado', async () => {
    stubApi({ remove: () => jsonResponse({ detail: 'boom' }, 500) })
    const w = await mountOpen()
    await row(w, 'Ana').trigger('click')
    await row(w, 'Bea').trigger('click')
    await w.get('[data-test="save"]').trigger('click')
    await flushPromises()

    const err = w.get('[data-test="save-error"]').text()
    expect(err).toContain('No se han podido guardar los cambios')
    expect(err).toContain('Se ha añadido 1 contacto, pero no se ha quitado ninguno.')
    expect(w.emitted('saved')).toBeUndefined()

    const closeBtn = w.findAll('button').find((b) => b.text() === 'Cerrar')
    await closeBtn!.trigger('click')
    expect(w.emitted('saved')).toEqual([[2]])
    expect(w.emitted('close')).toBeUndefined()
  })

  it('reintento tras remove fallido: solo repite las bajas', async () => {
    let removeCalls = 0
    const fn = stubApi({
      remove: () => (++removeCalls === 1 ? jsonResponse({}, 500) : jsonResponse({ total_contacts: 1 })),
    })
    const w = await mountOpen()
    await row(w, 'Ana').trigger('click')
    await row(w, 'Bea').trigger('click')
    await w.get('[data-test="save"]').trigger('click')
    await flushPromises()
    await w.get('[data-test="save"]').trigger('click')
    await flushPromises()

    const adds = fn.mock.calls.filter(([u]) => String(u).includes('/contacts/add/'))
    expect(adds).toHaveLength(1)
    expect(w.emitted('saved')).toEqual([[1]])
  })
})
