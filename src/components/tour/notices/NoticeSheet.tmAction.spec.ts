import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch, stubMatchMedia } from '@/test/reminders'
import { noticeDetail } from '@/test/notices'
import { ciriumActionDetail } from '@/test/tmActions'
import type { NoticeDetail, NoticeTmAction } from '@/composables/useNotices'
import type { Tour } from '@/types'
import { useToursStore } from '@/stores/tours'
import NoticeSheet from './NoticeSheet.vue'

// C4 (plan 2026-12-20 §4.2): aviso de Cirium retenido hasta el OK del TM por WhatsApp. Horas en
// la zona de la acción (Europe/Madrid, UTC+1 en diciembre), no en la del runner.

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})

enableAutoUnmount(afterEach)

const TM_ACTION: NoticeTmAction = {
  uuid: 'TA1',
  status: 'pending',
  deadline_at: '2099-12-12T09:55:00Z',
  hard_deadline_at: '2099-12-12T10:00:00Z',
  paused: false,
  user_is_me: true,
  timezone: 'Europe/Madrid',
}

/** `tm_action` de un backend anterior, sin `timezone`: la zona sale del detalle de la acción. */
const LEGACY_TM_ACTION = { ...TM_ACTION, timezone: undefined } as unknown as NoticeTmAction

interface Setup {
  notice?: NoticeDetail
  presence?: () => Response
  action?: () => Response
}

function setup({ notice, presence, action }: Setup = {}) {
  return stubFetch((url) => {
    const path = url.pathname
    if (path === '/api/tm-actions/TA1/presence/') {
      return presence
        ? presence()
        : jsonResponse({
            status: 'pending',
            deadline_at: TM_ACTION.deadline_at,
            hard_deadline_at: TM_ACTION.hard_deadline_at,
            paused: false,
            heartbeat_seconds: 60,
          })
    }
    if (path === '/api/tm-actions/TA1/') return action ? action() : jsonResponse(ciriumActionDetail())
    return jsonResponse(notice ?? noticeDetail({ tm_action: TM_ACTION }))
  })
}

function presenceStates(fn: ReturnType<typeof setup>) {
  return fn.mock.calls
    .filter(([u]) => new URL(String(u)).pathname.endsWith('/presence/'))
    .map(([, init]) => JSON.parse(String(init?.body)).state as string)
}

async function mountSheet(extra: Record<string, unknown> = {}) {
  const w = mount(NoticeSheet, {
    props: { show: true, noticeUuid: 'N1', tourUuid: 'T1', drafts: {}, ...extra },
    global: { plugins: [i18n] },
  })
  await flushPromises()
  return w
}

describe('NoticeSheet · OK del TM por WhatsApp (C4)', () => {
  it('con tm_action pendiente: banner con la hora en la zona de la acción y nota de edición', async () => {
    setup()
    const w = await mountSheet()
    const banner = w.get('[data-test="notice-tm-action-banner"]')
    expect(banner.text()).toBe(
      'Pendiente de OK por WhatsApp. Si no haces nada, Giras lo enviará sola a las 10:55H'
    )
    expect(banner.attributes('data-paused')).toBe('false')
    expect(w.get('[data-test="notice-tm-action-edit-note"]').text()).toBe(
      'Si lo editas, el OK de WhatsApp enviará la versión editada'
    )
  })

  it('abre la presencia al abrir la hoja y la pausa se refleja en el banner', async () => {
    const fn = setup({
      presence: () =>
        jsonResponse({
          status: 'pending',
          deadline_at: TM_ACTION.deadline_at,
          hard_deadline_at: TM_ACTION.hard_deadline_at,
          paused: true,
          heartbeat_seconds: 60,
        }),
    })
    const w = await mountSheet()
    expect(presenceStates(fn)).toEqual(['open'])
    const banner = w.get('[data-test="notice-tm-action-banner"]')
    expect(banner.attributes('data-paused')).toBe('true')
    expect(banner.text()).toBe('Cuenta atrás en pausa mientras lo revisas · como tarde a las 11:00H')
    await w.setProps({ show: false })
    await flushPromises()
    expect(presenceStates(fn)).toEqual(['open', 'closed'])
  })

  it('sin tm_action (backend anterior a C4) o con la acción resuelta: sin banner ni presencia', async () => {
    const fn = setup({ notice: noticeDetail() })
    const w = await mountSheet()
    expect(w.find('[data-test="notice-tm-action"]').exists()).toBe(false)
    w.unmount()
    setActivePinia(createPinia())
    const fn2 = setup({ notice: noticeDetail({ tm_action: { ...TM_ACTION, status: 'executed' } }) })
    const w2 = await mountSheet()
    expect(w2.find('[data-test="notice-tm-action"]').exists()).toBe(false)
    expect(presenceStates(fn)).toEqual([])
    expect(presenceStates(fn2)).toEqual([])
  })

  it('admin no TM (403 en el detalle): hora en tm_action.timezone, la del aeropuerto', async () => {
    const fn = setup({
      notice: noticeDetail({ tm_action: { ...TM_ACTION, timezone: 'Atlantic/Canary' } }),
      presence: () => jsonResponse({ detail: 'Forbidden' }, 403),
      action: () => jsonResponse({ detail: 'Forbidden' }, 403),
    })
    useToursStore().tours = [{ uuid: 'T1', timezone: 'Europe/Madrid' } as Tour]
    const w = await mountSheet()
    // 09:55Z → 09:55H en Canarias (UTC+0 en diciembre), no 10:55H de Madrid.
    expect(w.get('[data-test="notice-tm-action-banner"]').text()).toContain('09:55H')
    expect(w.text()).not.toContain('10:55H')
    const detailCalls = fn.mock.calls.filter(
      ([u]) => new URL(String(u)).pathname === '/api/tm-actions/TA1/'
    )
    expect(detailCalls).toHaveLength(0)
  })

  it('sin tm_action.timezone (backend anterior): zona del detalle de la acción', async () => {
    setup({ notice: noticeDetail({ tm_action: LEGACY_TM_ACTION }) })
    useToursStore().tours = [{ uuid: 'T1', timezone: 'Atlantic/Canary' } as Tour]
    const w = await mountSheet()
    // El detalle (`ciriumActionDetail`) va en Europe/Madrid: 09:55Z → 10:55H.
    expect(w.get('[data-test="notice-tm-action-banner"]').text()).toContain('10:55H')
  })

  it('un 403 de la presencia y del detalle no enseña error: hora en la zona de la gira', async () => {
    setup({
      notice: noticeDetail({ tm_action: LEGACY_TM_ACTION }),
      presence: () => jsonResponse({ detail: 'Forbidden' }, 403),
      action: () => jsonResponse({ detail: 'Forbidden' }, 403),
    })
    useToursStore().tours = [{ uuid: 'T1', timezone: 'Atlantic/Canary' } as Tour]
    const w = await mountSheet()
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(w.find('[data-test="notice-action-error"]').exists()).toBe(false)
    // 09:55Z → 09:55H en Canarias (UTC+0 en diciembre).
    expect(w.get('[data-test="notice-tm-action-banner"]').text()).toContain('09:55H')
  })

  it('con la presencia en manos de la hoja de la acción: no abre otra y dice que está en pausa', async () => {
    const fn = setup()
    const w = await mountSheet({ externalPresence: true })
    expect(presenceStates(fn)).toEqual([])
    const banner = w.get('[data-test="notice-tm-action-banner"]')
    expect(banner.attributes('data-paused')).toBe('true')
    expect(banner.text()).toContain('11:00H')
  })
})
