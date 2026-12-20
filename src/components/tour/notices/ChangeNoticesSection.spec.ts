import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch, stubMatchMedia } from '@/test/reminders'
import { changeDetail, changeNotice, heldNotice, page, wrappedError } from '@/test/changeNotices'
import type { ChangeNotice } from '@/composables/useChangeNotices'
import ChangeNoticesSection from './ChangeNoticesSection.vue'

// Sección «Avisos de cambios» de la pestaña Avisos (spec 2026-12-19, §5.14).

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
})

enableAutoUnmount(afterEach)

/** Lista filtrada por `status` como el backend. */
function filtered(list: ChangeNotice[], url: URL) {
  const status = url.searchParams.get('status')
  return status ? list.filter((n) => status.split(',').includes(n.status)) : list
}

function setup(list: ChangeNotice[], action?: (path: string) => Response) {
  return stubFetch((url) => {
    if (url.pathname === '/api/notifications/change-notices/') {
      return jsonResponse(page(filtered(list, url)))
    }
    if (action && /\/(send|cancel)\/$/.test(url.pathname)) return action(url.pathname)
    return jsonResponse(changeDetail())
  })
}

async function mountSection() {
  const w = mount(ChangeNoticesSection, {
    props: { tourUuid: 'T1' },
    global: { plugins: [i18n], stubs: { ChangeNoticeSheet: true } },
    attachTo: document.body,
  })
  await flushPromises()
  return w
}

const sentAuto = changeNotice({
  uuid: 'C2',
  status: 'sent',
  released_via: 'auto',
  due_at: null,
  created_at: '2099-12-11T17:00:00Z',
  counts: { ...changeNotice().counts, pending: 0, sent: 3 },
  channels: { whatsapp: 2, email: 1, in_app: 0 },
})
const sentByYou = changeNotice({
  uuid: 'C3',
  status: 'sent',
  released_via: 'app',
  due_at: null,
  counts: { ...changeNotice().counts, pending: 0, sent: 1 },
  channels: { whatsapp: 1, email: 0, in_app: 0 },
})

