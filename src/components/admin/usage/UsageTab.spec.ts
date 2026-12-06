import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { page, sendRow, usageTourRow, usageUserRow } from '@/test/adminUsage'
import { formatMoney } from '@/utils/money'
import UsageTab from './UsageTab.vue'

const USERS_PATH = '/api/admin/usage/users/'
const SENDS_PATH = '/api/admin/usage/sends/'
const TOURS_RE = /^\/api\/admin\/usage\/users\/([^/]+)\/tours\/$/

type Handler = (url: URL) => Response | Promise<Response>

const usersBody = (results = [usageUserRow()], truncated = false) => ({
  from: '2026-11-16',
  to: '2026-12-15',
  truncated,
  results,
})
const toursBody = (results = [usageTourRow()]) => ({
  user: { uuid: 'U1', email: 'ana@x.es', full_name: 'Ana López' },
  from: '2026-11-16',
  to: '2026-12-15',
  results,
})

/** `fetch` por URL: usuarios (o giras) y envíos se piden en paralelo. */
function stubFetch(handlers: { users?: Handler; tours?: Handler; sends?: Handler } = {}) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input))
    if (url.pathname === USERS_PATH) {
      return handlers.users ? handlers.users(url) : jsonResponse(usersBody())
    }
    if (TOURS_RE.test(url.pathname)) {
      return handlers.tours ? handlers.tours(url) : jsonResponse(toursBody())
    }
    if (url.pathname === SENDS_PATH) {
      return handlers.sends ? handlers.sends(url) : jsonResponse(page([sendRow()]))
    }
    throw new Error(`URL inesperada: ${url}`)
  })
  vi.stubGlobal('fetch', fn)
  const calls = (match: string | RegExp) =>
    fn.mock.calls
      .map(([u]) => new URL(String(u)))
      .filter((u) => (typeof match === 'string' ? u.pathname === match : match.test(u.pathname)))
  return { fn, calls }
}

const params = (u: URL) => Object.fromEntries(u.searchParams)
const last = (list: URL[]) => list[list.length - 1]

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/admin', component: { template: '<div />' } }],
  })
  await router.push(path)
  await router.isReady()
  const w = mount(UsageTab, { global: { plugins: [i18n, router] } })
  await flushPromises()
  return { w, router }
}

function deferred() {
  let resolve!: (r: Response) => void
  const promise = new Promise<Response>((r) => (resolve = r))
  return { promise, resolve }
}

