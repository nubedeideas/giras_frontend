import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import es from '@/i18n/es'
import { jsonResponse } from '@/test/http'
import type { DaySheetContactRow } from '@/composables/useDaySheetContacts'
import DaySheetContactsSection from './DaySheetContactsSection.vue'

function row(
  uuid: string,
  over: Partial<DaySheetContactRow> = {},
  contact = {}
): DaySheetContactRow {
  return {
    contact: {
      uuid,
      display_name: `Persona ${uuid}`,
      role_label: 'Producción',
      has_phone: true,
      has_whatsapp: true,
      ...contact,
    },
    in_tour: true,
    activity_count: 1,
    show_in_day_sheet: false,
    ...over,
  }
}

type Handler = (path: string, init?: RequestInit) => Response | Promise<Response>

function stub(handler: Handler) {
  const fn = vi.fn<typeof fetch>(async (input, init) =>
    handler(new URL(String(input)).pathname, init)
  )
  vi.stubGlobal('fetch', fn)
  return fn
}

function mountSection(tourUuid = 'T1') {
  return mount(DaySheetContactsSection, { props: { tourUuid }, global: { plugins: [i18n] } })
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

describe('DaySheetContactsSection', () => {
  it('lista con contadores pluralizados e interruptores de 44 px', async () => {
    stub(() =>
      jsonResponse({
        count: 2,
        results: [
          row('c1', { activity_count: 1 }),
          row('c2', { activity_count: 3, show_in_day_sheet: true }),
        ],
      })
    )
    const w = mountSection()
    await flushPromises()
    const counts = w.findAll('[data-testid="ds-contact-count"]').map((c) => c.text())
    expect(counts).toEqual(['1 actividad', '3 actividades'])
    const toggles = w.findAll('[data-testid="ds-contact-toggle"]')
    expect(toggles[0].attributes('role')).toBe('switch')
    expect(toggles[0].attributes('aria-checked')).toBe('false')
    expect(toggles[1].attributes('aria-checked')).toBe('true')
    expect(toggles[0].attributes('aria-label')).toBe('Mostrar a Persona c1 en el day sheet')
    expect(toggles[0].classes()).toEqual(expect.arrayContaining(['min-h-[44px]', 'min-w-[44px]']))
  })

  it('sin teléfono o fuera de la gira: interruptor desactivado y con aviso', async () => {
    stub(() =>
      jsonResponse({
        count: 3,
        results: [
          row('c1', {}, { has_phone: false, has_whatsapp: false }),
          row('c2', { in_tour: false }),
          // Encendido sin teléfono: se puede apagar.
          row('c3', { show_in_day_sheet: true }, { has_phone: false }),
        ],
      })
    )
    const w = mountSection()
    await flushPromises()
    const rows = w.findAll('[data-testid="ds-contact-row"]')
    expect(rows[0].get('[data-testid="ds-contact-toggle"]').attributes('disabled')).toBeDefined()
    expect(rows[0].get('[data-testid="ds-contact-note"]').text()).toBe(
      es.tourHub.crew.daySheetContacts.noPhone
    )
    expect(rows[1].get('[data-testid="ds-contact-toggle"]').attributes('disabled')).toBeDefined()
    expect(rows[1].get('[data-testid="ds-contact-note"]').text()).toBe(
      es.tourHub.crew.daySheetContacts.notInTour
    )
    expect(rows[2].get('[data-testid="ds-contact-toggle"]').attributes('disabled')).toBeUndefined()
  })

  it('PATCH optimista; si falla, se revierte con el error en la fila', async () => {
    const bodies: unknown[] = []
    let fail = false
    stub((path, init) => {
      if (init?.method === 'PATCH') {
        bodies.push({ path, body: JSON.parse(String(init.body)) })
        return fail
          ? jsonResponse({ code: 'not_in_tour', detail: 'x' }, 404)
          : jsonResponse(row('c1', { show_in_day_sheet: true }))
      }
      return jsonResponse({ count: 1, results: [row('c1')] })
    })
    const w = mountSection()
    await flushPromises()
    const toggle = () => w.get('[data-testid="ds-contact-toggle"]')

    await toggle().trigger('click')
    expect(toggle().attributes('aria-checked')).toBe('true')
    await flushPromises()
    expect(bodies).toEqual([
      { path: '/api/tours/T1/day-sheet-contacts/c1/', body: { show_in_day_sheet: true } },
    ])
    expect(toggle().attributes('aria-checked')).toBe('true')

    fail = true
    await toggle().trigger('click')
    expect(toggle().attributes('aria-checked')).toBe('false')
    await flushPromises()
    expect(toggle().attributes('aria-checked')).toBe('true')
    const err = w.get('[data-testid="ds-contact-error"]')
    expect(err.text()).toBe(es.tourHub.crew.daySheetContacts.saveError)
    expect(w.text()).not.toContain('not_in_tour')
  })

  it('un payload inesperado (sin results) cae en el estado vacío sin romper', async () => {
    stub(() => jsonResponse({ uuid: 'T1', status: 'active' }))
    const w = mountSection()
    await flushPromises()
    expect(w.find('[data-testid="ds-contacts-empty"]').exists()).toBe(true)
  })

  it('estado vacío', async () => {
    stub(() => jsonResponse({ count: 0, results: [] }))
    const w = mountSection()
    await flushPromises()
    expect(w.get('[data-testid="ds-contacts-empty"]').text()).toBe(
      es.tourHub.crew.daySheetContacts.empty
    )
  })

  it('error de carga con Reintentar', async () => {
    let calls = 0
    stub(() =>
      ++calls === 1
        ? jsonResponse({ detail: 'x' }, 500)
        : jsonResponse({ count: 1, results: [row('c1')] })
    )
    const w = mountSection()
    await flushPromises()
    expect(w.get('[data-testid="ds-contacts-error"]').text()).toContain(
      es.tourHub.crew.daySheetContacts.loadError
    )
    await w.get('[data-testid="ds-contacts-retry"]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-testid="ds-contact-row"]')).toHaveLength(1)
  })

  it('guard al cambiar de gira: la respuesta tardía de la anterior no se pinta', async () => {
    let releaseT1: (r: Response) => void = () => {}
    stub((path) => {
      if (path === '/api/tours/T1/day-sheet-contacts/') {
        return new Promise<Response>((resolve) => {
          releaseT1 = resolve
        })
      }
      return jsonResponse({ count: 1, results: [row('t2-contact')] })
    })
    const w = mountSection('T1')
    await w.setProps({ tourUuid: 'T2' })
    await flushPromises()
    releaseT1(jsonResponse({ count: 1, results: [row('t1-contact')] }))
    await flushPromises()
    const names = w.findAll('[data-testid="ds-contact-row"]').map((r) => r.text())
    expect(names).toHaveLength(1)
    expect(names[0]).toContain('Persona t2-contact')
  })
})