describe('ChangeNoticesSection', () => {
  it('«Por enviar» con los held e historial con etiquetas, canales y hora', async () => {
    setup([heldNotice(), sentAuto, sentByYou, changeNotice({ uuid: 'C9', status: 'none' })])
    const w = await mountSection()
    const held = w.findAll('[data-test="change-held-card"]')
    expect(held).toHaveLength(1)
    expect(held[0].text()).toContain('Traslado al recinto')
    expect(held[0].text()).toContain('Preparado')
    const rows = w.findAll('[data-test="change-history-row"]')
    // `none` (sin nadie a quien avisar) no sale en el historial.
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('Enviado automáticamente')
    expect(rows[0].text()).toContain('2 WhatsApp · 1 email')
    expect(rows[0].text()).toContain('Antes: 12/12 a las 15:00 · Hotel Arts')
    expect(rows[0].get('[data-test="change-history-time"]').text()).toContain('18:00H')
    expect(rows[0].get('[data-test="change-history-time"]').classes()).toEqual(
      expect.arrayContaining(['font-time', 'tnum'])
    )
    expect(rows[1].text()).toContain('Enviado por ti')
    expect(w.text()).not.toMatch(/USD|€/)
  })

  it('los held se piden aparte (`status=held`, todas las páginas): no caen de la página', async () => {
    // 60 cambios sin aviso más recientes que el borrador preparado.
    const noise = Array.from({ length: 60 }, (_, i) =>
      changeNotice({ uuid: `N${i}`, status: 'none', created_at: '2099-12-11T19:00:00Z' })
    )
    let heldPage2 = false
    const fn = stubFetch((url) => {
      if (url.pathname !== '/api/notifications/change-notices/') return jsonResponse(changeDetail())
      const status = url.searchParams.get('status')
      if (status === 'held') {
        if (url.searchParams.get('page') === '2') {
          heldPage2 = true
          return jsonResponse(page([heldNotice({ uuid: 'H2' })]))
        }
        return jsonResponse({
          count: 2,
          next: 'http://localhost:8000/api/notifications/change-notices/?tour=T1&status=held&page=2',
          previous: null,
          results: [heldNotice({ uuid: 'H1' })],
        })
      }
      return jsonResponse(page(filtered([...noise, sentAuto], url).slice(0, 50)))
    })
    const w = await mountSection()
    expect(heldPage2).toBe(true)
    expect(w.findAll('[data-test="change-held-card"]')).toHaveLength(2)
    const history = fn.mock.calls
      .map(([u]) => new URL(String(u)))
      .find((u) => u.searchParams.get('status') !== 'held')
    expect(history?.searchParams.get('status')?.split(',')).not.toContain('none')
    expect(history?.searchParams.get('status')?.split(',')).not.toContain('held')
    expect(w.findAll('[data-test="change-history-row"]')).toHaveLength(1)
  })

  it('«Ver más» añade la página siguiente del historial', async () => {
    stubFetch((url) => {
      if (url.pathname !== '/api/notifications/change-notices/') return jsonResponse(changeDetail())
      if (url.searchParams.get('status') === 'held') return jsonResponse(page([]))
      if (url.searchParams.get('page') === '2') return jsonResponse(page([sentByYou]))
      return jsonResponse({
        count: 2,
        next: 'http://localhost:8000/api/notifications/change-notices/?tour=T1&page=2',
        previous: null,
        results: [sentAuto],
      })
    })
    const w = await mountSection()
    expect(w.findAll('[data-test="change-history-row"]')).toHaveLength(1)
    await w.get('[data-test="change-history-more"]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-test="change-history-row"]')).toHaveLength(2)
    expect(w.find('[data-test="change-history-more"]').exists()).toBe(false)
  })

  it('vacío', async () => {
    setup([])
    const w = await mountSection()
    expect(w.get('[data-test="change-notices-empty"]').text()).toBe('Aún no hay avisos de cambios')
  })

  it('error de carga con «Reintentar»', async () => {
    let fail = true
    stubFetch((url) => {
      if (url.pathname === '/api/notifications/change-notices/') {
        return fail ? jsonResponse({}, 500) : jsonResponse(page([]))
      }
      return jsonResponse({}, 404)
    })
    const w = await mountSection()
    expect(w.get('[data-test="change-notices-error"]').text()).toContain(
      'No se han podido cargar los avisos de cambios.'
    )
    fail = false
    await w.get('[data-test="change-notices-retry"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="change-notices-empty"]').exists()).toBe(true)
  })

  it('«Enviar» llama a send/ y el aviso pasa al historial', async () => {
    const fn = setup([heldNotice()], () =>
      jsonResponse(
        changeDetail({
          ...heldNotice(),
          status: 'pending',
          counts: { ...heldNotice().counts, held: 0, pending: 1 },
        })
      )
    )
    const w = await mountSection()
    await w.get('[data-test="change-held-send"]').trigger('click')
    await flushPromises()
    expect(fn.mock.calls.some(([u, i]) => String(u).endsWith('/C1/send/') && i?.method === 'POST')).toBe(
      true
    )
  })

  it('«Descartar» con confirmación; 409 nothing_pending → «Ya no hay nada pendiente»', async () => {
    const fn = setup([heldNotice()], () => jsonResponse(wrappedError('nothing_pending'), 409))
    const w = await mountSection()
    await w.get('[data-test="change-held-discard"]').trigger('click')
    expect(fn.mock.calls.some(([u]) => String(u).includes('/cancel/'))).toBe(false)
    await w.get('[data-test="change-notice-confirm-ok"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="change-notices-action-error"]').text()).toBe(
      'Ya no hay nada pendiente'
    )
  })
})
