import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubMatchMedia } from '@/test/reminders'
import { adminUserItem } from '@/test/adminUsers'
import type { AdminUserListItem } from '@/composables/useAdminUsers'
import { formatMoney } from '@/utils/money'
import MobileDetailOverlay from '@/components/ui/MobileDetailOverlay.vue'
import UsersTab from './UsersTab.vue'

const USERS_PATH = '/api/admin/users/'

const PLANS = {
  count: 2,
  next: null,
  previous: null,
  results: [
    { uuid: 'P1', code: 'free', name: 'Free' },
    { uuid: 'P2', code: 'premium', name: 'Premium' },
  ],
}

function page(results: AdminUserListItem[], extra: Record<string, unknown> = {}) {
  return jsonResponse({ count: results.length, next: null, previous: null, results, ...extra })
}

type Handler = (url: URL) => Response | Promise<Response>

/** `fetch` por URL: la lista y los planes salen en paralelo. */
function stub(list: Handler) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input))
    if (url.pathname === USERS_PATH) return list(url)
    if (url.pathname === '/api/admin/plans/') return jsonResponse(PLANS)
    throw new Error(`fetch no mockeado: ${url}`)
  })
  vi.stubGlobal('fetch', fn)
  const listCalls = () =>
    fn.mock.calls.map(([u]) => new URL(String(u))).filter((u) => u.pathname === USERS_PATH)
  return { fn, listCalls }
}

const DetailStub = {
  name: 'AdminUserDetail',
  props: ['uuid'],
  template: '<div data-test="user-detail" :data-uuid="uuid" />',
}

let router: ReturnType<typeof createRouter>

async function mountAt(path: string) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/admin', component: { template: '<div />' } }],
  })
  await router.push(path)
  await router.isReady()
  const w = mount(UsersTab, {
    global: { plugins: [i18n, router], stubs: { AdminUserDetail: DetailStub } },
  })
  await flushPromises()
  return w
}

function deferred() {
  let resolve!: (r: Response) => void
  const promise = new Promise<Response>((r) => (resolve = r))
  return { promise, resolve }
}

