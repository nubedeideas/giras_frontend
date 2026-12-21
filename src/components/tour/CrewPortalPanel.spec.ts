import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { recipientRow, recipientsPayload } from '@/test/daySheetRecipients'
import CrewPortalPanel from './CrewPortalPanel.vue'

const URL_A = 'https://giras.pro/crew/aaa-1.sig'
const URL_B = 'https://giras.pro/crew/aaa-2.sig'

function link(url: string | null, version = 1) {
  return {
    uuid: 'l1',
    url,
    version,
    created_at: '2026-11-20T10:00:00Z',
    rotated_at: null,
    revoked_at: null,
    view_count: 3,
    first_viewed_at: '2026-11-21T10:00:00Z',
    last_viewed_at: '2026-11-22T10:00:00Z',
  }
}

function row(uuid: string, state: string, l: ReturnType<typeof link> | null) {
  return {
    contact: { uuid, display_name: `Persona ${uuid}`, has_phone: true, has_email: false },
    sources: ['default_group'],
    state,
    link: l,
  }
}

type Handler = (url: string, init?: RequestInit) => Response | undefined

function setupFetch(
  rows: unknown[],
  extra: Handler = () => undefined,
  tourOver: Record<string, unknown> = {}
) {
  const tour = {
    uuid: 'T1',
    status: 'active',
    crew_portal_enabled: true,
    crew_portal_days: 7,
    ...tourOver,
  }
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    const custom = extra(url, init)
    if (custom) return custom
    if (url.includes('/day-sheet-contacts/')) return jsonResponse({ count: 0, results: [] })
    if (url.includes('/day-sheet-recipients/')) return jsonResponse(recipientsPayload())
    if (url.endsWith('/tours/T1/') && init?.method === 'PATCH') {
      Object.assign(tour, JSON.parse(String(init.body)))
      return jsonResponse(tour)
    }
    if (url.endsWith('/tours/T1/')) return jsonResponse(tour)
    if (url.includes('/crew-links/?')) {
      return jsonResponse({ count: rows.length, next: null, previous: null, results: rows })
    }
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function calls(fn: ReturnType<typeof setupFetch>) {
  return fn.mock.calls.map(([u, init]) => `${init?.method ?? 'GET'} ${String(u)}`)
}

const writeText = vi.fn<(s: string) => Promise<void>>()

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function mountPanel(props: { canImport?: boolean } = {}) {
  return mount(CrewPortalPanel, {
    props: { tourUuid: 'T1', ...props },
    global: { plugins: [i18n], stubs: { teleport: true, transition: false } },
  })
}

describe('CrewPortalPanel', () => {
  it('lista el crew con procedencia, estado y visitas', async () => {
    setupFetch([row('c1', 'active', link(URL_A)), row('c2', 'none', null)])
    const w = mountPanel()
    await flushPromises()
    const rows = w.findAll('[data-testid="crew-link-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('Grupo por defecto')
    expect(rows[0].text()).toContain('Activo')
    expect(rows[0].text()).toContain('3 visitas')
    expect(rows[1].text()).toContain('Sin enlace')
    expect(rows[1].text()).toContain('Aún no lo ha abierto')
  })

  it('vacío', async () => {
    setupFetch([])
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="crew-links-empty"]').exists()).toBe(true)
    // Sin canImport (staff no admin): solo el texto.
    expect(w.find('[data-testid="crew-links-empty-import"]').exists()).toBe(false)
  })

  it('vacío con canImport: botón "Importar equipo" que emite importTeam', async () => {
    setupFetch([])
    const w = mountPanel({ canImport: true })
    await flushPromises()
    const btn = w.get('[data-testid="crew-links-empty-import"]')
    expect(btn.text()).toBe('Importar equipo')
    await btn.trigger('click')
    expect(w.emitted('importTeam')).toHaveLength(1)
  })

  it('con crew no ofrece importar aunque pueda', async () => {
    setupFetch([row('c1', 'active', link(URL_A))])
    const w = mountPanel({ canImport: true })
    await flushPromises()
    expect(w.find('[data-testid="crew-links-empty-import"]').exists()).toBe(false)
  })

  it('copiar con url no llama a la API y copia', async () => {
    const fn = setupFetch([row('c1', 'active', link(URL_A))])
    const w = mountPanel()
    await flushPromises()
    const before = fn.mock.calls.length
    await w.get('[data-testid="crew-copy"]').trigger('click')
    await flushPromises()
    expect(fn.mock.calls.length).toBe(before)
    expect(writeText).toHaveBeenCalledWith(URL_A)
    expect(w.get('[data-testid="crew-feedback"]').text()).toBe('Enlace copiado')
  })

  it('copiar sin url llama a ensureCrewLink y copia el enlace nuevo', async () => {
    const fn = setupFetch([row('c2', 'none', null)], (url, init) =>
      init?.method === 'POST' && url.endsWith('/crew-links/c2/')
        ? jsonResponse(row('c2', 'active', link(URL_A)), 201)
        : undefined
    )
    const w = mountPanel()
    await flushPromises()
    await w.get('[data-testid="crew-copy"]').trigger('click')
    await flushPromises()
    expect(calls(fn)).toContain('POST http://api.test/api/tours/T1/crew-links/c2/')
    expect(writeText).toHaveBeenCalledWith(URL_A)
    expect(w.get('[data-testid="crew-link-row"]').text()).toContain('Activo')
  })

  it('regenerar pide confirmación antes de rotar y copia el enlace nuevo', async () => {
    const fn = setupFetch([row('c1', 'active', link(URL_A))], (url, init) =>
      init?.method === 'POST' && url.endsWith('/crew-links/c1/rotate/')
        ? jsonResponse(row('c1', 'active', link(URL_B, 2)))
        : undefined
    )
    const w = mountPanel()
    await flushPromises()
    await w.get('[data-testid="crew-rotate"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="crew-confirm-text"]').text()).toBe(
      'El enlace anterior dejará de funcionar. ¿Regenerarlo?'
    )
    expect(calls(fn).some((c) => c.includes('/rotate/'))).toBe(false)

    await w.get('[data-testid="crew-confirm"]').trigger('click')
    await flushPromises()
    expect(calls(fn)).toContain('POST http://api.test/api/tours/T1/crew-links/c1/rotate/')
    expect(writeText).toHaveBeenCalledWith(URL_B)
  })

  it('revocar pide confirmación y actualiza el estado', async () => {
    const fn = setupFetch([row('c1', 'active', link(URL_A))], (url, init) =>
      init?.method === 'POST' && url.endsWith('/crew-links/c1/revoke/')
        ? jsonResponse(row('c1', 'revoked', link(null)))
        : undefined
    )
    const w = mountPanel()
    await flushPromises()
    await w.get('[data-testid="crew-revoke"]').trigger('click')
    await flushPromises()
    expect(calls(fn).some((c) => c.includes('/revoke/'))).toBe(false)
    await w.get('[data-testid="crew-confirm"]').trigger('click')
    await flushPromises()
    expect(calls(fn)).toContain('POST http://api.test/api/tours/T1/crew-links/c1/revoke/')
    expect(w.get('[data-testid="crew-link-row"]').text()).toContain('Revocado')
    expect(w.find('[data-testid="crew-copy"]').exists()).toBe(false)
  })

  it('el interruptor y los días hacen PATCH de la gira', async () => {
    const fn = setupFetch([row('c1', 'active', link(URL_A))])
    const w = mountPanel()
    await flushPromises()
    await w.get('[data-testid="crew-enabled"]').trigger('click')
    await flushPromises()
    await w.get('[data-testid="crew-days"]').setValue('14')
    await flushPromises()
    const patches = fn.mock.calls
      .filter(([, init]) => init?.method === 'PATCH')
      .map(([, init]) => JSON.parse(String(init?.body)))
    expect(patches).toEqual([{ crew_portal_enabled: false }, { crew_portal_days: 14 }])
    expect(w.get('[data-testid="crew-enabled"]').attributes('aria-checked')).toBe('false')
  })

  it.each([
    ['cancelada', { status: 'cancelled' }, 'La gira está cancelada'],
    ['caducada', { crew_portal_expires_on: '2020-01-01' }, 'ha caducado'],
  ])('gira %s: sin Copiar ni Regenerar y con aviso', async (_name, over, notice) => {
    setupFetch([row('c1', 'active', link(URL_A)), row('c2', 'none', null)], undefined, over)
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="crew-copy"]').exists()).toBe(false)
    expect(w.find('[data-testid="crew-rotate"]').exists()).toBe(false)
    expect(w.find('[data-testid="crew-revoke"]').exists()).toBe(true)
    expect(w.get('[data-testid="crew-blocked"]').text()).toContain(notice)
  })

  it('filas disabled/expired no ofrecen Copiar ni Regenerar', async () => {
    setupFetch([row('c1', 'expired', link(null)), row('c2', 'disabled', link(null))])
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="crew-copy"]').exists()).toBe(false)
    expect(w.find('[data-testid="crew-rotate"]').exists()).toBe(false)
  })

  it('muestra el 400 portal_unavailable del backend al copiar', async () => {
    setupFetch([row('c2', 'none', null)], (url, init) =>
      init?.method === 'POST' && url.endsWith('/crew-links/c2/')
        ? jsonResponse({ code: 'portal_unavailable', detail: 'El portal no está disponible.' }, 400)
        : undefined
    )
    const w = mountPanel()
    await flushPromises()
    await w.get('[data-testid="crew-copy"]').trigger('click')
    await flushPromises()
    expect(writeText).not.toHaveBeenCalled()
    expect(w.get('[data-testid="crew-feedback"]').text()).toBe('El portal no está disponible.')
  })

  it('si la respuesta no trae url, explica el estado del enlace', async () => {
    setupFetch([row('c2', 'none', null)], (url, init) =>
      init?.method === 'POST' && url.endsWith('/crew-links/c2/')
        ? jsonResponse(row('c2', 'expired', link(null)), 200)
        : undefined
    )
    const w = mountPanel()
    await flushPromises()
    await w.get('[data-testid="crew-copy"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="crew-feedback"]').text()).toBe('Caducado')
  })

  it('monta «Quién recibe el day sheet» antes de los contactos y la recarga con el portal', async () => {
    const fn = setupFetch([row('c1', 'active', link(URL_A))], (url) =>
      url.includes('/day-sheet-recipients/')
        ? jsonResponse(recipientsPayload({ results: [recipientRow('r1')] }))
        : undefined
    )
    const w = mountPanel({ canImport: true })
    await flushPromises()
    const html = w.html()
    expect(html.indexOf('data-testid="dsr"')).toBeGreaterThan(-1)
    expect(html.indexOf('data-testid="dsr"')).toBeLessThan(html.indexOf('data-testid="ds-contacts"'))
    expect(w.findAll('[data-testid="dsr-row"]')).toHaveLength(1)
    const recipientsGets = () =>
      calls(fn).filter((c) => c === 'GET http://api.test/api/tours/T1/day-sheet-recipients/')
        .length
    expect(recipientsGets()).toBe(1)

    // Apagar el portal cambia el estado de los enlaces: la sección se recarga después del
    // PATCH, no con el cambio optimista del interruptor (leería el estado viejo).
    await w.get('[data-testid="crew-enabled"]').trigger('click')
    await flushPromises()
    const all = calls(fn)
    const patchAt = all.indexOf('PATCH http://api.test/api/tours/T1/')
    const reloadAt = all.lastIndexOf('GET http://api.test/api/tours/T1/day-sheet-recipients/')
    expect(recipientsGets()).toBe(2)
    expect(reloadAt).toBeGreaterThan(patchAt)
  })

  it('portal apagado al montar: un solo GET de destinatarios', async () => {
    const fn = setupFetch([row('c1', 'disabled', link(null))], undefined, {
      crew_portal_enabled: false,
    })
    mountPanel()
    await flushPromises()
    expect(
      calls(fn).filter((c) => c === 'GET http://api.test/api/tours/T1/day-sheet-recipients/')
    ).toHaveLength(1)
  })

  it('revocar, regenerar y cambiar los días recargan «Quién recibe el day sheet»', async () => {
    const fn = setupFetch([row('c1', 'active', link(URL_A))], (url, init) => {
      if (init?.method === 'POST' && url.endsWith('/crew-links/c1/revoke/')) {
        return jsonResponse(row('c1', 'revoked', link(null)))
      }
      if (init?.method === 'POST' && url.endsWith('/crew-links/c1/rotate/')) {
        return jsonResponse(row('c1', 'active', link(URL_B, 2)))
      }
      return undefined
    })
    const w = mountPanel()
    await flushPromises()
    const gets = () =>
      calls(fn).filter((c) => c === 'GET http://api.test/api/tours/T1/day-sheet-recipients/')
        .length
    expect(gets()).toBe(1)

    await w.get('[data-testid="crew-rotate"]').trigger('click')
    await w.get('[data-testid="crew-confirm"]').trigger('click')
    await flushPromises()
    expect(gets()).toBe(2)

    await w.get('[data-testid="crew-revoke"]').trigger('click')
    await w.get('[data-testid="crew-confirm"]').trigger('click')
    await flushPromises()
    expect(gets()).toBe(3)

    await w.get('[data-testid="crew-days"]').setValue('14')
    await flushPromises()
    expect(gets()).toBe(4)
  })

  it('el vacío de la sección reemite importTeam', async () => {
    setupFetch([row('c1', 'active', link(URL_A))])
    const w = mountPanel({ canImport: true })
    await flushPromises()
    await w.get('[data-testid="dsr-empty-import"]').trigger('click')
    expect(w.emitted('importTeam')).toHaveLength(1)
  })

  it('al cambiar de gira vacía la lista y descarta la respuesta tardía de la anterior', async () => {
    let resolveT1: (r: Response) => void = () => {}
    const fn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url.includes('/day-sheet-contacts/')) return jsonResponse({ count: 0, results: [] })
      if (url.includes('/day-sheet-recipients/')) return jsonResponse(recipientsPayload())
      if (url.includes('/tours/T1/crew-links/')) return new Promise<Response>((r) => (resolveT1 = r))
      if (url.includes('/tours/T2/crew-links/')) {
        return jsonResponse({ count: 1, next: null, previous: null, results: [row('x2', 'none', null)] })
      }
      return jsonResponse({ uuid: 'T?', status: 'active', crew_portal_enabled: true, crew_portal_days: 7 })
    })
    vi.stubGlobal('fetch', fn)
    const w = mountPanel()
    await flushPromises()
    await w.setProps({ tourUuid: 'T2' })
    await flushPromises()
    resolveT1(
      jsonResponse({ count: 1, next: null, previous: null, results: [row('x1', 'active', link(URL_A))] })
    )
    await flushPromises()
    const rows = w.findAll('[data-testid="crew-link-row"]')
    expect(rows).toHaveLength(1)
    expect(rows[0].text()).toContain('Persona x2')
  })

  it('al cambiar de gira no se ven las filas anteriores mientras carga', async () => {
    const fn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url.includes('/day-sheet-contacts/')) return jsonResponse({ count: 0, results: [] })
      if (url.includes('/day-sheet-recipients/')) return jsonResponse(recipientsPayload())
      if (url.includes('/tours/T2/crew-links/')) return new Promise<Response>(() => {})
      if (url.includes('/crew-links/')) {
        return jsonResponse({ count: 1, next: null, previous: null, results: [row('x1', 'active', link(URL_A))] })
      }
      return jsonResponse({ status: 'active', crew_portal_enabled: true, crew_portal_days: 7 })
    })
    vi.stubGlobal('fetch', fn)
    const w = mountPanel()
    await flushPromises()
    expect(w.findAll('[data-testid="crew-link-row"]')).toHaveLength(1)
    await w.setProps({ tourUuid: 'T2' })
    await flushPromises()
    expect(w.findAll('[data-testid="crew-link-row"]')).toHaveLength(0)
    expect(w.find('[data-testid="crew-links-loading"]').exists()).toBe(true)
  })

  // ─── Wallet (W5 §4.3) ──────────────────────────────────────────────────────

  describe('pases de Wallet', () => {
    const WALLET_ON = {
      wallet_passes_available: true,
      wallet_notices_enabled: true,
      timezone: 'Europe/Madrid',
    }

    function wRow(
      uuid: string,
      wallet: Record<string, unknown> | null | undefined,
      over: { has_phone?: boolean; state?: string } = {}
    ) {
      const r: Record<string, unknown> = row(uuid, over.state ?? 'active', link(URL_A))
      r.contact = {
        uuid,
        display_name: `Persona ${uuid}`,
        has_phone: over.has_phone ?? true,
        has_email: false,
      }
      if (wallet !== undefined) r.wallet = wallet
      return r
    }

    const empty = { passes: [], link_sent_at: null, last_notice_at: null }
    const installedIos = {
      passes: [{ platform: 'ios', status: 'installed', installed_at: '2026-12-15T10:00:00Z' }],
      link_sent_at: '2026-12-14T10:00:00Z',
      last_notice_at: '2026-12-21T22:30:00Z',
    }
    const sent = { passes: [], link_sent_at: '2026-12-20T10:00:00Z', last_notice_at: null }

    function rowByName(w: ReturnType<typeof mountPanel>, uuid: string) {
      const found = w
        .findAll('[data-testid="crew-link-row"]')
        .find((r) => r.text().includes(`Persona ${uuid}`))
      if (!found) throw new Error(`sin fila ${uuid}`)
      return found
    }

    beforeEach(() => {
      vi.useFakeTimers({ now: new Date('2026-12-21T10:00:00Z'), shouldAdvanceTime: true })
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it.each([
      ['false', { wallet_passes_available: false, wallet_notices_enabled: true }],
      ['ausente', {}],
    ])('wallet_passes_available %s: nada de Wallet aunque las filas traigan wallet', async (_n, over) => {
      setupFetch([wRow('c1', installedIos), wRow('c2', empty)], undefined, over)
      const w = mountPanel()
      await flushPromises()
      expect(w.findAll('[data-testid="crew-link-row"]')).toHaveLength(2)
      expect(w.find('[data-testid="wallet-notices-toggle"]').exists()).toBe(false)
      expect(w.find('[data-testid="crew-wallet-status"]').exists()).toBe(false)
      expect(w.find('[data-testid="crew-wallet-resend"]').exists()).toBe(false)
    })

    it('encendida: estado por persona, último aviso en la zona de la gira y botones', async () => {
      setupFetch([wRow('c1', installedIos), wRow('c2', empty), wRow('c3', sent)], undefined, WALLET_ON)
      const w = mountPanel()
      await flushPromises()
      expect(w.get('[data-testid="wallet-notices-toggle"]').attributes('aria-checked')).toBe('true')

      const r1 = rowByName(w, 'c1')
      const st1 = r1.get('[data-testid="crew-wallet-status"]')
      expect(st1.get('[data-status]').attributes('data-status')).toBe('sent')
      expect(st1.text()).toContain('En Wallet')
      expect(st1.text()).toContain('iPhone')
      // 22:30Z = 23:30 del 21 en Madrid
      expect(st1.get('[data-testid="crew-wallet-last-notice"]').text()).toBe(
        'Último aviso en el pase: 21 dic, 23:30'
      )
      expect(st1.find('.font-time.tnum').exists()).toBe(true)
      expect(r1.find('[data-testid="crew-wallet-resend"]').exists()).toBe(false)

      const r2 = rowByName(w, 'c2')
      expect(r2.get('[data-testid="crew-wallet-status"]').text()).toContain('Sin pase')
      expect(r2.get('[data-testid="crew-wallet-resend"]').text()).toBe('Enviar enlace del pase')

      const r3 = rowByName(w, 'c3')
      expect(r3.get('[data-testid="crew-wallet-status"]').text()).toContain('Enviado')
      expect(r3.get('[data-testid="crew-wallet-status"] [data-status]').attributes('data-status')).toBe(
        'scheduled'
      )
      expect(r3.get('[data-testid="crew-wallet-resend"]').text()).toBe('Reenviar enlace del pase')
    })

    it('último aviso en la zona del pase (wallet.timezone), no en la de la gira', async () => {
      // Gira en Madrid, pase en Ciudad de México: 22:30Z = 16:30 del 21 en CDMX (23:30 en Madrid)
      setupFetch([wRow('c1', { ...installedIos, timezone: 'America/Mexico_City' })], undefined, WALLET_ON)
      const w = mountPanel()
      await flushPromises()
      expect(w.get('[data-testid="crew-wallet-last-notice"]').text()).toBe(
        'Último aviso en el pase: 21 dic, 16:30'
      )
    })

    it('cambio de día según la zona del pase', async () => {
      // 23:30Z: 22 dic 00:30 en Madrid (pase), 21 dic 17:30 en CDMX (gira)
      const late = { ...installedIos, last_notice_at: '2026-12-21T23:30:00Z', timezone: 'Europe/Madrid' }
      setupFetch([wRow('c1', late)], undefined, { ...WALLET_ON, timezone: 'America/Mexico_City' })
      const w = mountPanel()
      await flushPromises()
      expect(w.get('[data-testid="crew-wallet-last-notice"]').text()).toBe(
        'Último aviso en el pase: 22 dic, 00:30'
      )
    })

    it('sin wallet.timezone (respuesta antigua): respaldo en la zona de la gira', async () => {
      const late = { ...installedIos, last_notice_at: '2026-12-21T23:30:00Z' }
      setupFetch([wRow('c1', late)], undefined, { ...WALLET_ON, timezone: 'America/Mexico_City' })
      const w = mountPanel()
      await flushPromises()
      expect(w.get('[data-testid="crew-wallet-last-notice"]').text()).toBe(
        'Último aviso en el pase: 21 dic, 17:30'
      )
    })

    it('la fila que devuelve send-wallet-link trae su zona y se respeta', async () => {
      setupFetch(
        [wRow('c2', { ...empty, timezone: 'America/Mexico_City' })],
        (url, init) =>
          init?.method === 'POST' && url.endsWith('/crew-links/c2/send-wallet-link/')
            ? jsonResponse({
                row: wRow('c2', {
                  passes: [],
                  link_sent_at: '2026-12-21T22:30:00Z',
                  last_notice_at: '2026-12-21T22:30:00Z',
                  timezone: 'America/Mexico_City',
                }),
              })
            : undefined,
        WALLET_ON
      )
      const w = mountPanel()
      await flushPromises()
      await w.get('[data-testid="crew-wallet-resend"]').trigger('click')
      await flushPromises()
      await w.get('[data-testid="crew-confirm"]').trigger('click')
      await flushPromises()
      expect(w.get('[data-testid="crew-wallet-last-notice"]').text()).toBe(
        'Último aviso en el pase: 21 dic, 16:30'
      )
    })

    it('gira apagada: sin «Sin pase» ni reenviar; quien tiene pase sí muestra su estado', async () => {
      setupFetch([wRow('c1', installedIos), wRow('c2', empty)], undefined, {
        ...WALLET_ON,
        wallet_notices_enabled: false,
      })
      const w = mountPanel()
      await flushPromises()
      expect(w.get('[data-testid="wallet-notices-toggle"]').attributes('aria-checked')).toBe('false')
      expect(rowByName(w, 'c1').find('[data-testid="crew-wallet-status"]').exists()).toBe(true)
      expect(rowByName(w, 'c2').find('[data-testid="crew-wallet-status"]').exists()).toBe(false)
      expect(w.find('[data-testid="crew-wallet-resend"]').exists()).toBe(false)
    })

    it('encender el interruptor muestra los botones sin recargar la lista', async () => {
      const fn = setupFetch([wRow('c2', empty)], undefined, {
        ...WALLET_ON,
        wallet_notices_enabled: false,
      })
      const w = mountPanel()
      await flushPromises()
      const listGets = () => calls(fn).filter((c) => c.includes('/crew-links/?')).length
      expect(listGets()).toBe(1)
      await w.get('[data-testid="wallet-notices-toggle"]').trigger('click')
      await flushPromises()
      expect(w.find('[data-testid="crew-wallet-resend"]').exists()).toBe(true)
      expect(listGets()).toBe(1)
    })

    it('sin teléfono o con el portal apagado: sin botón', async () => {
      setupFetch([wRow('c1', empty, { has_phone: false })], undefined, WALLET_ON)
      const a = mountPanel()
      await flushPromises()
      expect(a.find('[data-testid="crew-wallet-status"]').exists()).toBe(true)
      expect(a.find('[data-testid="crew-wallet-resend"]').exists()).toBe(false)

      setupFetch([wRow('c2', empty, { state: 'disabled' })], undefined, {
        ...WALLET_ON,
        crew_portal_enabled: false,
      })
      const b = mountPanel()
      await flushPromises()
      expect(b.find('[data-testid="crew-wallet-resend"]').exists()).toBe(false)
    })

    it('fila sin la clave wallet (backend anterior): sin estado ni botón', async () => {
      setupFetch([wRow('c1', undefined)], undefined, WALLET_ON)
      const w = mountPanel()
      await flushPromises()
      expect(w.findAll('[data-testid="crew-link-row"]')).toHaveLength(1)
      expect(w.find('[data-testid="crew-wallet-status"]').exists()).toBe(false)
      expect(w.find('[data-testid="crew-wallet-resend"]').exists()).toBe(false)
    })

    const SEND = '/crew-links/c2/send-wallet-link/'

    async function openAndConfirm(w: ReturnType<typeof mountPanel>) {
      await w.get('[data-testid="crew-wallet-resend"]').trigger('click')
      await flushPromises()
      await w.get('[data-testid="crew-confirm"]').trigger('click')
      await flushPromises()
    }

    it('reenviar: confirma sin importes, POST y la fila pasa a «Enviado»', async () => {
      const fn = setupFetch(
        [wRow('c2', empty)],
        (url, init) =>
          init?.method === 'POST' && url.endsWith(SEND)
            ? jsonResponse({ row: wRow('c2', sent) })
            : undefined,
        WALLET_ON
      )
      const w = mountPanel()
      await flushPromises()
      await w.get('[data-testid="crew-wallet-resend"]').trigger('click')
      await flushPromises()
      const confirm = w.get('[data-testid="crew-confirm-text"]').text()
      expect(confirm).toContain('«Añadir a Wallet»')
      expect(confirm).toContain('Gasta 1 WhatsApp del cupo de la gira.')
      expect(confirm).not.toMatch(/USD|\$/)
      expect(calls(fn).some((c) => c.includes('send-wallet-link'))).toBe(false)

      await w.get('[data-testid="crew-confirm"]').trigger('click')
      await flushPromises()
      expect(calls(fn)).toContain(`POST http://api.test/api/tours/T1${SEND}`)
      expect(calls(fn).some((c) => c.includes('tour-passes'))).toBe(false)
      const r = rowByName(w, 'c2')
      expect(r.get('[data-testid="crew-wallet-status"]').text()).toContain('Enviado')
      expect(r.get('[data-testid="crew-feedback"]').text()).toBe('Enlace del pase enviado')
    })

    it('403 plan_limit_reached: texto de cupo agotado', async () => {
      setupFetch(
        [wRow('c2', empty)],
        (url, init) =>
          init?.method === 'POST' && url.endsWith(SEND)
            ? jsonResponse(
                {
                  success: false,
                  error: {
                    message: 'Plan limit reached',
                    status_code: 403,
                    details: { plan: ['x'], code: ['plan_limit_reached'], usage: {} },
                  },
                },
                403
              )
            : undefined,
        WALLET_ON
      )
      const w = mountPanel()
      await flushPromises()
      await openAndConfirm(w)
      const fb = w.get('[data-testid="crew-feedback"]').text()
      expect(fb).toBe('Se ha agotado el cupo de WhatsApp del plan de esta gira.')
      expect(fb).not.toContain('plan_limit_reached')
    })

    it('429 wallet_link_cooldown (plano): texto de espera', async () => {
      setupFetch(
        [wRow('c2', empty)],
        (url, init) =>
          init?.method === 'POST' && url.endsWith(SEND)
            ? jsonResponse({ code: 'wallet_link_cooldown', detail: 'Ya enviaste…' }, 429)
            : undefined,
        WALLET_ON
      )
      const w = mountPanel()
      await flushPromises()
      await openAndConfirm(w)
      expect(w.get('[data-testid="crew-feedback"]').text()).toBe(
        'Ya le has enviado el enlace hace un momento. Espera unos minutos para volver a enviarlo.'
      )
    })

    it('409 wallet_passes_disabled: texto y el botón desaparece', async () => {
      setupFetch(
        [wRow('c2', empty)],
        (url, init) =>
          init?.method === 'POST' && url.endsWith(SEND)
            ? jsonResponse({ code: 'wallet_passes_disabled', detail: 'x' }, 409)
            : undefined,
        WALLET_ON
      )
      const w = mountPanel()
      await flushPromises()
      await openAndConfirm(w)
      expect(w.get('[data-testid="crew-feedback"]').text()).toBe(
        'Activa «Avisos en Wallet» para enviar el enlace del pase.'
      )
      expect(w.find('[data-testid="crew-wallet-resend"]').exists()).toBe(false)
      expect(w.get('[data-testid="wallet-notices-toggle"]').attributes('aria-checked')).toBe('false')
    })

    it('cambio de gira con el reenvío en vuelo: la respuesta no toca la gira nueva', async () => {
      let resolveSend: (r: Response) => void = () => {}
      const fn = vi.fn<typeof fetch>(async (input, init) => {
        const url = String(input)
        if (url.includes('/day-sheet-contacts/')) return jsonResponse({ count: 0, results: [] })
        if (url.includes('/day-sheet-recipients/')) return jsonResponse(recipientsPayload())
        if (init?.method === 'POST' && url.endsWith(SEND)) {
          return new Promise<Response>((r) => (resolveSend = r))
        }
        if (url.includes('/crew-links/?')) {
          return jsonResponse({ count: 1, next: null, previous: null, results: [wRow('c2', empty)] })
        }
        return jsonResponse({ status: 'active', crew_portal_enabled: true, crew_portal_days: 7, ...WALLET_ON })
      })
      vi.stubGlobal('fetch', fn)
      const w = mountPanel()
      await flushPromises()
      await openAndConfirm(w)
      await w.setProps({ tourUuid: 'T2' })
      await flushPromises()
      resolveSend(jsonResponse({ row: wRow('c2', installedIos) }))
      await flushPromises()
      const r = rowByName(w, 'c2')
      expect(r.get('[data-testid="crew-wallet-status"]').text()).toContain('Sin pase')
      expect(w.find('[data-testid="crew-feedback"]').exists()).toBe(false)
    })

    it('Paleta B: sin text-*-400 ni hex sueltos en lo nuevo', async () => {
      setupFetch([wRow('c1', installedIos), wRow('c2', empty)], undefined, WALLET_ON)
      const w = mountPanel()
      await flushPromises()
      const html = [
        w.get('[data-testid="wallet-notices"]').html(),
        ...w.findAll('[data-testid="crew-wallet-status"]').map((x) => x.html()),
        ...w.findAll('[data-testid="crew-wallet-resend"]').map((x) => x.html()),
      ].join('\n')
      expect(html).not.toMatch(/text-\w+-400|bg-\[#/)
      expect(w.findAll('[data-testid="crew-wallet-status"] [data-status]')).toHaveLength(2)
    })
  })
})
