import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { useToursStore } from '@/stores/tours'
import { jsonResponse } from '@/test/http'
import { adminTour } from '@/test/icalSubscriptions'
import { googleLink, page } from '@/test/googleCalendarLink'
import type { Tour } from '@/types'
import AssignCalendarModal from './AssignCalendarModal.vue'

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>

function routes(map: Record<string, Handler>) {
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    for (const [key, h] of Object.entries(map)) {
      const [m, suffix] = key.includes(' ') ? key.split(' ') : ['GET', key]
      if (m === method && url.includes(suffix)) return h(init)
    }
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

const stubs = {
  GoogleCalendarLinkForm: {
    name: 'GoogleCalendarLinkForm',
    props: { tourUuid: String, compact: Boolean, returnTo: String },
    emits: ['cancel', 'review', 'created'],
    template: '<div data-test="google-form-stub" :data-tour="tourUuid" :data-return="returnTo" />',
  },
}

async function mountModal(tour: Tour) {
  const w = mount(AssignCalendarModal, {
    props: { show: false, tour },
    global: { plugins: [i18n], stubs },
  })
  await w.setProps({ show: true })
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  useToursStore().tours = [adminTour()]
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AssignCalendarModal (F5b-1: Google Calendar de la gira)', () => {
  it('lista las vinculaciones de Google de la gira con su estado y el motivo del error', async () => {
    const fn = routes({
      '/ical-subscriptions/?': () =>
        jsonResponse(
          page([
            googleLink(),
            googleLink({
              uuid: 'L2',
              google_calendar: { uuid: 'C2', name: 'Gira 2027' },
              last_status: 'error',
              last_error_code: 'google_access_lost',
            }),
          ])
        ),
    })
    const w = await mountModal(adminTour())
    expect(w.text()).toContain('Google Calendar de la gira')
    const url = String(fn.mock.calls[0][0])
    expect(url).toContain('tour=T1')
    expect(url).toContain('provider=google')
    const rows = w.findAll('[data-test="assign-cal-link"]')
    expect(rows.map((r) => r.get('[data-test="assign-cal-link-name"]').text())).toEqual([
      'Personal',
      'Gira 2027',
    ])
    expect(rows[0].get('[data-test="assign-cal-link-status"]').text()).toBe('Al día')
    expect(rows[1].get('[data-test="assign-cal-link-status"]').attributes('data-status')).toBe(
      'failed'
    )
    expect(rows[1].get('[data-test="assign-cal-link-error"]').text()).toBe(
      'Hemos perdido el acceso a tu Google Calendar'
    )
    expect(w.get('[data-test="assign-cal-add"]').text()).toBe('Vincular otro calendario')
  })

  it('"Quitar" pide confirmación, hace DELETE, recarga la gira y emite changed', async () => {
    let listed = [googleLink()]
    const fn = routes({
      '/ical-subscriptions/?': () => jsonResponse(page(listed)),
      'DELETE /ical-subscriptions/L1/': () => {
        listed = []
        return new Response(null, { status: 204 })
      },
      '/tours/T1/': () => jsonResponse({ ...adminTour(), default_calendar: null }),
    })
    const w = await mountModal(adminTour({ default_calendar_id: 1 }))
    await w.get('[data-test="assign-cal-remove"]').trigger('click')
    expect(w.get('[data-test="assign-cal-remove-confirm"]').text()).toContain(
      'Dejarás de recibir los cambios de este calendario. Lo ya importado se queda.'
    )
    expect(fn.mock.calls.some(([, i]) => i?.method === 'DELETE')).toBe(false)
    await w.get('[data-test="assign-cal-remove-yes"]').trigger('click')
    await flushPromises()
    expect(fn.mock.calls.some(([u, i]) => i?.method === 'DELETE' && String(u).includes('/L1/'))).toBe(
      true
    )
    expect(fn.mock.calls.some(([u]) => String(u).includes('/tours/T1/'))).toBe(true)
    expect(useToursStore().tours[0].default_calendar_id).toBeNull()
    expect(w.emitted('changed')).toHaveLength(1)
    expect(w.find('[data-test="assign-cal-link"]').exists()).toBe(false)
    expect(w.get('[data-test="assign-cal-empty"]').text()).toBe(
      'Esta gira no tiene ningún Google Calendar vinculado.'
    )
    expect(w.get('[data-test="assign-cal-add"]').text()).toBe('Vincular un calendario')
  })

  it('error al quitar: en línea, sin cerrar la confirmación', async () => {
    routes({
      '/ical-subscriptions/?': () => jsonResponse(page([googleLink()])),
      'DELETE /ical-subscriptions/L1/': () => jsonResponse({}, 500),
    })
    const w = await mountModal(adminTour())
    await w.get('[data-test="assign-cal-remove"]').trigger('click')
    await w.get('[data-test="assign-cal-remove-yes"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="assign-cal-remove-error"]').text()).toBe(
      'No se ha podido quitar. Inténtalo de nuevo.'
    )
    expect(w.emitted('changed')).toBeUndefined()
  })

  it('"Vincular otro calendario" abre el formulario dentro del modal; created → changed', async () => {
    routes({ '/ical-subscriptions/?': () => jsonResponse(page([])) })
    const w = await mountModal(adminTour())
    await w.get('[data-test="assign-cal-add"]').trigger('click')
    const form = w.get('[data-test="google-form-stub"]')
    expect(form.attributes('data-tour')).toBe('T1')
    expect(form.attributes('data-return')).toBe('/tour?import=google&tour=T1')
    w.findComponent({ name: 'GoogleCalendarLinkForm' }).vm.$emit('created', googleLink())
    await flushPromises()
    expect(w.emitted('changed')).toHaveLength(1)
    w.findComponent({ name: 'GoogleCalendarLinkForm' }).vm.$emit('cancel')
    await flushPromises()
    expect(w.find('[data-test="google-form-stub"]').exists()).toBe(false)
    expect(w.find('[data-test="assign-cal-empty"]').exists()).toBe(true)
  })

  it('error de lista: texto y Reintentar', async () => {
    let fail = true
    routes({
      '/ical-subscriptions/?': () => (fail ? jsonResponse({}, 500) : jsonResponse(page([googleLink()]))),
    })
    const w = await mountModal(adminTour())
    expect(w.get('[data-test="assign-cal-load-error"]').text()).toBe(
      'No hemos podido cargar los calendarios'
    )
    fail = false
    await w.get('[data-test="assign-cal-retry"]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-test="assign-cal-link"]')).toHaveLength(1)
  })

  it('X y Cancelar cierran; pie "Suscribir iCal (URL)" con la gira', async () => {
    routes({ '/ical-subscriptions/?': () => jsonResponse(page([])) })
    const tour = adminTour()
    const w = await mountModal(tour)
    expect(w.get('[data-test="assign-cal-close"]').attributes('aria-label')).toBe('Cerrar')
    await w.get('[data-test="assign-cal-close"]').trigger('click')
    await w.get('[data-test="assign-cal-cancel"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(2)
    expect(w.get('[data-test="assign-cal-ical"]').text()).toContain('¿Usas Apple Calendar u Outlook?')
    await w.get('[data-test="assign-cal-ical-open"]').trigger('click')
    expect(w.emitted('subscribeIcal')).toEqual([[tour]])
  })

  it('no admin o demo: sin vincular, quitar ni iCal', async () => {
    routes({ '/ical-subscriptions/?': () => jsonResponse(page([googleLink()])) })
    const member = await mountModal(adminTour({ current_user_is_admin: false }))
    expect(member.find('[data-test="assign-cal-add"]').exists()).toBe(false)
    expect(member.find('[data-test="assign-cal-remove"]').exists()).toBe(false)
    expect(member.find('[data-test="assign-cal-ical"]').exists()).toBe(false)

    useAuthStore().isDemoMode = true
    const demo = await mountModal(adminTour())
    expect(demo.find('[data-test="assign-cal-add"]').exists()).toBe(false)
    expect(demo.find('[data-test="assign-cal-ical"]').exists()).toBe(false)
  })
})