const params = (u: URL) => Object.fromEntries(u.searchParams)
const last = <T>(list: T[]) => list[list.length - 1]

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('UsersTab', () => {
  it('por defecto pide clientes por email y pinta la fila con pagado, giras y costes', async () => {
    const { listCalls } = stub(() =>
      page([
        adminUserItem(),
        adminUserItem({
          uuid: 'U2',
          email: 'oscar@x.es',
          full_name: '',
          is_superuser: true,
          plans: [],
          tours: { total: 1, active: 1 },
          billing: { ...adminUserItem().billing, has_other_currency: true },
        }),
      ])
    )
    const w = await mountAt('/admin?tab=users')

    expect(params(listCalls()[0])).toEqual({
      page_size: '20',
      scope: 'clients',
      ordering: 'email',
    })
    const rows = w.findAll('[data-testid="admin-user-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('Ana López')
    expect(rows[0].text()).toContain('ana@x.es')
    expect(rows[0].get('[data-testid="admin-user-paid"]').text()).toBe(
      `Pagado ${formatMoney('350.00', 'EUR', 'es')}`
    )
    expect(rows[0].get('[data-testid="admin-user-costs"]').text()).toBe(
      `Costes ${formatMoney('1.2445', 'USD', 'es')}`
    )
    expect(rows[0].get('[data-testid="admin-user-tours"]').text()).toBe('3 giras · 2 activas')
    expect(rows[0].get('[data-testid="admin-user-tours"]').classes()).toContain('font-time')
    expect(rows[0].findAll('[data-testid="admin-user-plan"]').map((p) => p.text())).toEqual([
      'Premium',
      'Free',
    ])
    expect(rows[0].find('[data-testid="admin-user-superadmin"]').exists()).toBe(false)
    expect(rows[1].get('[data-testid="admin-user-superadmin"]').text()).toBe('Super Admin')
    expect(rows[1].get('[data-testid="admin-user-other-currency"]').text()).toBe('Otra moneda')
    expect(rows[1].get('[data-testid="admin-user-tours"]').text()).toBe('1 gira · 1 activa')
    expect(w.find('[data-testid="admin-users-select-hint"]').exists()).toBe(true)
  })

  it('filtros a la query y a la petición (scope, plan, orden, solo con pagos, búsqueda)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { listCalls } = stub(() => page([adminUserItem()]))
    const w = await mountAt('/admin?tab=users')
    await flushPromises()

    await w.get('[data-testid="admin-users-scope"]').setValue('all')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'users', scope: 'all' })
    expect(params(last(listCalls()))).toMatchObject({ scope: 'all' })

    // El plan sale de /admin/plans/.
    const planOptions = w.get('[data-testid="admin-users-plan"]').findAll('option')
    expect(planOptions.map((o) => o.text())).toEqual(['Todos los planes', 'Free', 'Premium'])
    await w.get('[data-testid="admin-users-plan"]').setValue('premium')
    await flushPromises()
    await w.get('[data-testid="admin-users-ordering"]').setValue('-paid')
    await flushPromises()
    await w.get('[data-testid="admin-users-only-paying"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="admin-users-only-paying"]').attributes('aria-checked')).toBe('true')

    await w.get('input').setValue('ana lo')
    vi.advanceTimersByTime(300)
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({
      tab: 'users',
      scope: 'all',
      plan: 'premium',
      ordering: '-paid',
      has_payments: 'true',
      search: 'ana lo',
    })
    expect(params(last(listCalls()))).toEqual({
      page_size: '20',
      scope: 'all',
      plan: 'premium',
      ordering: '-paid',
      has_payments: 'true',
      search: 'ana lo',
    })

    // Volver a los valores por defecto los quita de la query.
    await w.get('[data-testid="admin-users-scope"]').setValue('clients')
    await flushPromises()
    expect(router.currentRoute.value.query.scope).toBeUndefined()
  })

  it('filtros en la URL de entrada; scope/ordering desconocidos no llegan, el plan sí (planes nuevos)', async () => {
    const { listCalls } = stub(() => page([]))
    await mountAt('/admin?tab=users&scope=all&plan=free&ordering=-tours&has_payments=true&search=x')
    expect(params(listCalls()[0])).toEqual({
      page_size: '20',
      scope: 'all',
      plan: 'free',
      ordering: '-tours',
      has_payments: 'true',
      search: 'x',
    })

    const second = stub(() => page([]))
    await mountAt('/admin?tab=users&scope=nope&ordering=paid&plan=gold')
    expect(params(second.listCalls()[0])).toEqual({
      page_size: '20',
      scope: 'clients',
      plan: 'gold',
      ordering: 'email',
    })
  })

  it('?user= abre el detalle; elegir otra fila cambia ?user=', async () => {
    stub(() => page([adminUserItem(), adminUserItem({ uuid: 'U2', email: 'b@x.es' })]))
    const w = await mountAt('/admin?tab=users&user=U9')
    expect(w.get('[data-test="user-detail"]').attributes('data-uuid')).toBe('U9')

    await w.findAll('[data-testid="admin-user-row"]')[1].trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'users', user: 'U2' })
    expect(w.get('[data-test="user-detail"]').attributes('data-uuid')).toBe('U2')
    expect(w.findAll('[data-testid="admin-user-row"]')[1].attributes('aria-current')).toBe('true')
  })

  it('en móvil, el detalle va en overlay y cerrarlo quita user', async () => {
    stubMatchMedia(true)
    stub(() => page([adminUserItem()]))
    const w = await mountAt('/admin?tab=users&user=U1')
    const overlay = w.getComponent(MobileDetailOverlay)
    expect(overlay.props('show')).toBe(true)
    overlay.vm.$emit('close')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'users' })
    w.unmount()
  })

  it('paginación: la siguiente página se pide por su URL y muestra la carga', async () => {
    const nextUrl = 'http://localhost:8000/api/admin/users/?page=2&page_size=20'
    const pending = deferred()
    let calls = 0
    const { listCalls } = stub(() => {
      calls++
      if (calls === 1) {
        return page(
          Array.from({ length: 20 }, (_, i) => adminUserItem({ uuid: `U${i}` })),
          { count: 25, next: nextUrl }
        )
      }
      return pending.promise
    })
    const w = await mountAt('/admin?tab=users')
    await w.get('[data-testid="admin-pagination-next"]').trigger('click')
    expect(last(listCalls()).toString()).toBe(nextUrl)
    expect(w.find('[data-testid="admin-state-loading"]').exists()).toBe(true)
    pending.resolve(page([adminUserItem({ uuid: 'U99' })], { count: 25 }))
    await flushPromises()
    expect(w.findAll('[data-testid="admin-user-row"]')).toHaveLength(1)
  })

  it('guardia de respuesta obsoleta: la lista del filtro anterior no pisa la nueva', async () => {
    const slow = deferred()
    stub((url) => {
      if (url.searchParams.get('scope') === 'all') {
        return page([adminUserItem({ uuid: 'NEW', email: 'new@x.es', full_name: '' })])
      }
      return slow.promise
    })
    const w = await mountAt('/admin?tab=users')
    await w.get('[data-testid="admin-users-scope"]').setValue('all')
    await flushPromises()
    slow.resolve(page([adminUserItem({ uuid: 'OLD', email: 'old@x.es', full_name: '' })]))
    await flushPromises()
    const rows = w.findAll('[data-testid="admin-user-row"]')
    expect(rows).toHaveLength(1)
    expect(rows[0].attributes('data-uuid')).toBe('NEW')
  })

  it('error (400 o backend sin la ruta): texto propio, nunca el código; «Reintentar» repite', async () => {
    let fail = true
    const { listCalls } = stub(() =>
      fail
        ? jsonResponse({ error: 'Valor no válido', code: 'invalid_value' }, 400)
        : page([adminUserItem()])
    )
    const w = await mountAt('/admin?tab=users')
    const error = w.get('[data-testid="admin-state-error"]')
    expect(error.text()).toContain('No se han podido cargar los usuarios')
    expect(error.text()).not.toContain('invalid_value')
    fail = false
    await w.get('[data-testid="admin-state-retry"]').trigger('click')
    await flushPromises()
    expect(listCalls()).toHaveLength(2)
    expect(w.findAll('[data-testid="admin-user-row"]')).toHaveLength(1)
  })

  it('vacío con su texto', async () => {
    stub(() => page([]))
    const w = await mountAt('/admin?tab=users')
    expect(w.get('[data-testid="admin-state-empty"]').text()).toBe(
      'No hay usuarios con estos filtros'
    )
  })
})
