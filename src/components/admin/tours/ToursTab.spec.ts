import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubMatchMedia } from '@/test/reminders'
import { adminTourItem, adminTourStats } from '@/test/adminTours'
import type { AdminTourListItem } from '@/composables/useAdminTours'
import MobileDetailOverlay from '@/components/ui/MobileDetailOverlay.vue'
import ToursTab from './ToursTab.vue'

const ANA = { uuid: 'U1', email: 'ana@x.es', full_name: 'Ana López' }
const BEA = { uuid: 'U2', email: 'bea@x.es', full_name: '' }

function page(results: AdminTourListItem[], extra: Record<string, unknown> = {}) {
  return jsonResponse({ count: results.length, next: null, previous: null, results, ...extra })
}

const PLANS = {
  count: 2,
  next: null,
  previous: null,
  results: [
    { uuid: 'P1', code: 'free', name: 'Free' },
    { uuid: 'P2', code: 'premium', name: 'Premium' },
  ],
}

type ListHandler = (url: URL) => Response | Promise<Response>

/** Mock por URL: la lista la decide `list`, el resto respuestas fijas. */
function stub(list: ListHandler) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input))
    if (url.pathname === '/api/admin/tours/stats/') return jsonResponse(adminTourStats())
    if (url.pathname === '/api/admin/tours/') return list(url)
    if (url.pathname === '/api/admin/plans/') return jsonResponse(PLANS)
    if (url.pathname === '/api/users/') {
      return jsonResponse({ count: 0, next: null, previous: null, results: [] })
    }
    throw new Error(`fetch no mockeado: ${url}`)
  })
  vi.stubGlobal('fetch', fn)
  const listCalls = () =>
    fn.mock.calls
      .map(([u]) => new URL(String(u)))
      .filter((u) => u.pathname === '/api/admin/tours/')
  return { fn, listCalls }
}

const DetailStub = {
  name: 'AdminTourDetail',
  props: ['uuid'],
  emits: ['changed', 'actionStarted'],
  template: '<div data-test="detail" :data-uuid="uuid" />',
}

let router: ReturnType<typeof createRouter>

async function mountTab(path = '/admin?tab=tours') {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/admin', component: { template: '<div />' } }],
  })
  await router.push(path)
  await router.isReady()
  return mount(ToursTab, {
    global: { plugins: [i18n, router], stubs: { AdminTourDetail: DetailStub } },
  })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
})

afterEach(() => vi.unstubAllGlobals())

