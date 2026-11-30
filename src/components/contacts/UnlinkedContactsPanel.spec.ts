import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import UnlinkedContactsPanel from './UnlinkedContactsPanel.vue'

function contact(uuid: string) {
  return {
    uuid,
    contact_type: 'person',
    first_name: 'Persona',
    last_name: uuid,
    full_name: `Persona ${uuid}`,
    company_name: '',
    job_title: '',
    role: null,
    primary_email: `${uuid}@x.es`,
    primary_phone: '',
    is_favorite: false,
    is_emergency: false,
  }
}

function contacts(prefix: string, n: number) {
  return Array.from({ length: n }, (_, i) => contact(`${prefix}${i + 1}`))
}

function page(results: unknown[], count = results.length, next: string | null = null) {
  return { count, next, previous: null, results }
}

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>

/** fetch por URL: GET del listado y POST del alta en bloque. */
function stubApi(list: Handler, bulk?: Handler) {
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/contacts/bulk-add-to-tour/')) {
      return bulk ? bulk(url, init ?? {}) : jsonResponse({}, 500)
    }
    if (url.pathname.endsWith('/contacts/')) return list(url, init ?? {})
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function listCalls(fn: ReturnType<typeof stubApi>) {
  return fn.mock.calls
    .map(([u]) => new URL(String(u)))
    .filter((u) => u.pathname.endsWith('/contacts/'))
}

function bulkBodies(fn: ReturnType<typeof stubApi>) {
  return fn.mock.calls
    .filter(([u]) => String(u).includes('bulk-add-to-tour'))
    .map(([, init]) => JSON.parse(String(init?.body)))
}

async function mountPanel() {
  const w = mount(UnlinkedContactsPanel, {
    props: { tourUuid: 'T1', tourName: 'Gira 2027' },
    global: { plugins: [i18n] },
  })
  await flushPromises()
  return w
}

