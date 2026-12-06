import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { useToursStore } from '@/stores/tours'
import { useContactsStore } from '@/stores/contacts'
import { useReminderCatalogStore } from '@/stores/reminderCatalog'
import { importJob, teamRow } from '@/test/importJobs'
import type { ImportJob } from '@/composables/useImportJobs'
import type { Tour } from '@/types'
import OnbCrewStep from './OnbCrewStep.vue'

const CONNECTED = {
  connected: true,
  account_email: 'me@x.es',
  granted_scopes: [],
  features: { calendar: true, contacts: true },
  connected_at: '2026-11-01T00:00:00Z',
}

const ROLE = { uuid: 'R1', name: 'Técnico', slug: 'tech', color: '#000', is_system: true }

/** Contacto de la agenda de Google (lista en vivo). `contact_uuid` = la clave si ya está importado. */
function gItem(key: string, imported: boolean, extra: Record<string, unknown> = {}) {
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
    contact_uuid: imported ? key : null,
    role: null,
    ...extra,
  }
}

const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results })

type Call = { method: string; path: string; body: Record<string, unknown> | null }

function setupFetch(
  opts: {
    googleContacts?: string[]
    failLink?: string[]
    confirmed?: string[]
    inTour?: string[]
    photos?: Record<string, string>
    googleStatus?: number
    roles?: Record<string, string>
    importReply?: (n: number) => Response | null
    phones?: Record<string, { phone: string; label: string; status: string }[]>
  } = {}
) {
  const log: Call[] = []
  let importCalls = 0
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input))
    const path = url.pathname.replace(/^\/api/, '')
    const method = init?.method ?? 'GET'
    log.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : null })
    if (path === '/integrations/google/status/') return jsonResponse(CONNECTED)
    if (path === '/contacts/roles/') return jsonResponse(page([ROLE]))
    if (path === '/contacts/google-contacts/') {
      if (opts.googleStatus) {
        return jsonResponse({ code: 'google_unavailable', detail: 'x' }, opts.googleStatus)
      }
      const results = (opts.googleContacts ?? []).map((k) =>
        gItem(k, opts.confirmed?.includes(k) ?? false, {
          photo_url: opts.photos?.[k] ?? '',
          role: opts.roles?.[k] ? { ...ROLE, uuid: opts.roles[k] } : null,
          ...(opts.phones?.[k]
            ? { phones: opts.phones[k], primary_phone: opts.phones[k][0].phone }
            : {}),
        })
      )
      return jsonResponse({ results, total: results.length, truncated: false })
    }
    if (path === '/contacts/google-contacts/import/' && method === 'POST') {
      const custom = opts.importReply?.(++importCalls)
      if (custom) return custom
      const items = ((init?.body && JSON.parse(String(init.body)).contacts) ?? []) as {
        resource_name: string
      }[]
      return jsonResponse({
        results: items.map((i) => ({
          resource_name: i.resource_name,
          contact_uuid: i.resource_name.replace('people/c', ''),
          status: 'created',
        })),
        failed: [],
      })
    }
    const link = path.match(/^\/contacts\/([^/]+)\/add_to_tour\/$/)
    if (link) {
      if (opts.failLink?.includes(link[1])) return jsonResponse({ error: 'x' }, 500)
      return jsonResponse({ message: 'ok', created: true, added_to_team: true })
    }
    if (path === '/contacts/' && method === 'POST') {
      return jsonResponse(
        { uuid: 'NEW', contact_type: 'person', first_name: 'Ana', last_name: 'López', company_name: '' },
        201
      )
    }
    if (path === '/contacts/') {
      return jsonResponse(page((opts.inTour ?? []).map((u) => ({ uuid: u, first_name: 'Pat', last_name: u }))))
    }
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return log
}

