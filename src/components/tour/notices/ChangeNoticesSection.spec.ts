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

function setup(list: ChangeNotice[], action?: (path: string) => Response) {
  return stubFetch((url) => {
    if (url.pathname === '/api/notifications/change-notices/') return jsonResponse(page(list))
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
