import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { useToursStore } from '@/stores/tours'
import { stubMatchMedia } from '@/test/reminders'
import type { Tour } from '@/types'
import ImportContactsModal from './ImportContactsModal.vue'

const redirectTo = vi.hoisted(() => vi.fn())
vi.mock('@/utils/navigation', () => ({ redirectTo }))

const SCOPE_MISSING = {
  code: 'google_scope_missing',
  detail: 'Necesitas conectar Google Contactos para usar esta función.',
  purpose: 'contacts',
  required_scopes: ['https://www.googleapis.com/auth/contacts.readonly'],
  connected: true,
}

function status(contacts: boolean) {
  return {
    connected: true,
    account_email: 'tm@giras.pro',
    granted_scopes: [],
    features: { calendar: true, contacts },
    connected_at: null,
  }
}

const SUB = { id: 9, sync_enabled: true, last_synced_at: null, error_count: 0, last_error: '' }

function setupFetch(opts: { contacts: boolean | (() => boolean); syncNow?: () => Response }) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = String(input)
    const contacts = typeof opts.contacts === 'function' ? opts.contacts() : opts.contacts
    if (url.endsWith('/integrations/google/status/')) return jsonResponse(status(contacts))
    if (url.endsWith('/integrations/google/authorize/')) {
      return jsonResponse({ authorization_url: 'https://accounts.google.com/c', state: 'S', scopes: [] })
    }
    if (url.endsWith('/integrations/contacts/')) return jsonResponse([SUB])
    if (url.endsWith('/integrations/contacts/9/sync_now/')) {
      return opts.syncNow ? opts.syncNow() : jsonResponse({ created: 1, updated: 0, deleted: 0, skipped: 0, errors: [] })
    }
    if (url.endsWith('/contacts/google-contacts/')) return jsonResponse([])
    if (url.endsWith('/contacts/roles/')) return jsonResponse([])
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

async function mountModal(props: { show: boolean; autoSync?: boolean } = { show: true }) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
  })
  await router.push('/contacts')
  await router.isReady()
  const w = mount(ImportContactsModal, {
    props,
    global: { plugins: [router, i18n], stubs: { transition: false } },
  })
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  redirectTo.mockReset()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ImportContactsModal (pestaña Google)', () => {
  it('sin features.contacts: CTA que conecta contactos y vuelve al modal', async () => {
    const fn = setupFetch({ contacts: false })
    const w = await mountModal()
    expect(w.find('[data-testid="contacts-start-sync"]').exists()).toBe(false)
    expect(w.get('[data-testid="google-consent-text"]').text()).toContain('lea tus contactos')
    await w.get('[data-testid="google-connect-contacts"]').trigger('click')
    await flushPromises()
    const call = fn.mock.calls.find(([u]) => String(u).endsWith('/authorize/'))
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
      purpose: 'contacts',
      return_to: '/contacts?import=google',
    })
    expect(redirectTo).toHaveBeenCalledWith('https://accounts.google.com/c')
  })

  it('syncNow con 403 google_scope_missing → vuelve a idle con CTA y sin error genérico', async () => {
    let granted = true
    setupFetch({
      contacts: () => granted,
      syncNow: () => {
        granted = false
        return jsonResponse(SCOPE_MISSING, 403)
      },
    })
    const w = await mountModal()
    await w.get('[data-testid="contacts-start-sync"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="google-connect-contacts"]').exists()).toBe(true)
    expect(w.text()).not.toContain('Necesitas conectar Google Contactos')
    expect(w.find('.text-failed-fg').exists()).toBe(false)
  })

  it('autoSync con contactos conectados arranca la sincronización al abrirse', async () => {
    const fn = setupFetch({ contacts: true })
    await mountModal({ show: true, autoSync: true })
    expect(fn.mock.calls.some(([u]) => String(u).endsWith('/contacts/9/sync_now/'))).toBe(true)
  })

  it('autoSync sin permiso no sincroniza', async () => {
    const fn = setupFetch({ contacts: false })
    await mountModal({ show: true, autoSync: true })
    expect(fn.mock.calls.some(([u]) => String(u).includes('sync_now'))).toBe(false)
  })
})

