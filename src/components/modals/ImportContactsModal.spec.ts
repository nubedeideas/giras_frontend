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

const EMPTY_LIST = { results: [], total: 0, truncated: false }

function setupFetch(opts: { contacts: boolean | (() => boolean); googleList?: () => Response }) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = String(input)
    const contacts = typeof opts.contacts === 'function' ? opts.contacts() : opts.contacts
    if (url.endsWith('/integrations/google/status/')) return jsonResponse(status(contacts))
    if (url.endsWith('/integrations/google/authorize/')) {
      return jsonResponse({ authorization_url: 'https://accounts.google.com/c', state: 'S', scopes: [] })
    }
    if (url.endsWith('/contacts/google-contacts/')) {
      return opts.googleList ? opts.googleList() : jsonResponse(EMPTY_LIST)
    }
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

  it('la lista con 403 google_scope_missing → vuelve a idle con CTA y sin error genérico', async () => {
    let granted = true
    setupFetch({
      contacts: () => granted,
      googleList: () => {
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

  it('la lista con 502 → loadError traducido, sin código crudo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setupFetch({
      contacts: true,
      googleList: () => jsonResponse({ code: 'google_unavailable', detail: 'Google caído' }, 502),
    })
    const w = await mountModal()
    await w.get('[data-testid="contacts-start-sync"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="google-error"]').text()).toBe(
      i18n.global.t('contacts.googleImport.loadError')
    )
    expect(w.text()).not.toContain('google_unavailable')
    expect(w.text()).not.toContain('Google caído')
  })

  it('autoSync con contactos conectados carga la lista al abrirse, sin tocar suscripciones', async () => {
    const fn = setupFetch({ contacts: true })
    await mountModal({ show: true, autoSync: true })
    const urls = fn.mock.calls.map(([u]) => String(u))
    expect(urls.filter((u) => u.endsWith('/contacts/google-contacts/'))).toHaveLength(1)
    expect(urls.some((u) => u.includes('/integrations/contacts/'))).toBe(false)
  })

  it('autoSync sin permiso no llama a Google', async () => {
    const fn = setupFetch({ contacts: false })
    await mountModal({ show: true, autoSync: true })
    expect(fn.mock.calls.some(([u]) => String(u).includes('google-contacts'))).toBe(false)
  })

  it('lista vacía → mensaje de agenda vacía y la nota de privacidad', async () => {
    setupFetch({ contacts: true })
    const w = await mountModal({ show: true, autoSync: true })
    expect(w.get('[data-test="google-empty"]').text()).toBe(
      i18n.global.t('contacts.googleImport.empty')
    )
    expect(w.get('[data-test="google-privacy-note"]').text()).toBe(
      'Solo se guardan en Giras los contactos que importes. El resto de tu agenda no se guarda.'
    )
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

describe('ImportContactsModal (Google: lista en vivo e importación)', () => {
  function gItem(key: string, contactUuid: string | null, extra: Record<string, unknown> = {}) {
    return {
      resource_name: `people/c${key}`,
      display_name: `Pat ${key}`,
      first_name: 'Pat',
      last_name: key,
      primary_email: `${key.toLowerCase()}@x.es`,
      primary_phone: '',
      company_name: '',
      job_title: '',
      photo_url: '',
      contact_uuid: contactUuid,
      role: null,
      ...extra,
    }
  }

  type Call = { method: string; path: string; search: string; body: Record<string, unknown> | null }

  /** A: importado y en la gira · B: importado sin gira · C y D: nuevos. */
  function setupGoogle(
    opts: {
      failLink?: string[]
      notFound?: string[]
      tourListStatus?: number
      truncated?: boolean
      list?: ReturnType<typeof gItem>[]
      /** Respuesta propia para la llamada n-ésima (1..) al import; `null` = la normal. */
      importReply?: (n: number) => Response | Promise<Response> | null
    } = {}
  ) {
    let importCalls = 0
    const linked = new Set(['A'])
    const log: Call[] = []
    const list = opts.list ?? [
      gItem('A', 'A'),
      gItem('B', 'B'),
      gItem('C', null, { company_name: 'Acme Sonido' }),
      gItem('D', null),
    ]
    const fn = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      const path = url.pathname.replace(/^\/api/, '')
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : null
      log.push({ method, path, search: url.search, body })
      if (path === '/integrations/google/status/') return jsonResponse(status(true))
      if (path === '/contacts/google-contacts/') {
        return jsonResponse({ results: list, total: list.length, truncated: !!opts.truncated })
      }
      if (path === '/contacts/google-contacts/import/' && method === 'POST') {
        const custom = opts.importReply?.(++importCalls)
        if (custom) return custom
        const items = (body?.contacts ?? []) as { resource_name: string; primary_phone?: string }[]
        const nf = new Set((opts.notFound ?? []).map((k) => `people/c${k}`))
        return jsonResponse({
          results: items
            .filter((i) => !nf.has(i.resource_name))
            .map((i) => {
              const key = i.resource_name.replace('people/c', '')
              return {
                resource_name: i.resource_name,
                contact_uuid: key,
                status: key === 'B' ? 'existing' : 'created',
                // B ya estaba importado: el backend no aplica el teléfono elegido.
                primary_phone_ignored: key === 'B' && !!i.primary_phone,
              }
            }),
          failed: items
            .filter((i) => nf.has(i.resource_name))
            .map((i) => ({ resource_name: i.resource_name, code: 'not_found' })),
        })
      }
      if (path === '/contacts/roles/') {
        return jsonResponse([{ uuid: 'R1', name: 'Técnico', slug: 'tech', color: '#000', is_system: true }])
      }
      const link = path.match(/^\/contacts\/([^/]+)\/add_to_tour\/$/)
      if (link) {
        if (opts.failLink?.includes(link[1])) return jsonResponse({ error: 'x' }, 500)
        linked.add(link[1])
        return jsonResponse({ message: 'ok', created: true, added_to_team: true })
      }
      if (path === '/contacts/' && method === 'GET') {
        if (opts.tourListStatus) return jsonResponse({ detail: 'x' }, opts.tourListStatus)
        const results = [...linked].map((u) => ({ uuid: u, first_name: 'P', last_name: u, full_name: u }))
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

  const row = (w: Awaited<ReturnType<typeof openSelecting>>, key: string) =>
    w.get(`[data-test="import-row-people/c${key}"]`)

  async function clickImport(w: Awaited<ReturnType<typeof openSelecting>>) {
    await w.get('[data-test="google-import"]').trigger('click')
    await flushPromises()
  }

  it('una sola lectura de la lista en vivo y ninguna llamada a suscripciones', async () => {
    const log = setupGoogle()
    await openSelecting()
    expect(log.filter((c) => c.path === '/contacts/google-contacts/')).toHaveLength(1)
    expect(log.some((c) => c.path.startsWith('/integrations/contacts/'))).toBe(false)
    expect(log.some((c) => /sync_now|\/sync\/|\/stats\//.test(c.path))).toBe(false)
  })

  it('badges: solo bloquea lo que ya está en la gira; lo importado sin gira es seleccionable', async () => {
    setupGoogle()
    const w = await openSelecting()
    expect(row(w, 'A').text()).toContain('Ya en esta gira')
    expect(row(w, 'A').find('[data-test="import-unlinked"]').exists()).toBe(false)
    expect(row(w, 'B').text()).toContain('Importado, aún no está en esta gira')
    expect(row(w, 'B').text()).not.toContain('Ya en esta gira')
    expect(row(w, 'C').find('[data-test="import-unlinked"]').exists()).toBe(false)
    expect(w.text()).toContain('Seleccionar todo (3)')
    // La fila "en la gira" no se puede seleccionar.
    await row(w, 'A').trigger('click')
    expect(w.get('[data-test="google-selected-count"]').text()).toBe('0 seleccionados')
  })

  it('el filtro busca por nombre, email y empresa, y «Seleccionar todo» actúa sobre lo filtrado', async () => {
    setupGoogle()
    const w = await openSelecting()
    await w.get('[data-test="google-filter"]').setValue('acme')
    expect(w.findAll('[data-test^="import-row-"]')).toHaveLength(1)
    expect(w.text()).toContain('Seleccionar todo (1)')
    await w.get('[data-test="google-select-all"]').trigger('click')
    expect(w.get('[data-test="google-selected-count"]').text()).toBe('1 seleccionado')
    expect(w.text()).toContain('Deseleccionar todo (1)')
    await w.get('[data-test="google-filter"]').setValue('zzz')
    expect(w.text()).toContain('No hay contactos que coincidan')
    await w.get('[data-test="google-filter"]').setValue('')
    await w.get('[data-test="google-select-all"]').trigger('click')
    expect(w.get('[data-test="google-selected-count"]').text()).toBe('3 seleccionados')
    expect(w.get('[data-test="google-import"]').text()).toContain('Importar 3 contactos')
  })

  it('importa con resource_name + role_uuid y después vincula a la gira los contact_uuid devueltos', async () => {
    const log = setupGoogle()
    const w = await openSelecting()
    await row(w, 'B').trigger('click')
    await row(w, 'C').trigger('click')
    await row(w, 'C').get('select').setValue('R1')
    await clickImport(w)

    const imports = log.filter((c) => c.path === '/contacts/google-contacts/import/')
    expect(imports).toHaveLength(1)
    expect(imports[0].body).toEqual({
      contacts: [
        { resource_name: 'people/cB', role_uuid: null },
        { resource_name: 'people/cC', role_uuid: 'R1' },
      ],
    })
    const importAt = log.indexOf(imports[0])
    const links = log.filter((c) => c.path.endsWith('/add_to_tour/'))
    expect(links.map((c) => c.path).sort()).toEqual([
      '/contacts/B/add_to_tour/',
      '/contacts/C/add_to_tour/',
    ])
    links.forEach((c) => {
      expect(log.indexOf(c)).toBeGreaterThan(importAt)
      expect(c.body).toMatchObject({ tour_uuid: 'T1' })
    })
    // Nada de PATCH de confirmación: lo hace el backend al importar.
    expect(log.some((c) => c.method === 'PATCH')).toBe(false)
    const { useContactsStore } = await import('@/stores/contacts')
    expect(useContactsStore().contacts.map((c) => c.uuid).sort()).toEqual(['A', 'B', 'C'])
    expect(w.text()).toContain('¡Contactos importados!')
    expect(w.text()).toContain('2 contactos añadidos')
    expect(w.find('[data-test="import-link-error"]').exists()).toBe(false)
  })

  it('varios teléfonos: preselecciona el principal, solo manda primary_phone con más de uno y avisa', async () => {
    const phones = [
      { phone: '+34915550000', label: 'work', status: 'not_mobile' },
      { phone: '+34600000001', label: 'mobile', status: 'valid' },
    ]
    const log = setupGoogle({
      list: [
        gItem('A', 'A'),
        // B: ya importado sin vincular a esta gira (`unlinked`): el backend ignoraría el principal.
        gItem('B', 'B', { primary_phone: '+34600000001', phones }),
        gItem('C', null, { primary_phone: '+34600000001', phones }),
        gItem('D', null, {
          primary_phone: '+34611111111',
          phones: [{ phone: '+34611111111', label: 'mobile', status: 'valid' }],
        }),
      ],
    })
    const w = await openSelecting()
    expect(row(w, 'B').find('[data-test="import-unlinked"]').exists()).toBe(true)
    expect(row(w, 'C').get('[data-test="import-phones-count"]').text()).toBe('2 teléfonos')
    expect(row(w, 'D').find('[data-test="import-phones-count"]').exists()).toBe(false)
    // El selector sale solo al seleccionar la fila.
    expect(w.find('[data-test="google-phone-picker"]').exists()).toBe(false)
    expect(w.find('[data-test="google-multi-phone-warning"]').exists()).toBe(false)

    await row(w, 'B').trigger('click')
    await row(w, 'C').trigger('click')
    await row(w, 'D').trigger('click')
    // Solo C: B ya está importado (ni selector ni aviso).
    const pickers = w.findAll('[data-test="google-phone-picker"]')
    expect(pickers).toHaveLength(1)
    expect(row(w, 'B').find('[data-test="google-phone-picker"]').exists()).toBe(false)
    const radios = pickers[0].findAll('input[type="radio"]')
    expect((radios[1].element as HTMLInputElement).checked).toBe(true)
    expect(pickers[0].text()).toContain('Fijo: WhatsApp no llegará')
    expect(w.get('[data-test="google-multi-phone-warning"]').text()).toBe(
      '1 contacto seleccionado tiene varios teléfonos: revisa cuál recibe los avisos'
    )

    // C: el TM elige el fijo.
    await radios[0].setValue(true)
    await clickImport(w)
    const body = log.find((c) => c.path === '/contacts/google-contacts/import/')?.body
    expect(body).toEqual({
      contacts: [
        { resource_name: 'people/cB', role_uuid: null },
        { resource_name: 'people/cC', role_uuid: null, primary_phone: '+34915550000' },
        { resource_name: 'people/cD', role_uuid: null },
      ],
    })
    expect(w.find('[data-test="import-primary-ignored"]').exists()).toBe(false)
  })

  it('sin `phones` (backend anterior) no manda primary_phone ni avisa', async () => {
    const log = setupGoogle()
    const w = await openSelecting()
    await row(w, 'C').trigger('click')
    expect(w.find('[data-test="google-multi-phone-warning"]').exists()).toBe(false)
    await clickImport(w)
    expect(w.find('[data-test="import-primary-ignored"]').exists()).toBe(false)
    const body = log.find((c) => c.path === '/contacts/google-contacts/import/')?.body
    expect(body).toEqual({ contacts: [{ resource_name: 'people/cC', role_uuid: null }] })
  })

  it('suma en el aviso los no importados (not_found) y los vínculos fallidos', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setupGoogle({ failLink: ['B'], notFound: ['D'] })
    const w = await openSelecting()
    await w.get('[data-test="google-select-all"]').trigger('click')
    await clickImport(w)
    expect(w.get('[data-test="import-link-error"]').text()).toBe(
      '2 contactos no se han podido importar.'
    )
    expect(w.text()).toContain('1 contacto añadido')
  })

  it('si no se puede leer la gira, ningún importado queda bloqueado', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setupGoogle({ tourListStatus: 403 })
    const w = await openSelecting()
    expect(w.text()).not.toContain('Ya en esta gira')
    expect(w.text()).toContain('Seleccionar todo (4)')
  })

  it('truncated → aviso con el máximo', async () => {
    setupGoogle({ truncated: true })
    const w = await openSelecting()
    expect(w.get('[data-test="google-truncated"]').text()).toBe(
      'Tu agenda tiene más de 4 contactos: solo mostramos los primeros 4.'
    )
  })

  it('foto: avatar con no-referrer y lazy; si falla o no hay, iniciales', async () => {
    setupGoogle({
      list: [
        gItem('P', null, { photo_url: 'https://lh3.googleusercontent.com/a/foto' }),
        gItem('Q', null),
      ],
    })
    const w = await openSelecting()
    const img = row(w, 'P').get('[data-test="contact-avatar-photo"]')
    expect(img.attributes('src')).toBe('https://lh3.googleusercontent.com/a/foto')
    expect(img.attributes('referrerpolicy')).toBe('no-referrer')
    expect(img.attributes('loading')).toBe('lazy')
    expect(row(w, 'Q').find('[data-test="contact-avatar-photo"]').exists()).toBe(false)
    expect(row(w, 'Q').get('[data-test="contact-avatar-initials"]').text()).toBe('PQ')
    await img.trigger('error')
    expect(row(w, 'P').find('[data-test="contact-avatar-photo"]').exists()).toBe(false)
    expect(row(w, 'P').get('[data-test="contact-avatar-initials"]').text()).toBe('PP')
  })

  it('el botón ↩ tiene etiqueta accesible y vuelve al inicio', async () => {
    setupGoogle()
    const w = await openSelecting()
    const back = w.get('[data-test="google-back"]')
    expect(back.attributes('aria-label')).toBe('Volver')
    await back.trigger('click')
    expect(w.find('[data-testid="contacts-start-sync"]').exists()).toBe(true)
  })

  it('si fallan todos los lotes no pasa a «importados»: vuelve al inicio con importError', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const log = setupGoogle({
      importReply: () => jsonResponse({ code: 'google_unavailable', detail: 'x' }, 502),
    })
    const w = await openSelecting()
    await row(w, 'C').trigger('click')
    await clickImport(w)
    expect(w.text()).not.toContain('¡Contactos importados!')
    expect(w.get('[data-test="google-error"]').text()).toBe(
      'No hemos podido importar los contactos. Inténtalo de nuevo.'
    )
    expect(w.find('[data-testid="contacts-start-sync"]').exists()).toBe(true)
    expect(log.some((c) => c.path.endsWith('/add_to_tour/'))).toBe(false)
  })

  it('403 en un lote posterior: vincula lo ya importado y después muestra el CTA de conectar', async () => {
    const list = Array.from({ length: 201 }, (_, i) => gItem(`N${i}`, null))
    const log = setupGoogle({
      list,
      importReply: (n) => (n === 2 ? jsonResponse(SCOPE_MISSING, 403) : null),
    })
    const w = await openSelecting()
    await w.get('[data-test="google-select-all"]').trigger('click')
    await clickImport(w)
    expect(log.filter((c) => c.path === '/contacts/google-contacts/import/')).toHaveLength(2)
    expect(log.filter((c) => c.path.endsWith('/add_to_tour/'))).toHaveLength(200)
    expect(w.find('[data-testid="google-connect-contacts"]').exists()).toBe(true)
    expect(w.text()).not.toContain('¡Contactos importados!')
  })

  it('si se cierra el modal durante la importación, no queda en «importados» al reabrir', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      let release!: () => void
      const gate = new Promise<void>((r) => (release = r))
      setupGoogle({
        importReply: async () => {
          await gate
          return jsonResponse({ results: [{ resource_name: 'people/cC', contact_uuid: 'C', status: 'created' }], failed: [] })
        },
      })
      const w = await openSelecting()
      await row(w, 'C').trigger('click')
      await w.get('[data-test="google-import"]').trigger('click')
      await flushPromises()
      await w.setProps({ show: false })
      vi.advanceTimersByTime(400)
      release()
      await flushPromises()
      await w.setProps({ show: true })
      await flushPromises()
      expect(w.text()).not.toContain('¡Contactos importados!')
      expect(w.find('[data-testid="contacts-start-sync"]').exists()).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('solo precarga el rol del contacto si existe en el desplegable', async () => {
    const role = (uuid: string) => ({ uuid, name: 'X', slug: 'x', color: '#000', is_system: false })
    const log = setupGoogle({
      list: [gItem('K', 'K', { role: role('R1') }), gItem('L', 'L', { role: role('GONE') })],
    })
    const w = await openSelecting()
    expect((row(w, 'K').get('select').element as HTMLSelectElement).value).toBe('R1')
    expect((row(w, 'L').get('select').element as HTMLSelectElement).value).toBe('')
    await row(w, 'K').trigger('click')
    await row(w, 'L').trigger('click')
    await clickImport(w)
    expect(log.find((c) => c.path === '/contacts/google-contacts/import/')?.body).toEqual({
      contacts: [
        { resource_name: 'people/cK', role_uuid: 'R1' },
        { resource_name: 'people/cL', role_uuid: null },
      ],
    })
  })

  it('en inglés no queda texto en español en las pestañas Google y Manual', async () => {
    i18n.global.locale.value = 'en'
    setupGoogle()
    const w = await openSelecting()
    await row(w, 'B').trigger('click')
    const google = w.text()
    expect(google).toContain('Pick from your address book')
    expect(google).toContain('Select all (3)')
    expect(google).toContain('1 selected')
    expect(google).toContain('Import 1 contact')
    expect(google).toContain('Already in this tour')
    expect(google).toContain('Imported, not in this tour yet')
    expect(google).toContain("Only the contacts you import are saved in Giras. The rest of your address book isn't stored.")
    expect(w.get('[data-test="google-filter"]').attributes('placeholder')).toBe('Filter contacts...')
    await w.findAll('div').find((d) => d.text() === 'ManualForm')!.trigger('click')
    await flushPromises()
    const manual = w.text()
    for (const es of [
      'Seleccionar', 'Importar', 'Sin rol', 'Persona', 'Empresa', 'Nombre', 'Apellido', 'Cargo',
      'Teléfono', 'Ciudad', 'País', 'Notas', 'Favorito', 'Emergencia', 'Crear contacto',
      'Formulario', 'Elige de tu agenda', 'Cerrar',
    ]) {
      expect(google + manual, es).not.toContain(es)
    }
    const placeholders = w.findAll('input, textarea').map((i) => i.attributes('placeholder') ?? '')
    expect(placeholders.join(' ')).not.toMatch(/México|Juan|Ciudad|Notas/)
  })
})

describe('ImportContactsModal (Manual)', () => {
  it('placeholders de España y el aviso de creado con el nombre del contacto', async () => {
    const fn = vi.fn<typeof fetch>(async (input, init) => {
      const path = new URL(String(input)).pathname.replace(/^\/api/, '')
      if (path === '/integrations/google/status/') return jsonResponse(status(true))
      if (path === '/contacts/roles/') return jsonResponse([])
      if (path === '/contacts/' && init?.method === 'POST') {
        return jsonResponse(
          { uuid: 'N', contact_type: 'person', first_name: 'Lucía', last_name: 'Pérez', company_name: '' },
          201
        )
      }
      return jsonResponse({ count: 0, next: null, previous: null, results: [] })
    })
    vi.stubGlobal('fetch', fn)
    const w = await mountModal()
    await w.findAll('div').find((d) => d.text() === 'ManualFormulario')!.trigger('click')
    await flushPromises()
    const placeholders = w.findAll('input').map((i) => i.attributes('placeholder'))
    expect(placeholders).toContain('+34 600 000 000')
    expect(placeholders).toContain('Madrid')
    expect(placeholders).toContain('España')
    await w.get('input[placeholder="Lucía"]').setValue('Lucía')
    await w.findAll('button').find((b) => b.text() === 'Crear contacto')!.trigger('click')
    await flushPromises()
    expect(w.text()).toContain('¡Contacto creado!')
    expect(w.text()).toContain('Lucía Pérez se ha añadido a tus contactos')
  })
})