async function mountStep() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
  })
  await router.push('/home')
  await router.isReady()
  const w = mount(OnbCrewStep, {
    props: { tourId: 1 },
    global: { plugins: [router, i18n] },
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
  useToursStore().tours = [{ id: 1, uuid: 'T1', name: 'Gira' } as Tour]
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('OnbCrewStep: vincular contactos a la gira (F0 A4)', () => {
  it('manual: POST /contacts/ y después add_to_tour con tour_uuid y role_uuid', async () => {
    const log = setupFetch()
    const w = await mountStep()
    await w.findAll('div').find((d) => d.text() === `Manual${i18n.global.t('onboarding.crew.manualSub')}`)!.trigger('click')
    await flushPromises()
    await w.get(`input[placeholder="${i18n.global.t('onboarding.crew.firstNamePlaceholder')}"]`).setValue('Ana')
    await w.get('[data-testid="crew-manual-role"]').setValue('R1')
    await w.get('[data-testid="crew-manual-create"]').trigger('click')
    await flushPromises()

    const create = log.findIndex((c) => c.method === 'POST' && c.path === '/contacts/')
    const link = log.findIndex((c) => c.path === '/contacts/NEW/add_to_tour/')
    expect(create).toBeGreaterThan(-1)
    expect(link).toBeGreaterThan(create)
    expect(log[link].method).toBe('POST')
    expect(log[link].body).toEqual({ tour_uuid: 'T1', role_uuid: 'R1' })
    expect(w.find('[data-testid="crew-link-error"]').exists()).toBe(false)
    expect(w.text()).toContain(i18n.global.t('onboarding.crew.createdTitle'))
  })

  it('manual: si falla el vínculo, el contacto queda creado y se avisa sin volver al formulario', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setupFetch({ failLink: ['NEW'] })
    const w = await mountStep()
    await w.findAll('div').find((d) => d.text() === `Manual${i18n.global.t('onboarding.crew.manualSub')}`)!.trigger('click')
    await flushPromises()
    await w.get(`input[placeholder="${i18n.global.t('onboarding.crew.firstNamePlaceholder')}"]`).setValue('Ana')
    await w.get('[data-testid="crew-manual-create"]').trigger('click')
    await flushPromises()
    expect(w.text()).toContain(i18n.global.t('onboarding.crew.createdTitle'))
    expect(w.get('[data-testid="crew-link-error"]').text()).toBe(
      '1 contacto no se ha podido añadir a la gira.'
    )
  })

  it('Google: lista en vivo (sin suscripciones); un importado sin esta gira se puede seleccionar y se vincula', async () => {
    const log = setupFetch({ googleContacts: ['IN', 'OUT'], confirmed: ['IN', 'OUT'], inTour: ['IN'] })
    const w = await mountStep()
    await w.get('[data-testid="crew-sync"]').trigger('click')
    await flushPromises()
    expect(log.filter((c) => c.path === '/contacts/google-contacts/')).toHaveLength(1)
    expect(log.some((c) => c.path.startsWith('/integrations/contacts/'))).toBe(false)
    expect(log.some((c) => c.method === 'GET' && c.path === '/contacts/')).toBe(true)
    expect(w.get('[data-test="import-row-people/cIN"]').text()).toContain('Ya en esta gira')
    expect(w.get('[data-test="import-row-people/cOUT"]').text()).toContain(
      'Importado, aún no está en esta gira'
    )
    expect(w.text()).toContain(i18n.global.t('contacts.googleImport.privacyNote'))
    await w.get('[data-testid="crew-select-all"]').trigger('click')
    await w.get('[data-testid="crew-import"]').trigger('click')
    await flushPromises()
    const imp = log.find((c) => c.path === '/contacts/google-contacts/import/')
    expect(imp?.body).toEqual({ contacts: [{ resource_name: 'people/cOUT', role_uuid: null }] })
    const links = log.filter((c) => c.path.endsWith('/add_to_tour/')).map((c) => c.path)
    expect(links).toEqual(['/contacts/OUT/add_to_tour/'])
  })

  it('Google: un importado sin vincular con varios teléfonos no lleva selector, aviso ni primary_phone', async () => {
    const two = [
      { phone: '+34600000001', label: 'mobile', status: 'valid' },
      { phone: '+34915550000', label: 'work', status: 'not_mobile' },
    ]
    const log = setupFetch({
      googleContacts: ['OUT', 'NEW'],
      confirmed: ['OUT'],
      phones: { OUT: two, NEW: two },
    })
    const w = await mountStep()
    await w.get('[data-testid="crew-sync"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="import-row-people/cOUT"]').text()).toContain(
      'Importado, aún no está en esta gira'
    )
    await w.get('[data-testid="crew-select-all"]').trigger('click')
    expect(w.findAll('[data-test="google-phone-picker"]')).toHaveLength(1)
    expect(w.get('[data-test="google-multi-phone-warning"]').text()).toBe(
      '1 contacto seleccionado tiene varios teléfonos: revisa cuál recibe los avisos'
    )
    await w.get('[data-testid="crew-import"]').trigger('click')
    await flushPromises()
    const imp = log.find((c) => c.path === '/contacts/google-contacts/import/')
    expect(imp?.body).toEqual({
      contacts: [
        { resource_name: 'people/cOUT', role_uuid: null },
        { resource_name: 'people/cNEW', role_uuid: null, primary_phone: '+34600000001' },
      ],
    })
  })

  it('Google: importa primero y vincula después con el rol; un fallo no para al resto', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const keys = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6']
    const log = setupFetch({ googleContacts: keys, failLink: ['C2'] })
    const w = await mountStep()
    await w.get('[data-testid="crew-sync"]').trigger('click')
    await flushPromises()
    await w.get('[data-test="import-row-people/cC1"] select').setValue('R1')
    await w.get('[data-testid="crew-select-all"]').trigger('click')
    await w.get('[data-testid="crew-import"]').trigger('click')
    await flushPromises()

    const impAt = log.findIndex((c) => c.path === '/contacts/google-contacts/import/')
    expect(impAt).toBeGreaterThan(-1)
    expect((log[impAt].body?.contacts as unknown[]).length).toBe(6)
    expect(log[impAt].body?.contacts).toContainEqual({ resource_name: 'people/cC1', role_uuid: 'R1' })
    expect(log.some((c) => c.method === 'PATCH')).toBe(false)
    for (const key of keys) {
      const link = log.findIndex((c) => c.path === `/contacts/${key}/add_to_tour/`)
      expect(link, key).toBeGreaterThan(impAt)
      expect(log[link].body).toEqual(
        key === 'C1' ? { tour_uuid: 'T1', role_uuid: 'R1' } : { tour_uuid: 'T1' }
      )
    }
    // Lotes de 4: el quinto vínculo sale después de los cuatro primeros.
    const lastOfFirstBatch = Math.max(
      ...['C1', 'C2', 'C3', 'C4'].map((k) => log.findIndex((c) => c.path === `/contacts/${k}/add_to_tour/`))
    )
    expect(log.findIndex((c) => c.path === '/contacts/C5/add_to_tour/')).toBeGreaterThan(lastOfFirstBatch)

    expect(w.get('[data-testid="crew-link-error"]').text()).toBe(
      '1 contacto no se ha podido importar.'
    )
    expect(w.text()).toContain('5 contactos añadidos')
  })

  it('Google: 502 → loadError traducido; foto con fallback a iniciales', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setupFetch({ googleStatus: 502 })
    const w = await mountStep()
    await w.get('[data-testid="crew-sync"]').trigger('click')
    await flushPromises()
    expect(w.text()).toContain(i18n.global.t('contacts.googleImport.loadError'))
    expect(w.text()).not.toContain('google_unavailable')

    setupFetch({ googleContacts: ['F', 'G'], photos: { F: 'https://lh3.googleusercontent.com/f' } })
    await w.get('[data-testid="crew-sync"]').trigger('click')
    await flushPromises()
    const img = w.get('[data-test="import-row-people/cF"] [data-test="contact-avatar-photo"]')
    expect(img.attributes('referrerpolicy')).toBe('no-referrer')
    expect(img.attributes('loading')).toBe('lazy')
    expect(w.get('[data-test="import-row-people/cG"] [data-test="contact-avatar-initials"]').text()).toBe('PG')
  })

  it('Google: si fallan todos los lotes vuelve al inicio con importError (sin «Crew importado»)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const log = setupFetch({
      googleContacts: ['A'],
      importReply: () => jsonResponse({ code: 'google_unavailable', detail: 'x' }, 502),
    })
    const w = await mountStep()
    await w.get('[data-testid="crew-sync"]').trigger('click')
    await flushPromises()
    await w.get('[data-testid="crew-select-all"]').trigger('click')
    await w.get('[data-testid="crew-import"]').trigger('click')
    await flushPromises()
    expect(w.text()).toContain(i18n.global.t('contacts.googleImport.importError'))
    expect(w.text()).not.toContain(i18n.global.t('onboarding.crew.importedTitle'))
    expect(w.find('[data-testid="crew-sync"]').exists()).toBe(true)
    expect(log.some((c) => c.path.endsWith('/add_to_tour/'))).toBe(false)
  })

  it('Google: 403 en el segundo lote vincula lo ya importado y muestra el CTA', async () => {
    const keys = Array.from({ length: 201 }, (_, i) => `N${i}`)
    const log = setupFetch({
      googleContacts: keys,
      importReply: (n) =>
        n === 2
          ? jsonResponse(
              { code: 'google_scope_missing', purpose: 'contacts', detail: 'x', connected: true },
              403
            )
          : null,
    })
    const w = await mountStep()
    await w.get('[data-testid="crew-sync"]').trigger('click')
    await flushPromises()
    await w.get('[data-testid="crew-select-all"]').trigger('click')
    await w.get('[data-testid="crew-import"]').trigger('click')
    await flushPromises()
    expect(log.filter((c) => c.path.endsWith('/add_to_tour/'))).toHaveLength(200)
    expect(w.find('[data-testid="google-connect-contacts"]').exists()).toBe(true)
    expect(w.text()).not.toContain(i18n.global.t('onboarding.crew.importedTitle'))
  })

  it('Google: solo precarga roles que existen', async () => {
    setupFetch({ googleContacts: ['K', 'L'], confirmed: ['K', 'L'], roles: { K: 'R1', L: 'GONE' } })
    const w = await mountStep()
    await w.get('[data-testid="crew-sync"]').trigger('click')
    await flushPromises()
    const val = (k: string) =>
      (w.get(`[data-test="import-row-people/c${k}"] select`).element as HTMLSelectElement).value
    expect(val('K')).toBe('R1')
    expect(val('L')).toBe('')
  })

  it('Google en inglés: sin texto en español', async () => {
    i18n.global.locale.value = 'en'
    setupFetch({ googleContacts: ['A'] })
    const w = await mountStep()
    expect(w.text()).toContain('Pick from your address book')
    expect(w.text()).toContain('Choose from Google Contacts')
    await w.get('[data-testid="crew-sync"]').trigger('click')
    await flushPromises()
    const text = w.text()
    expect(text).toContain('Select all (1)')
    expect(text).toContain('Import selected')
    for (const es of ['Seleccionar', 'Importar', 'Sin rol', 'Elige', 'seleccionado', 'Solo se guardan']) {
      expect(text, es).not.toContain(es)
    }
  })

  it('sin gira no llama a add_to_tour', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    useToursStore().tours = []
    const log = setupFetch()
    const w = await mountStep()
    await w.findAll('div').find((d) => d.text() === `Manual${i18n.global.t('onboarding.crew.manualSub')}`)!.trigger('click')
    await flushPromises()
    await w.get(`input[placeholder="${i18n.global.t('onboarding.crew.firstNamePlaceholder')}"]`).setValue('Ana')
    await w.get('[data-testid="crew-manual-create"]').trigger('click')
    await flushPromises()
    expect(log.some((c) => c.path.includes('add_to_tour'))).toBe(false)
    expect(console.warn).toHaveBeenCalled()
  })
})