async function check(w: VueWrapper, index: number) {
  await w.findAll('[data-testid="unlinked-row"] input')[index].setValue(true)
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('UnlinkedContactsPanel', () => {
  it('carga la primera página, pinta las filas y el contador en plural', async () => {
    const fn = stubApi(() => jsonResponse(page(contacts('c', 3), 3)))
    const w = await mountPanel()
    const [first] = listCalls(fn)
    expect(first.searchParams.get('no_tour')).toBe('1')
    expect(first.searchParams.get('page')).toBe('1')
    expect(first.searchParams.get('page_size')).toBe('50')
    expect(w.findAll('[data-testid="unlinked-row"]')).toHaveLength(3)
    expect(w.text()).toContain('3 contactos sin gira')
    expect(w.text()).toContain('Elige los que quieras añadir a Gira 2027.')
    expect(w.find('[data-testid="unlinked-load-more"]').exists()).toBe(false)
  })

  it('contador en singular con un contacto', async () => {
    stubApi(() => jsonResponse(page([contact('c1')], 1)))
    const w = await mountPanel()
    expect(w.get('[data-testid="unlinked-count"]').text()).toBe('1 contacto sin gira')
  })

  it('"Cargar más" pide page=2 y añade filas; desaparece sin next', async () => {
    const fn = stubApi((url) =>
      url.searchParams.get('page') === '1'
        ? jsonResponse(page(contacts('a', 50), 60, 'http://x/api/contacts/?page=2'))
        : jsonResponse(page(contacts('b', 10), 60))
    )
    const w = await mountPanel()
    expect(w.findAll('[data-testid="unlinked-row"]')).toHaveLength(50)
    await w.get('[data-testid="unlinked-load-more"]').trigger('click')
    await flushPromises()
    expect(listCalls(fn)[1].searchParams.get('page')).toBe('2')
    expect(w.findAll('[data-testid="unlinked-row"]')).toHaveLength(60)
    expect(w.find('[data-testid="unlinked-load-more"]').exists()).toBe(false)
  })

  it('búsqueda con debounce: una sola petición con search y page=1; la respuesta antigua no pisa', async () => {
    vi.useFakeTimers()
    let resolveOld: ((r: Response) => void) | null = null
    const fn = stubApi((url) => {
      const search = url.searchParams.get('search')
      if (search === 'an') {
        return new Promise<Response>((resolve) => {
          resolveOld = resolve
        })
      }
      if (search === 'ana') return jsonResponse(page([contact('ana')], 1))
      return jsonResponse(page(contacts('c', 3), 3))
    })
    const w = await mountPanel()
    const input = w.get('[data-testid="unlinked-search"]')

    await input.setValue('a')
    await input.setValue('an')
    vi.advanceTimersByTime(300)
    await flushPromises()
    // Solo una petición tras el debounce (la de "an"), que queda colgada.
    expect(listCalls(fn).map((u) => u.searchParams.get('search'))).toEqual([null, 'an'])

    await input.setValue('ana')
    vi.advanceTimersByTime(299)
    expect(listCalls(fn)).toHaveLength(2)
    vi.advanceTimersByTime(1)
    await flushPromises()
    const last = listCalls(fn)[2]
    expect(last.searchParams.get('search')).toBe('ana')
    expect(last.searchParams.get('page')).toBe('1')
    expect(w.findAll('[data-testid="unlinked-row"]')).toHaveLength(1)

    // Llega tarde la respuesta de "an": se descarta.
    resolveOld!(jsonResponse(page(contacts('z', 5), 5)))
    await flushPromises()
    expect(w.findAll('[data-testid="unlinked-row"]')).toHaveLength(1)
    expect(w.text()).toContain('Persona ana')
  })

  it('la búsqueda conserva la selección', async () => {
    vi.useFakeTimers()
    stubApi((url) =>
      url.searchParams.get('search') === 'x'
        ? jsonResponse(page([contact('x1')], 1))
        : jsonResponse(page(contacts('c', 3), 3))
    )
    const w = await mountPanel()
    await check(w, 0)
    await w.get('[data-testid="unlinked-search"]').setValue('x')
    vi.advanceTimersByTime(300)
    await flushPromises()
    expect(w.get('[data-testid="unlinked-add"]').text()).toBe('Añadir 1 contacto a la gira')
  })

  it('envía los uuids seleccionados con add_to_team false por defecto y true si se marca', async () => {
    const fn = stubApi(
      () => jsonResponse(page(contacts('c', 3), 3)),
      () => jsonResponse({ linked: 2, already_linked: 0, added_to_team: 0, team_available: true })
    )
    const w = await mountPanel()
    await check(w, 0)
    await check(w, 2)
    const team = w.get<HTMLInputElement>('[data-testid="unlinked-add-team"]')
    expect(team.element.checked).toBe(false)
    expect(w.text()).toContain('gastan cupo de tu plan')
    expect(w.get('[data-testid="unlinked-add"]').text()).toBe('Añadir 2 contactos a la gira')
    await w.get('[data-testid="unlinked-add"]').trigger('click')
    await flushPromises()
    expect(bulkBodies(fn)[0]).toEqual({
      tour_uuid: 'T1',
      contact_uuids: ['c1', 'c3'],
      add_to_team: false,
    })

    await check(w, 0)
    await w.get('[data-testid="unlinked-add-team"]').setValue(true)
    await w.get('[data-testid="unlinked-add"]').trigger('click')
    await flushPromises()
    expect(bulkBodies(fn)[1]).toEqual({
      tour_uuid: 'T1',
      contact_uuids: ['c2'],
      add_to_team: true,
    })
  })

  it('tras 200: quita las filas, actualiza el contador, enseña el resultado y emite linked', async () => {
    const result = { linked: 1, already_linked: 1, added_to_team: 2, team_available: true }
    stubApi(
      () => jsonResponse(page(contacts('c', 3), 3)),
      () => jsonResponse(result)
    )
    const w = await mountPanel()
    await check(w, 0)
    await check(w, 1)
    await w.get('[data-testid="unlinked-add-team"]').setValue(true)
    await w.get('[data-testid="unlinked-add"]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-testid="unlinked-row"]')).toHaveLength(1)
    expect(w.get('[data-testid="unlinked-count"]').text()).toBe('1 contacto sin gira')
    expect(w.get('[data-testid="unlinked-feedback"]').text()).toBe(
      '2 contactos añadidos a la gira. 2 también en el Equipo de la gira.'
    )
    expect(w.find('[data-testid="unlinked-add"]').exists()).toBe(false)
    expect(w.emitted('linked')).toEqual([[result]])
  })

  it('sin Equipo de la gira avisa con teamUnavailable; sin la casilla no dice nada del equipo', async () => {
    let call = 0
    stubApi(
      () => jsonResponse(page(contacts('c', 3), 3)),
      () => {
        call++
        return jsonResponse({
          linked: 1,
          already_linked: 0,
          added_to_team: 0,
          team_available: false,
        })
      }
    )
    const w = await mountPanel()
    await check(w, 0)
    await w.get('[data-testid="unlinked-add-team"]').setValue(true)
    await w.get('[data-testid="unlinked-add"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="unlinked-feedback"]').text()).toContain(
      'Esta gira no tiene Equipo de la gira'
    )

    await check(w, 0)
    await w.get('[data-testid="unlinked-add-team"]').setValue(false)
    await w.get('[data-testid="unlinked-add"]').trigger('click')
    await flushPromises()
    expect(call).toBe(2)
    expect(w.get('[data-testid="unlinked-feedback"]').text()).toBe(
      '1 contacto añadido a la gira.'
    )
  })

  it('400 con missing: staleError, recarga la primera página y quita esos uuids de la selección', async () => {
    const fn = stubApi(
      () => jsonResponse(page(contacts('c', 3), 3)),
      () =>
        jsonResponse(
          {
            success: false,
            error: {
              message: 'Error en la solicitud',
              status_code: 400,
              details: {
                contact_uuids: ['Hay contactos que no existen o ya no están disponibles.'],
                missing: ['c2'],
              },
            },
          },
          400
        )
    )
    const w = await mountPanel()
    await check(w, 0)
    await check(w, 1)
    await w.get('[data-testid="unlinked-add"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="unlinked-feedback"]').text()).toBe(
      'Algunos contactos ya no están disponibles. Hemos actualizado la lista.'
    )
    const calls = listCalls(fn)
    expect(calls).toHaveLength(2)
    expect(calls[1].searchParams.get('page')).toBe('1')
    expect(w.get('[data-testid="unlinked-add"]').text()).toBe('Añadir 1 contacto a la gira')
  })

  it.each([500, 403])('error %i: addError y conserva la selección', async (status) => {
    stubApi(
      () => jsonResponse(page(contacts('c', 3), 3)),
      () => jsonResponse({ detail: 'x' }, status)
    )
    const w = await mountPanel()
    await check(w, 0)
    await check(w, 1)
    await w.get('[data-testid="unlinked-add"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="unlinked-feedback"]').text()).toBe(
      'No se han podido añadir los contactos. Inténtalo de nuevo.'
    )
    expect(w.get('[data-testid="unlinked-add"]').text()).toBe('Añadir 2 contactos a la gira')
    expect(w.findAll('[data-testid="unlinked-row"]')).toHaveLength(3)
  })

  it('tope de 100: "Seleccionar los visibles" con 120 cargados marca 100 y avisa', async () => {
    stubApi((url) =>
      url.searchParams.get('page') === '1'
        ? jsonResponse(page(contacts('a', 50), 120, 'http://x/next'))
        : url.searchParams.get('page') === '2'
          ? jsonResponse(page(contacts('b', 50), 120, 'http://x/next'))
          : jsonResponse(page(contacts('d', 20), 120))
    )
    const w = await mountPanel()
    await w.get('[data-testid="unlinked-load-more"]').trigger('click')
    await flushPromises()
    await w.get('[data-testid="unlinked-load-more"]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-testid="unlinked-row"]')).toHaveLength(120)

    await w.get('[data-testid="unlinked-select-visible"]').trigger('click')
    expect(w.get('[data-testid="unlinked-add"]').text()).toBe('Añadir 100 contactos a la gira')
    expect(w.text()).toContain('Puedes añadir hasta 100 contactos a la vez.')
    const checked = w
      .findAll<HTMLInputElement>('[data-testid="unlinked-row"] input')
      .filter((i) => i.element.checked)
    expect(checked).toHaveLength(100)

    // Marcar una más a mano no pasa de 100.
    const extra = w.findAll<HTMLInputElement>('[data-testid="unlinked-row"] input')[110]
    await extra.setValue(true)
    expect(extra.element.checked).toBe(false)
    expect(w.get('[data-testid="unlinked-add"]').text()).toBe('Añadir 100 contactos a la gira')
  })

  it('tras quitar filas, "Cargar más" no se salta contactos del servidor', async () => {
    const fn = stubApi(
      (url) =>
        url.searchParams.get('page') === '1'
          ? jsonResponse(page(contacts('a', 50), 60, 'http://x/next'))
          : jsonResponse(page(contacts('b', 10), 58)),
      () => jsonResponse({ linked: 2, already_linked: 0, added_to_team: 0, team_available: true })
    )
    const w = await mountPanel()
    await check(w, 0)
    await check(w, 1)
    await w.get('[data-testid="unlinked-add"]').trigger('click')
    await flushPromises()
    await w.get('[data-testid="unlinked-load-more"]').trigger('click')
    await flushPromises()
    // 50 vistas - 2 quitadas = 48: la primera no vista sigue en la página 1.
    expect(listCalls(fn)[1].searchParams.get('page')).toBe('1')
  })

  it('vacío sin búsqueda, vacío con búsqueda y error de carga con reintentar', async () => {
    vi.useFakeTimers()
    stubApi(() => jsonResponse(page([], 0)))
    const w = await mountPanel()
    expect(w.get('[data-testid="unlinked-empty"]').text()).toBe(
      'Todos tus contactos están en alguna gira.'
    )
    await w.get('[data-testid="unlinked-search"]').setValue('zz')
    vi.advanceTimersByTime(300)
    await flushPromises()
    expect(w.get('[data-testid="unlinked-empty"]').text()).toBe(
      'Ningún contacto coincide con la búsqueda.'
    )
    vi.useRealTimers()

    let fail = true
    const fn = stubApi(() =>
      fail ? jsonResponse({ detail: 'x' }, 500) : jsonResponse(page([contact('c1')], 1))
    )
    const w2 = await mountPanel()
    const error = w2.get('[data-testid="unlinked-error"]')
    expect(error.text()).toContain('No se han podido cargar los contactos sin gira.')
    fail = false
    await error.get('button').trigger('click')
    await flushPromises()
    expect(listCalls(fn)).toHaveLength(2)
    expect(w2.findAll('[data-testid="unlinked-row"]')).toHaveLength(1)
  })
})