const usd = (n: string) => formatMoney(n, 'USD', 'es')

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-15T10:00:00Z'))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('UsageTab', () => {
  it('por defecto: últimos 30 días UTC; usuarios y envíos sin códigos crudos', async () => {
    const { calls } = stubFetch()
    const { w } = await mountAt('/admin?tab=usage')

    expect(calls(USERS_PATH).map(params)).toEqual([{ from: '2026-11-16', to: '2026-12-15' }])
    expect(calls(SENDS_PATH).map(params)).toEqual([
      { page_size: '20', from: '2026-11-16', to: '2026-12-15' },
    ])
    expect((w.get('[data-testid="usage-from"]').element as HTMLInputElement).value).toBe(
      '2026-11-16'
    )

    const row = w.get('[data-testid="usage-user-row"]')
    expect(row.text()).toContain('ana@x.es')
    expect(row.get('[data-testid="usage-user-whatsapp"]').text()).toBe('120')
    expect(row.get('[data-testid="usage-user-email"]').text()).toBe('12')
    expect(row.get('[data-testid="usage-user-in-app"]').text()).toBe('5')
    expect(row.get('[data-testid="usage-user-failed"]').text()).toBe('3')
    expect(row.get('[data-testid="usage-user-tours"]').text()).toBe('1 / 3')
    expect(row.get('[data-testid="usage-user-twilio"]').text()).toBe(usd('1.2340'))
    expect(row.get('[data-testid="usage-user-ai"]').text()).toBe('Sin registro')

    const send = w.get('[data-testid="usage-send-row"]')
    expect(send.get('[data-testid="usage-send-channel"]').text()).toBe('WhatsApp')
    expect(send.get('[data-testid="usage-send-origin"]').text()).toBe('Recordatorio')
    expect(send.get('[data-testid="usage-send-status"]').text()).toBe('Enviada')
    expect(send.get('[data-testid="usage-send-recipients"]').text()).toBe('3/4 enviados')
    expect(send.get('[data-testid="usage-send-failed"]').text()).toBe('1 fallido')
    expect(send.get('[data-testid="usage-send-quota"]').text()).toBe('3 de cupo')
    expect(send.text()).not.toMatch(/whatsapp|reminder|event_reminder/)
    expect(w.find('[data-testid="usage-truncated"]').exists()).toBe(false)
  })

  it('canal, origen o estado desconocidos salen como «Otro»', async () => {
    stubFetch({
      sends: () =>
        jsonResponse(
          page([sendRow({ channel: 'sms', origin: 'raro' as never, status: 'weird' })])
        ),
    })
    const { w } = await mountAt('/admin?tab=usage')
    const send = w.get('[data-testid="usage-send-row"]')
    expect(send.get('[data-testid="usage-send-channel"]').text()).toBe('Otro')
    expect(send.get('[data-testid="usage-send-origin"]').text()).toBe('Otro')
    expect(send.get('[data-testid="usage-send-status"]').text()).toBe('Otro')
  })

  it('los filtros de la URL llegan a las llamadas de giras y envíos', async () => {
    const { calls } = stubFetch()
    const { w } = await mountAt(
      '/admin?tab=usage&from=2026-11-01&to=2026-11-30&channel=email&origin=rule&user=U1&tour=T1'
    )
    expect(calls(USERS_PATH)).toHaveLength(0)
    expect(calls(TOURS_RE).map((u) => [u.pathname, params(u)])).toEqual([
      [
        '/api/admin/usage/users/U1/tours/',
        { from: '2026-11-01', to: '2026-11-30', channel: 'email', origin: 'rule' },
      ],
    ])
    expect(calls(SENDS_PATH).map(params)).toEqual([
      {
        page_size: '20',
        from: '2026-11-01',
        to: '2026-11-30',
        channel: 'email',
        origin: 'rule',
        user: 'U1',
        tour: 'T1',
      },
    ])
    expect(w.get('[data-testid="usage-breadcrumb"]').text()).toContain('ana@x.es')
    expect(w.get('[data-testid="usage-tour-open"]').attributes('aria-pressed')).toBe('true')
    expect(w.get('[data-testid="usage-clear-tour"]').text()).toContain('Shakira Tour')
  })

  it('canal, origen, fechas y búsqueda van a la query y recargan usuarios y envíos', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date('2026-12-15T10:00:00Z'))
    const { calls } = stubFetch()
    const { w, router } = await mountAt('/admin?tab=usage')

    await w.get('[data-testid="usage-channel"]').setValue('in_app')
    await flushPromises()
    await w.get('[data-testid="usage-origin"]').setValue('day_sheet')
    await flushPromises()
    const from = w.get('[data-testid="usage-from"]')
    ;(from.element as HTMLInputElement).value = '2026-12-01'
    await from.trigger('change')
    await flushPromises()
    await w.get('input[type="search"]').setValue('ana')
    vi.advanceTimersByTime(300)
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({
      tab: 'usage',
      channel: 'in_app',
      origin: 'day_sheet',
      from: '2026-12-01',
      search: 'ana',
    })
    expect(params(last(calls(USERS_PATH)))).toEqual({
      from: '2026-12-01',
      to: '2026-12-15',
      channel: 'in_app',
      origin: 'day_sheet',
      search: 'ana',
    })
    // La búsqueda de usuarios no filtra los envíos: no hay petición nueva por ella.
    expect(calls(SENDS_PATH)).toHaveLength(4)
    expect(params(last(calls(SENDS_PATH)))).toEqual({
      page_size: '20',
      from: '2026-12-01',
      to: '2026-12-15',
      channel: 'in_app',
      origin: 'day_sheet',
    })
  })

  it('usuario → sus giras → la gira filtra los envíos; «Usuarios» vuelve al nivel 1', async () => {
    const { calls } = stubFetch()
    const { w, router } = await mountAt('/admin?tab=usage')

    await w.get('[data-testid="usage-user-open"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'usage', user: 'U1' })
    expect(calls(TOURS_RE)).toHaveLength(1)
    expect(w.get('[data-testid="usage-breadcrumb"]').text()).toContain('ana@x.es')
    expect(params(last(calls(SENDS_PATH)))).toMatchObject({ user: 'U1' })
    const tourRow = w.get('[data-testid="usage-tour-row"]')
    expect(tourRow.text()).toContain('Shakira Tour')
    expect(tourRow.get('[data-testid="usage-tour-ai"]').text()).toBe(usd('0.0030'))
    expect(w.find('[data-testid="usage-users-table"]').exists()).toBe(false)

    await w.get('[data-testid="usage-tour-open"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'usage', user: 'U1', tour: 'T1' })
    expect(params(last(calls(SENDS_PATH)))).toMatchObject({ user: 'U1', tour: 'T1' })
    // Cambiar de gira no vuelve a pedir las giras del usuario.
    expect(calls(TOURS_RE)).toHaveLength(1)

    await w.get('[data-testid="usage-clear-tour"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'usage', user: 'U1' })

    await w.get('[data-testid="usage-back"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'usage' })
    expect(w.find('[data-testid="usage-users-table"]').exists()).toBe(true)
    expect(calls(USERS_PATH)).toHaveLength(2)
  })

  it('?to= sin from: los 30 días que acaban en to (como el backend)', async () => {
    const { calls } = stubFetch()
    const { w } = await mountAt('/admin?tab=usage&to=2026-06-30')
    expect(calls(USERS_PATH).map(params)).toEqual([{ from: '2026-06-01', to: '2026-06-30' }])
    expect(params(last(calls(SENDS_PATH)))).toMatchObject({ from: '2026-06-01', to: '2026-06-30' })
    expect((w.get('[data-testid="usage-from"]').element as HTMLInputElement).value).toBe(
      '2026-06-01'
    )
  })

  it('fila de envío solo con created_at: esa fecha, en UTC', async () => {
    stubFetch({
      sends: () =>
        jsonResponse(
          page([
            sendRow({ sent_at: null, scheduled_for: null, created_at: '2026-12-03T09:15:00Z' }),
          ])
        ),
    })
    const { w } = await mountAt('/admin?tab=usage')
    const when = w.get('[data-testid="usage-send-when"]').text()
    expect(when).not.toBe('—')
    expect(when).toContain('09:15')
    expect(when).toContain('3 dic')
  })

  it('rangeTooLong: más de un año no pide nada y lo avisa', async () => {
    const { fn } = stubFetch()
    const { w } = await mountAt('/admin?tab=usage&from=2025-01-01&to=2026-12-01')
    expect(fn).not.toHaveBeenCalled()
    expect(w.get('[data-testid="usage-range-error"]').text()).toBe('El rango máximo es de un año')
    expect(w.find('[data-testid="usage-level"]').exists()).toBe(false)
  })

  it('fecha de inicio posterior a la de fin: aviso y sin peticiones', async () => {
    const { fn } = stubFetch()
    const { w } = await mountAt('/admin?tab=usage&from=2026-12-10&to=2026-12-01')
    expect(fn).not.toHaveBeenCalled()
    expect(w.get('[data-testid="usage-range-error"]').text()).toContain('posterior')
  })

  it('400 invalid_range del backend: mensaje traducido, sin el código', async () => {
    stubFetch({
      users: () => jsonResponse({ error: 'Range too long', code: 'invalid_range' }, 400),
    })
    const { w } = await mountAt('/admin?tab=usage')
    const err = w.get('[data-testid="usage-level"] [data-testid="admin-state-error"]')
    expect(err.text()).toContain('El rango de fechas no es válido')
    expect(w.text()).not.toContain('invalid_range')
  })

  it('truncated: aviso con el número de usuarios mostrados', async () => {
    stubFetch({ users: () => jsonResponse(usersBody([usageUserRow()], true)) })
    const { w } = await mountAt('/admin?tab=usage')
    expect(w.get('[data-testid="usage-truncated"]').text()).toContain('primeros 1 usuarios')
  })

  it('ordena la tabla de usuarios por columna en cliente', async () => {
    stubFetch({
      users: () =>
        jsonResponse(
          usersBody([
            usageUserRow({
              user: { uuid: 'A', email: 'a@x.es', full_name: '' },
              sent: { whatsapp: 1, email: 9, in_app: 0 },
            }),
            usageUserRow({
              user: { uuid: 'B', email: 'b@x.es', full_name: '' },
              sent: { whatsapp: 7, email: 2, in_app: 0 },
            }),
          ])
        ),
    })
    const { w } = await mountAt('/admin?tab=usage')
    const order = () =>
      w.findAll('[data-testid="usage-user-row"]').map((r) => r.attributes('data-uuid'))
    expect(order()).toEqual(['B', 'A'])
    await w.get('[data-testid="usage-sort-email"]').trigger('click')
    expect(order()).toEqual(['A', 'B'])
    const th = w.get('[data-testid="usage-sort-email"]').element.closest('th')!
    expect(th.getAttribute('aria-sort')).toBe('descending')
    await w.get('[data-testid="usage-sort-email"]').trigger('click')
    expect(order()).toEqual(['B', 'A'])
  })

  it('guardia de respuesta obsoleta: la respuesta lenta del filtro anterior no pinta', async () => {
    const slow = deferred()
    let n = 0
    stubFetch({
      users: () => {
        n += 1
        if (n === 1) return slow.promise
        return jsonResponse(
          usersBody([usageUserRow({ user: { uuid: 'NEW', email: 'nuevo@x.es', full_name: '' } })])
        )
      },
    })
    const { w } = await mountAt('/admin?tab=usage')
    await w.get('[data-testid="usage-channel"]').setValue('email')
    await flushPromises()
    expect(w.text()).toContain('nuevo@x.es')

    slow.resolve(
      jsonResponse(
        usersBody([usageUserRow({ user: { uuid: 'OLD', email: 'viejo@x.es', full_name: '' } })])
      )
    )
    await flushPromises()
    expect(w.text()).toContain('nuevo@x.es')
    expect(w.text()).not.toContain('viejo@x.es')
  })

  it('guardia de respuesta obsoleta en las giras del usuario (nivel 2)', async () => {
    const slow = deferred()
    stubFetch({
      tours: (url) =>
        url.searchParams.get('channel') === 'email'
          ? jsonResponse(toursBody([usageTourRow({ tour_uuid: 'NEW', tour_name: 'Gira nueva' })]))
          : slow.promise,
    })
    const { w } = await mountAt('/admin?tab=usage&user=U1')
    await w.get('[data-testid="usage-channel"]').setValue('email')
    await flushPromises()
    slow.resolve(
      jsonResponse(toursBody([usageTourRow({ tour_uuid: 'OLD', tour_name: 'Gira vieja' })]))
    )
    await flushPromises()
    const rows = w.findAll('[data-testid="usage-tour-row"]')
    expect(rows.map((r) => r.attributes('data-uuid'))).toEqual(['NEW'])
  })

  it('guardia de respuesta obsoleta en los envíos', async () => {
    const slow = deferred()
    stubFetch({
      sends: (url) =>
        url.searchParams.get('channel') === 'email'
          ? jsonResponse(page([sendRow({ uuid: 'NEW', title: 'Envío nuevo' })]))
          : slow.promise,
    })
    const { w } = await mountAt('/admin?tab=usage')
    await w.get('[data-testid="usage-channel"]').setValue('email')
    await flushPromises()
    slow.resolve(jsonResponse(page([sendRow({ uuid: 'OLD', title: 'Envío viejo' })])))
    await flushPromises()
    expect(w.text()).toContain('Envío nuevo')
    expect(w.text()).not.toContain('Envío viejo')
  })

  it('cambiar de filtro anula la paginación de envíos del anterior mientras carga', async () => {
    const page2 = 'http://api.test/api/admin/usage/sends/?page=2&page_size=20'
    const slow = deferred()
    const { calls } = stubFetch({
      sends: (url) => {
        if (url.searchParams.get('channel') === 'email') return slow.promise
        if (url.searchParams.get('page') === '2') return jsonResponse(page([sendRow()]))
        return jsonResponse(page([sendRow()], page2, 40))
      },
    })
    const { w } = await mountAt('/admin?tab=usage')
    const next = () => w.get('[data-testid="admin-pagination-next"]')
    expect(next().attributes('disabled')).toBeUndefined()

    await w.get('[data-testid="usage-channel"]').setValue('email')
    await flushPromises()
    expect(next().attributes('disabled')).toBeDefined()
    await next().trigger('click')
    await flushPromises()
    expect(calls(SENDS_PATH).some((u) => u.searchParams.get('page') === '2')).toBe(false)

    slow.resolve(jsonResponse(page([sendRow({ uuid: 'NEW', title: 'Envío nuevo' })])))
    await flushPromises()
    expect(w.text()).toContain('Envío nuevo')
    expect(w.find('[data-testid="admin-pagination-next"]').exists()).toBe(false)
  })

  it('un error en envíos no oculta los usuarios y «Reintentar» repite la petición', async () => {
    let fail = true
    const { calls } = stubFetch({
      sends: () => (fail ? jsonResponse({}, 500) : jsonResponse(page([sendRow()]))),
    })
    const { w } = await mountAt('/admin?tab=usage')
    expect(w.find('[data-testid="usage-users-table"]').exists()).toBe(true)
    const sends = w.get('[data-testid="usage-sends"]')
    expect(sends.find('[data-testid="admin-state-error"]').text()).toContain(
      'No se han podido cargar los envíos'
    )
    fail = false
    await sends.get('[data-testid="admin-state-retry"]').trigger('click')
    await flushPromises()
    expect(calls(SENDS_PATH)).toHaveLength(2)
    expect(w.findAll('[data-testid="usage-send-row"]')).toHaveLength(1)
  })

  it('estados vacíos propios', async () => {
    stubFetch({
      users: () => jsonResponse(usersBody([])),
      sends: () => jsonResponse(page([])),
    })
    const { w } = await mountAt('/admin?tab=usage')
    expect(w.text()).toContain('Ningún usuario coincide con la búsqueda')
    expect(w.text()).toContain('No hay envíos con estos filtros')
  })

  it('«Facturación» por usuario y en sus giras enlaza a Usuarios (?tab=users&user=)', async () => {
    stubFetch()
    const { w, router } = await mountAt('/admin?tab=usage')
    const link = w.get('[data-testid="usage-user-row"]').get('[data-testid="usage-user-billing"]')
    expect(link.text()).toBe('Facturación')
    const href = new URL(link.attributes('href') ?? '', 'http://x')
    expect(Object.fromEntries(href.searchParams)).toEqual({ tab: 'users', user: 'U1' })

    // El clic va a Usuarios, no abre las giras del nivel 2.
    await link.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'users', user: 'U1' })

    const { w: level2 } = await mountAt('/admin?tab=usage&user=U1')
    const toursLink = level2.get('[data-testid="usage-tours-billing"]')
    const toursHref = new URL(toursLink.attributes('href') ?? '', 'http://x')
    expect(Object.fromEntries(toursHref.searchParams)).toEqual({ tab: 'users', user: 'U1' })
  })
})