describe('OnbCrewStep: fuente Hoja o foto (F1)', () => {
  const suggestion = teamRow({
    client_id: 't1',
    display_name: 'Juan',
    match: {
      status: 'name_suggestion',
      by: null,
      contact_uuid: null,
      contact_name: null,
      contact_phone: null,
      candidates: [{ contact_uuid: 'C9', contact_name: 'Juan Pérez', contact_phone: '+34600111222' }],
    },
    needs_action: true,
    confidence: 0.8,
  })
  const ok = teamRow({ client_id: 't2', display_name: 'Lucía Martín' })
  const resolved = { ...suggestion, action: 'create' as const, reviewed: true, needs_action: false }

  function setupImportFetch(
    opts: {
      team?: ReturnType<typeof teamRow>[]
      ready?: Partial<ImportJob>
      result?: Partial<NonNullable<ImportJob['result']>>
      patchGate?: Promise<void>
    } = {}
  ) {
    const log: Call[] = []
    const team = opts.team ?? [suggestion, ok]
    const fn = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      const path = url.pathname.replace(/^\/api/, '')
      const method = init?.method ?? 'GET'
      log.push({ method, path, body: init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : null })
      if (path === '/integrations/google/status/') return jsonResponse(CONNECTED)
      if (path === '/integrations/import-jobs/J1/') {
        return jsonResponse(importJob({ status: 'ready', draft: { team }, ...opts.ready }))
      }
      if (path === '/integrations/import-jobs/J1/draft/') {
        if (opts.patchGate) await opts.patchGate
        return jsonResponse(importJob({ status: 'ready', draft: { team: [resolved, ok] }, ...opts.ready }))
      }
      if (path === '/integrations/import-jobs/J1/confirm/') {
        const done: Partial<ImportJob> = {
          status: 'done',
          draft: { team: [resolved, ok] },
          result: {
            contacts_created: 2,
            contacts_linked: 0,
            linked_late: 0,
            already_in_tour: 0,
            added_to_group: 2,
            skipped: 0,
            team_group_uuid: 'G1',
            team_group_is_default: true,
            contact_uuids: ['N1', 'N2'],
            ...opts.result,
          },
        }
        return jsonResponse(importJob(done))
      }
      if (path === '/contacts/') return jsonResponse(page([]))
      return jsonResponse({}, 404)
    })
    vi.stubGlobal('fetch', fn)
    return log
  }

  const zoneStub = {
    name: 'ImportDropZone',
    props: ['tourUuid', 'entryPoint', 'compact'],
    emits: ['created'],
    template: '<div data-test="zone-stub" :data-entry="entryPoint" :data-tour="tourUuid" />',
  }

  it('crear → progreso → revisión compacta → confirm → importDone → next', async () => {
    const log = setupImportFetch()
    const fetchContacts = vi.spyOn(useContactsStore(), 'fetchContacts').mockResolvedValue()
    const invalidate = vi.spyOn(useReminderCatalogStore(), 'invalidate').mockResolvedValue()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
    })
    await router.push('/home')
    await router.isReady()
    const w = mount(OnbCrewStep, {
      props: { tourId: 1 },
      global: { plugins: [router, i18n], stubs: { ImportDropZone: zoneStub } },
    })
    await flushPromises()

    await w.get('[data-test="crew-source-file"]').trigger('click')
    const zone = w.get('[data-test="zone-stub"]')
    expect(zone.attributes('data-entry')).toBe('onboarding')
    expect(zone.attributes('data-tour')).toBe('T1')

    w.findComponent({ name: 'ImportDropZone' }).vm.$emit('created', importJob({ status: 'uploaded' }))
    await flushPromises()

    // Revisión compacta en el propio paso: primero la fila por resolver.
    const review = w.get('[data-test="crew-import-review"]')
    expect(review.findAll('[data-row]')[0].attributes('data-row')).toBe('t1')
    expect(w.get('[data-test="crew-import-confirm"]').attributes('disabled')).toBeDefined()
    expect(review.get('[data-test="import-row-link"]').text()).toContain('Es Juan Pérez')

    await review.get('[data-test="import-row-other"]').trigger('click')
    await flushPromises()
    const patch = log.find((c) => c.path === '/integrations/import-jobs/J1/draft/')
    expect(patch?.method).toBe('PATCH')
    expect(patch?.body).toEqual({ rows: [{ client_id: 't1', action: 'create', reviewed: true }] })
    expect(w.get('[data-test="crew-import-confirm"]').attributes('disabled')).toBeUndefined()

    await w.get('[data-test="crew-import-confirm"]').trigger('click')
    await flushPromises()
    expect(log.some((c) => c.method === 'POST' && c.path === '/integrations/import-jobs/J1/confirm/')).toBe(true)
    expect(fetchContacts).toHaveBeenCalled()
    expect(invalidate).toHaveBeenCalledWith('T1')
    expect(w.get('[data-test="crew-import-done"]').text()).toContain(
      '2 personas añadidas al Equipo de la gira'
    )

    await w.get('[data-test="crew-import-next"]').trigger('click')
    expect(w.emitted('next')).toHaveLength(1)
  })

  async function mountWithZone() {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
    })
    await router.push('/home')
    await router.isReady()
    const w = mount(OnbCrewStep, {
      props: { tourId: 1 },
      global: { plugins: [router, i18n], stubs: { ImportDropZone: zoneStub } },
    })
    await flushPromises()
    await w.get('[data-test="crew-source-file"]').trigger('click')
    w.findComponent({ name: 'ImportDropZone' }).vm.$emit('created', importJob({ status: 'uploaded' }))
    await flushPromises()
    return w
  }

  it('Confirmar desactivado con un PATCH en cola y un doble clic lanza un solo confirm', async () => {
    let open = () => {}
    const patchGate = new Promise<void>((r) => (open = r))
    const log = setupImportFetch({ team: [ok], patchGate })
    vi.spyOn(useContactsStore(), 'fetchContacts').mockResolvedValue()
    vi.spyOn(useReminderCatalogStore(), 'invalidate').mockResolvedValue()
    const w = await mountWithZone()
    const btn = () => w.get('[data-test="crew-import-confirm"]')
    expect(btn().attributes('disabled')).toBeUndefined()

    const box = w.get('[data-row="t2"] [data-test="import-row-ingroup"]')
    ;(box.element as HTMLInputElement).checked = false
    await box.trigger('change')
    expect(btn().attributes('disabled')).toBeDefined()

    open()
    await flushPromises()
    expect(btn().attributes('disabled')).toBeUndefined()

    // Dos clics en el mismo tick (antes de que el DOM se desactive): un solo confirm.
    void btn().trigger('click')
    void btn().trigger('click')
    await flushPromises()
    const confirms = log.filter((c) => c.method === 'POST' && c.path === '/integrations/import-jobs/J1/confirm/')
    expect(confirms).toHaveLength(1)
  })

  it('D11 y D10: estimación de WhatsApp en la revisión y aviso si quien confirma no está en el equipo', async () => {
    setupImportFetch({
      team: [ok],
      ready: {
        whatsapp_estimate: { per_person: 5, people: 2, total: 10, remaining: 4, plan_limit: 50, exceeds: true },
      },
      result: { confirmer_in_team: false },
    })
    vi.spyOn(useContactsStore(), 'fetchContacts').mockResolvedValue()
    vi.spyOn(useReminderCatalogStore(), 'invalidate').mockResolvedValue()
    const w = await mountWithZone()
    const review = w.get('[data-test="crew-import-review"]')
    expect(review.get('[data-test="import-wa-estimate-line"]').text()).toBe(
      'Unos 10 WhatsApp durante la gira · te quedan 4 en tu plan'
    )
    expect(review.find('[data-test="import-wa-estimate-exceeds"]').exists()).toBe(true)

    await w.get('[data-test="crew-import-confirm"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="crew-import-confirmer-outside"]').text()).toBe(
      'Tú no estás en el Equipo de la gira: los avisos solo te llegarán en la app.'
    )
  })

  it('en Manual, la pista pasa a la fuente "Hoja o foto" (lote 3)', async () => {
    setupFetch()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
    })
    await router.push('/home')
    await router.isReady()
    const w = mount(OnbCrewStep, {
      props: { tourId: 1 },
      global: { plugins: [router, i18n], stubs: { ImportDropZone: zoneStub } },
    })
    await flushPromises()
    await w
      .findAll('div')
      .find((d) => d.text() === `Manual${i18n.global.t('onboarding.crew.manualSub')}`)!
      .trigger('click')
    await flushPromises()
    expect(w.get('[data-test="manual-import-hint"]').text()).toContain(
      i18n.global.t('importer.contactsTab.manualHintCta')
    )
    await w.get('[data-test="manual-import-hint-cta"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="manual-import-hint"]').exists()).toBe(false)
    expect(w.get('[data-test="zone-stub"]').attributes('data-entry')).toBe('onboarding')
  })
})