describe('ImportContactsModal (pestaña Hoja o foto)', () => {
  async function openFileTab() {
    const w = await mountModal()
    const label = `${i18n.global.t('importer.contactsTab.label')}${i18n.global.t('importer.contactsTab.sub')}`
    await w.findAll('div').find((d) => d.text() === label)!.trigger('click')
    return w
  }

  function setTour(isAdmin: boolean | null) {
    const tours = useToursStore()
    if (isAdmin === null) {
      tours.tours = []
      return
    }
    tours.tours = [{ id: 1, uuid: 'T1', name: 'Gira', current_user_is_admin: isAdmin } as Tour]
    tours.setActiveTour(1)
  }

  it('sin gira activa → noTour', async () => {
    setupFetch({ contacts: true })
    setTour(null)
    const w = await openFileTab()
    expect(w.get('[data-test="import-tab-no-tour"]').text()).toBe(
      i18n.global.t('importer.contactsTab.noTour')
    )
    expect(w.find('[data-test="import-dropzone"]').exists()).toBe(false)
  })

  it('no admin de la gira → notAdmin', async () => {
    setupFetch({ contacts: true })
    setTour(false)
    const w = await openFileTab()
    expect(w.get('[data-test="import-tab-not-admin"]').text()).toBe(
      i18n.global.t('importer.contactsTab.notAdmin')
    )
    expect(w.find('[data-test="import-dropzone"]').exists()).toBe(false)
  })

  it('en la demo, "Hoja o foto" explica que no está disponible y no hay zona de arrastre', async () => {
    setupFetch({ contacts: true })
    setTour(true)
    const { useAuthStore } = await import('@/stores/auth')
    useAuthStore().isDemoMode = true
    const w = await openFileTab()
    expect(w.get('[data-test="import-tab-demo"]').text()).toContain(
      i18n.global.t('onboarding.crew.importDemo')
    )
    expect(w.find('[data-test="import-dropzone"]').exists()).toBe(false)
  })

  it('admin → zona de arrastre (y ya no la zona vacía antigua)', async () => {
    stubMatchMedia(false)
    setupFetch({ contacts: true })
    setTour(true)
    const w = await openFileTab()
    expect(w.find('[data-test="import-dropzone"]').exists()).toBe(true)
    expect(w.text()).not.toContain('Arrastra tu archivo .xlsx o .csv aquí')
  })

  it('en Manual, la pista lleva a la pestaña "Hoja o foto" (lote 3)', async () => {
    stubMatchMedia(false)
    setupFetch({ contacts: true })
    setTour(true)
    const w = await mountModal()
    await w.findAll('div').find((d) => d.text() === 'ManualFormulario')!.trigger('click')
    await flushPromises()
    const hint = w.get('[data-test="manual-import-hint"]')
    expect(hint.text()).toContain('¿Tienes la lista en una hoja, un PDF o una foto?')
    await w.get('[data-test="manual-import-hint-cta"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="manual-import-hint"]').exists()).toBe(false)
    expect(w.find('[data-test="import-dropzone"]').exists()).toBe(true)
  })

  it('en la demo no hay pista en Manual', async () => {
    setupFetch({ contacts: true })
    setTour(true)
    const { useAuthStore } = await import('@/stores/auth')
    useAuthStore().isDemoMode = true
    const w = await mountModal()
    await w.findAll('div').find((d) => d.text() === 'ManualFormulario')!.trigger('click')
    await flushPromises()
    expect(w.find('[data-test="manual-import-hint"]').exists()).toBe(false)
  })
})