describe('ToursTab', () => {
  it('pide las activas por defecto, ordenadas por usuario, y agrupa por dueño', async () => {
    const { listCalls } = stub(() =>
      page([
        adminTourItem({ uuid: 'T1', owner: ANA }),
        adminTourItem({
          uuid: 'T2',
          owner: ANA,
          name: 'Gira B',
          exceeds_quota: true,
          notifications: {
            enabled: false,
            paused_at: '2026-12-04T10:00:00Z',
            paused_by_admin: true,
            pause_reason: 'Impago',
          },
          admin_state: 'paused',
        }),
        adminTourItem({
          uuid: 'T3',
          owner: BEA,
          quota: { used: 3, limit: 0, remaining: null, blocked: false },
        }),
      ])
    )
    const w = await mountTab()
    await flushPromises()

    const params = Object.fromEntries(listCalls()[0].searchParams)
    expect(params).toEqual({ page_size: '20', state: 'active', ordering: 'owner_email' })

    const groups = w.findAll('[data-testid="admin-tours-group"]')
    expect(groups).toHaveLength(2)
    expect(groups[0].text()).toContain('Ana López')
    expect(groups[0].text()).toContain('ana@x.es')
    expect(groups[0].get('[data-testid="admin-tours-group-count"]').text()).toBe('2 giras')
    expect(groups[1].get('[data-testid="admin-tours-group-count"]').text()).toBe('1 gira')

    const rows = w.findAll('[data-testid="admin-tour-row"]')
    expect(rows[0].find('[data-testid="admin-tour-exceeds"]').exists()).toBe(false)
    expect(rows[1].get('[data-testid="admin-tour-exceeds"]').text()).toBe('Supera el cupo')
    expect(rows[1].get('[data-testid="admin-tour-paused-by-admin"]').text()).toBe(
      'Pausada por admin'
    )
    expect(rows[1].get('[data-testid="admin-tour-state"]').text()).toBe('En pausa')
    expect(rows[0].get('[data-testid="admin-tour-quota"]').text()).toBe('120 de 1000 WhatsApp')
    expect(rows[2].get('[data-testid="admin-tour-quota"]').text()).toBe('3 WhatsApp · sin límite')
    expect(rows[0].get('[data-testid="admin-tour-scheduled"]').text()).toBe(
      '100 WhatsApp programados'
    )
    expect(rows[0].get('[data-testid="admin-tour-end"]').text()).toMatch(/^Termina el 7 dic/)
    expect(rows[0].get('[data-testid="admin-tour-end"]').classes()).toContain('font-time')
  })

  it('cifras de cabecera desde stats', async () => {
    stub(() => page([]))
    const w = await mountTab()
    await flushPromises()
    const values = w
      .get('[data-testid="admin-tours-stats"]')
      .findAll('[data-testid="stat-value"]')
      .map((v) => v.text())
    expect(values).toEqual(['1', '1', '100', '0'])
  })

  it('filtros a la query: estado, plan (de /admin/plans/), usuario y orden', async () => {
    const { listCalls } = stub(() => page([adminTourItem({ owner: ANA })]))
    const w = await mountTab()
    await flushPromises()

    const planOptions = w.get('[data-testid="admin-tours-plan"]').findAll('option')
    expect(planOptions.map((o) => o.text())).toEqual(['Todos los planes', 'Free', 'Premium'])
    const ownerOptions = w.get('[data-testid="admin-tours-owner"]').findAll('option')
    expect(ownerOptions.map((o) => o.text())).toEqual(['Todos los usuarios', 'ana@x.es'])

    await w.get('[data-testid="admin-tours-state"]').setValue('paused')
    await flushPromises()
    await w.get('[data-testid="admin-tours-plan"]').setValue('premium')
    await flushPromises()
    await w.get('[data-testid="admin-tours-owner"]').setValue('U1')
    await flushPromises()
    await w.get('[data-testid="admin-tours-ordering"]').setValue('-end_date')
    await flushPromises()

    const all = listCalls()
    const last = Object.fromEntries(all[all.length - 1].searchParams)
    expect(last).toEqual({
      page_size: '20',
      state: 'paused',
      plan: 'premium',
      owner: 'U1',
      ordering: '-end_date',
    })
    // Sin agrupar con otro orden: la fila lleva el email del dueño.
    expect(w.find('[data-testid="admin-tours-group"]').exists()).toBe(false)
    expect(w.get('[data-testid="admin-tour-row"]').text()).toContain('ana@x.es')
  })

  it('guardia de respuesta obsoleta: la lista del filtro anterior no pisa la nueva', async () => {
    let releaseFirst: (r: Response) => void = () => undefined
    stub((url) => {
      if (url.searchParams.get('state') === 'active') {
        return new Promise<Response>((resolve) => {
          releaseFirst = resolve
        })
      }
      return page([adminTourItem({ uuid: 'NEW', name: 'Gira nueva' })])
    })
    const w = await mountTab()
    await flushPromises()
    await w.get('[data-testid="admin-tours-state"]').setValue('all')
    await flushPromises()
    releaseFirst(page([adminTourItem({ uuid: 'OLD', name: 'Gira vieja' })]))
    await flushPromises()
    const rows = w.findAll('[data-testid="admin-tour-row"]')
    expect(rows.map((r) => r.attributes('data-uuid'))).toEqual(['NEW'])
  })

  it('cambiar de filtro anula la paginación del anterior mientras carga', async () => {
    const page2 = 'http://api.test/api/admin/tours/?page=2&page_size=20&state=active'
    let releaseNew: (r: Response) => void = () => undefined
    const { listCalls } = stub((url) => {
      if (url.searchParams.get('state') === 'all') {
        return new Promise<Response>((resolve) => {
          releaseNew = resolve
        })
      }
      return page(
        Array.from({ length: 20 }, (_, i) => adminTourItem({ uuid: `T${i}` })),
        { count: 21, next: page2 }
      )
    })
    const w = await mountTab()
    await flushPromises()
    const next = () => w.get('[data-testid="admin-pagination-next"]')
    expect(next().attributes('disabled')).toBeUndefined()

    await w.get('[data-testid="admin-tours-state"]').setValue('all')
    await flushPromises()
    // Durante la carga del filtro nuevo, «Siguiente» no puede pedir la página 2 del anterior.
    expect(next().attributes('disabled')).toBeDefined()
    await next().trigger('click')
    await flushPromises()
    expect(listCalls().some((u) => u.toString() === page2)).toBe(false)

    releaseNew(page([adminTourItem({ uuid: 'NEW' })], { count: 1 }))
    await flushPromises()
    expect(w.find('[data-testid="admin-pagination-next"]').exists()).toBe(false)
    const rows = w.findAll('[data-testid="admin-tour-row"]')
    expect(rows.map((r) => r.attributes('data-uuid'))).toEqual(['NEW'])
  })

  it('error con «Reintentar» que repite la última URL (misma página)', async () => {
    const page2 = 'http://api.test/api/admin/tours/?page=2&page_size=20&state=active'
    let failPage2 = true
    const { listCalls } = stub((url) => {
      if (url.searchParams.get('page') === '2') {
        if (failPage2) return jsonResponse({}, 500)
        return page([adminTourItem({ uuid: 'P2' })], { count: 21, previous: 'x' })
      }
      return page(
        Array.from({ length: 20 }, (_, i) => adminTourItem({ uuid: `T${i}` })),
        { count: 21, next: page2 }
      )
    })
    const w = await mountTab()
    await flushPromises()
    const navButtons = w.findAll('nav button')
    const next = navButtons[navButtons.length - 1]
    await next.trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(true)
    failPage2 = false
    await w.get('[data-testid="admin-state-retry"]').trigger('click')
    await flushPromises()
    const calls = listCalls()
    expect(calls[calls.length - 1].toString()).toBe(page2)
    const rows = w.findAll('[data-testid="admin-tour-row"]')
    expect(rows.map((r) => r.attributes('data-uuid'))).toEqual(['P2'])
  })

  it('vacío con su texto', async () => {
    stub(() => page([]))
    const w = await mountTab()
    await flushPromises()
    expect(w.get('[data-testid="admin-state-empty"]').text()).toBe('No hay giras con estos filtros')
  })

  it('elegir una fila abre el detalle; al cambiar algo recarga la lista y las cifras', async () => {
    const { fn, listCalls } = stub(() => page([adminTourItem({ uuid: 'T1' })]))
    const w = await mountTab()
    await flushPromises()
    expect(w.find('[data-testid="admin-tours-select-hint"]').exists()).toBe(true)
    await w.get('[data-testid="admin-tour-row"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="detail"]').attributes('data-uuid')).toBe('T1')
    expect(w.get('[data-testid="admin-tour-row"]').attributes('aria-current')).toBe('true')

    const statsBefore = fn.mock.calls.filter(([u]) => String(u).includes('/tours/stats/')).length
    w.getComponent(DetailStub).vm.$emit('changed')
    await flushPromises()
    expect(listCalls()).toHaveLength(2)
    expect(fn.mock.calls.filter(([u]) => String(u).includes('/tours/stats/')).length).toBe(
      statsBefore + 1
    )
  })
  it('Custom sin cupo (limit 0, remaining 0): «0 de 0», no «sin límite», y supera el cupo', async () => {
    stub(() =>
      page([
        adminTourItem({
          plan: { code: 'custom', name: 'Custom' },
          quota: { used: 0, limit: 0, remaining: 0, blocked: false },
          exceeds_quota: true,
        }),
      ])
    )
    const w = await mountTab()
    await flushPromises()
    const row = w.get('[data-testid="admin-tour-row"]')
    expect(row.get('[data-testid="admin-tour-quota"]').text()).toBe('0 de 0 WhatsApp')
    expect(row.get('[data-testid="admin-tour-exceeds"]').text()).toBe('Supera el cupo')
  })

  it('suscripción inactiva (blocked): badge «Suscripción inactiva» en lugar de «Supera el cupo»', async () => {
    stub(() =>
      page([
        adminTourItem({
          subscription: { uuid: 'S1', status: 'pending' },
          quota: { used: 0, limit: 500, remaining: 0, blocked: true },
          exceeds_quota: true,
        }),
      ])
    )
    const w = await mountTab()
    await flushPromises()
    const row = w.get('[data-testid="admin-tour-row"]')
    const badge = row.get('[data-testid="admin-tour-blocked"]')
    expect(badge.text()).toBe('Suscripción inactiva')
    expect(badge.attributes('data-status')).toBe('failed')
    expect(row.find('[data-testid="admin-tour-exceeds"]').exists()).toBe(false)
    expect(row.get('[data-testid="admin-tour-quota"]').text()).toBe('0 de 500 WhatsApp')
  })

  it('si falla la recarga tras un cambio, conserva la lista sin pintar error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let fail = false
    stub(() => (fail ? jsonResponse({}, 500) : page([adminTourItem({ uuid: 'T1' })])))
    const w = await mountTab()
    await flushPromises()
    await w.get('[data-testid="admin-tour-row"]').trigger('click')
    await flushPromises()
    fail = true
    w.getComponent(DetailStub).vm.$emit('changed')
    await flushPromises()
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(false)
    expect(w.findAll('[data-testid="admin-tour-row"]')).toHaveLength(1)
    expect(log).toHaveBeenCalled()
  })

  it('404 de la página al recargar (la gira salió del filtro): vuelve a la anterior', async () => {
    const page2 = 'http://api.test/api/admin/tours/?page=2&page_size=20&state=active'
    const page1 = 'http://api.test/api/admin/tours/?page_size=20&state=active'
    let gone = false
    const { listCalls } = stub((url) => {
      if (url.searchParams.get('page') === '2') {
        if (gone) return jsonResponse({ detail: 'Página inválida.' }, 404)
        return page([adminTourItem({ uuid: 'LAST' })], { count: 21, previous: page1 })
      }
      return page(
        Array.from({ length: 20 }, (_, i) => adminTourItem({ uuid: `T${i}` })),
        { count: 20 }
      )
    })
    const w = await mountTab()
    await flushPromises()
    // Ir a la página 2 a mano (la primera respuesta no trae `next` para este caso).
    const tab = w.vm as unknown as { $: { setupState: { load: (u?: string) => Promise<void> } } }
    await tab.$.setupState.load(page2)
    await flushPromises()
    await w.get('[data-testid="admin-tour-row"]').trigger('click')
    await flushPromises()
    gone = true
    w.getComponent(DetailStub).vm.$emit('changed')
    await flushPromises()
    const calls = listCalls()
    expect(calls[calls.length - 1].toString()).toBe(page1)
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(false)
    expect(w.findAll('[data-testid="admin-tour-row"]')).toHaveLength(20)
  })

  it('acción en vuelo y cambio de fila: al responder recarga lista y cifras igualmente', async () => {
    const { fn, listCalls } = stub(() =>
      page([adminTourItem({ uuid: 'T1' }), adminTourItem({ uuid: 'T2', name: 'Otra' })])
    )
    const w = await mountTab()
    await flushPromises()
    const rows = w.findAll('[data-testid="admin-tour-row"]')
    await rows[0].trigger('click')
    await flushPromises()
    let resolve: (v: unknown) => void = () => undefined
    const pending = new Promise((r) => {
      resolve = r
    })
    w.getComponent(DetailStub).vm.$emit('actionStarted', pending)
    // Se elige otra fila: el detalle de T1 se desmonta antes de la respuesta.
    await rows[1].trigger('click')
    await flushPromises()
    expect(w.get('[data-test="detail"]').attributes('data-uuid')).toBe('T2')
    const statsCalls = () => fn.mock.calls.filter(([u]) => String(u).includes('/tours/stats/'))
    const before = statsCalls().length
    resolve({ changed: true, held: 1 })
    await flushPromises()
    expect(listCalls()).toHaveLength(2)
    expect(statsCalls().length).toBe(before + 1)
  })

  it('acción con changed=false: no recarga', async () => {
    const { listCalls } = stub(() => page([adminTourItem({ uuid: 'T1' })]))
    const w = await mountTab()
    await flushPromises()
    await w.get('[data-testid="admin-tour-row"]').trigger('click')
    await flushPromises()
    w.getComponent(DetailStub).vm.$emit('actionStarted', Promise.resolve({ changed: false }))
    await flushPromises()
    expect(listCalls()).toHaveLength(1)
  })

  it('?tour= abre el detalle de una gira que no está en la página actual', async () => {
    stub(() => page([adminTourItem({ uuid: 'T1' })]))
    const w = await mountTab('/admin?tab=tours&tour=T9')
    await flushPromises()
    expect(w.get('[data-test="detail"]').attributes('data-uuid')).toBe('T9')
    expect(w.find('[data-testid="admin-tours-select-hint"]').exists()).toBe(false)
    expect(w.get('[data-testid="admin-tour-row"]').attributes('aria-current')).toBeUndefined()

    // Cambiar la query (otro enlace) cambia la gira abierta.
    await router.replace('/admin?tab=tours&tour=T1')
    await flushPromises()
    expect(w.get('[data-test="detail"]').attributes('data-uuid')).toBe('T1')
    expect(w.get('[data-testid="admin-tour-row"]').attributes('aria-current')).toBe('true')
  })

  it('elegir una fila escribe ?tour= conservando el resto de la query', async () => {
    stub(() => page([adminTourItem({ uuid: 'T1' })]))
    const w = await mountTab('/admin?tab=tours')
    await flushPromises()
    await w.get('[data-testid="admin-tour-row"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'tours', tour: 'T1' })
  })

  it('en móvil, cerrar el detalle quita tour de la query', async () => {
    stubMatchMedia(true)
    stub(() => page([adminTourItem({ uuid: 'T1' })]))
    const w = await mountTab('/admin?tab=tours&tour=T9')
    await flushPromises()
    const overlay = w.getComponent(MobileDetailOverlay)
    expect(overlay.props('show')).toBe(true)
    overlay.vm.$emit('close')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'tours' })
    expect(w.getComponent(MobileDetailOverlay).props('show')).toBe(false)
    w.unmount()
  })
})