describe('ImportContactsModal (Google: contactos ya importados sin gira)', () => {
  function gContact(uuid: string, isConfirmed: boolean) {
    return {
      uuid,
      full_name: `Persona ${uuid}`,
      first_name: 'Persona',
      last_name: uuid,
      primary_email: `${uuid}@x.es`,
      primary_phone: '',
      source: 'google',
      is_favorite: false,
      is_emergency: false,
      is_confirmed: isConfirmed,
    }
  }

  type Call = { method: string; path: string; search: string; body: Record<string, unknown> | null }

  /** A: importado y en la gira · B: importado sin gira (el caso del bug) · C: nuevo. */
  function setupGoogle(opts: { failLink?: string[]; tourListStatus?: number } = {}) {
    const linked = new Set(['A'])
    const log: Call[] = []
    const fn = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      const path = url.pathname.replace(/^\/api/, '')
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : null
      log.push({ method, path, search: url.search, body })
      if (path === '/integrations/google/status/') return jsonResponse(status(true))
      if (path === '/integrations/contacts/') return jsonResponse([SUB])
      if (path === '/integrations/contacts/9/sync_now/') {
        return jsonResponse({ created: 0, updated: 0, deleted: 0, skipped: 0, errors: [] })
      }
      if (path === '/contacts/google-contacts/') {
        return jsonResponse([gContact('A', true), gContact('B', true), gContact('C', false)])
      }
      if (path === '/contacts/roles/') return jsonResponse([])
      const link = path.match(/^\/contacts\/([^/]+)\/add_to_tour\/$/)
      if (link) {
        if (opts.failLink?.includes(link[1])) return jsonResponse({ error: 'x' }, 500)
        linked.add(link[1])
        return jsonResponse({ message: 'ok', created: true, added_to_team: true })
      }
      if (/^\/contacts\/[^/]+\/$/.test(path) && method === 'PATCH') return jsonResponse({})
      if (path === '/contacts/' && method === 'GET') {
        if (opts.tourListStatus) return jsonResponse({ detail: 'x' }, opts.tourListStatus)
        const results = [...linked].map((u) => gContact(u, true))
        return jsonResponse({ count: results.length, next: null, previous: null, results })
      }
      return jsonResponse({}, 404)
    })
    vi.stubGlobal('fetch', fn)
    return log
  }

  async function openSelecting() {
    const tours = useToursStore()
    tours.tours = [{ id: 1, uuid: 'T1', name: 'Gira', current_user_is_admin: true } as Tour]
    tours.setActiveTour(1)
    const w = await mountModal()
    await w.get('[data-testid="contacts-start-sync"]').trigger('click')
    await flushPromises()
    return w
  }

  it('solo bloquea lo que ya está en la gira; lo importado sin gira es seleccionable', async () => {
    setupGoogle()
    const w = await openSelecting()
    const rowA = w.get('[data-test="import-row-A"]')
    const rowB = w.get('[data-test="import-row-B"]')
    expect(rowA.text()).toContain('Ya en esta gira')
    expect(rowA.find('[data-test="import-unlinked"]').exists()).toBe(false)
    expect(rowB.text()).toContain('Importado, aún no está en esta gira')
    expect(rowB.text()).not.toContain('Ya en esta gira')
    expect(w.text()).toContain('Seleccionar todo (2)')
  })

  it('importar vincula a la gira activa los importados sin gira y los nuevos', async () => {
    const log = setupGoogle()
    const w = await openSelecting()
    await w.get('[data-test="import-row-A"]').trigger('click')
    await w.get('[data-test="import-row-B"]').trigger('click')
    await w.get('[data-test="import-row-C"]').trigger('click')
    await w.findAll('button').find((b) => b.text().startsWith('Importar'))!.trigger('click')
    await flushPromises()

    const links = log.filter((c) => c.path.endsWith('/add_to_tour/'))
    expect(links.map((c) => c.path).sort()).toEqual([
      '/contacts/B/add_to_tour/',
      '/contacts/C/add_to_tour/',
    ])
    links.forEach((c) => expect(c.body).toMatchObject({ tour_uuid: 'T1' }))
    // El panel se recarga filtrando por la gira y ya trae a los tres.
    const { useContactsStore } = await import('@/stores/contacts')
    expect(useContactsStore().contacts.map((c) => c.uuid).sort()).toEqual(['A', 'B', 'C'])
    expect(w.find('[data-test="import-link-error"]').exists()).toBe(false)
  })

  it('si un vínculo falla, se avisa en vez de tragárselo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setupGoogle({ failLink: ['B'] })
    const w = await openSelecting()
    await w.get('[data-test="import-row-B"]').trigger('click')
    await w.get('[data-test="import-row-C"]').trigger('click')
    await w.findAll('button').find((b) => b.text().startsWith('Importar'))!.trigger('click')
    await flushPromises()
    expect(w.get('[data-test="import-link-error"]').text()).toBe(
      '1 contacto no se ha podido añadir a la gira.'
    )
    expect(w.text()).toContain('1 contacto añadido')
  })

  it('si no se puede leer la gira, ningún importado queda bloqueado', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setupGoogle({ tourListStatus: 403 })
    const w = await openSelecting()
    expect(w.text()).not.toContain('Ya en esta gira')
    expect(w.text()).toContain('Seleccionar todo (3)')
  })
})
