import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { customPool } from '@/test/customPools'
import type { CustomPool } from '@/composables/useAdminCustomPools'
import CustomPoolsTab from './CustomPoolsTab.vue'
import RenewCustomPoolModal from './RenewCustomPoolModal.vue'

function page(results: CustomPool[]) {
  return jsonResponse({ count: results.length, next: null, previous: null, results })
}

/** Mock por URL y método; cuenta las cargas de la lista. */
function stub(handler: (url: string, method: string, body: unknown) => Response | undefined, list: CustomPool[]) {
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(init.body as string) : undefined
    return handler(url, method, body) ?? page(list)
  })
  vi.stubGlobal('fetch', fn)
  const listCalls = () =>
    fn.mock.calls.filter(([u, i]) => String(u).includes('/admin/custom-pools/?') && (i?.method ?? 'GET') === 'GET')
      .length
  return { fn, listCalls }
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => vi.unstubAllGlobals())

describe('CustomPoolsTab', () => {
  it('desactivar: PATCH is_active=false y recarga la lista', async () => {
    const pool = customPool()
    const { fn, listCalls } = stub(
      (_url, method) => (method === 'PATCH' ? jsonResponse({ ...pool, is_active: false, state: 'cancelled' }) : undefined),
      [pool]
    )
    const w = mount(CustomPoolsTab, { global: { plugins: [i18n] } })
    await flushPromises()
    expect(listCalls()).toBe(1)
    await w.get('[data-test="pool-deactivate"]').trigger('click')
    await w.get('[data-test="pool-deactivate-confirm"]').trigger('click')
    await flushPromises()
    const patch = fn.mock.calls.find(([, i]) => i?.method === 'PATCH')!
    expect(String(patch[0])).toBe('http://api.test/api/admin/custom-pools/POOL1/')
    expect(JSON.parse(patch[1]!.body as string)).toEqual({ is_active: false })
    expect(listCalls()).toBe(2)
  })

  it('reactivar un cancelado: PATCH is_active=true', async () => {
    const pool = customPool({ state: 'cancelled', is_active: false })
    const { fn, listCalls } = stub(
      (_url, method) => (method === 'PATCH' ? jsonResponse({ ...pool, is_active: true, state: 'active' }) : undefined),
      [pool]
    )
    const w = mount(CustomPoolsTab, { global: { plugins: [i18n] } })
    await flushPromises()
    await w.get('[data-test="pool-reactivate"]').trigger('click')
    await flushPromises()
    const patch = fn.mock.calls.find(([, i]) => i?.method === 'PATCH')!
    expect(JSON.parse(patch[1]!.body as string)).toEqual({ is_active: true })
    expect(listCalls()).toBe(2)
  })

  it('renovar que falla (502): muestra el error y recarga la lista', async () => {
    const pool = customPool({ state: 'expired', renewal_available: true })
    const { listCalls } = stub(
      (url) =>
        url.endsWith('/renew/')
          ? jsonResponse({ error: 'No se ha podido generar el enlace de pago. Inténtalo de nuevo en unos minutos.' }, 502)
          : undefined,
      [pool]
    )
    const w = mount(CustomPoolsTab, { global: { plugins: [i18n] } })
    await flushPromises()
    await w.get('[data-test="pool-renew"]').trigger('click')
    await w.get('[data-test="renew-submit"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="renew-error"]').text()).toBe(
      'No se ha podido generar el enlace de pago. Inténtalo de nuevo en unos minutos.'
    )
    expect(listCalls()).toBe(2)
  })
})

describe('RenewCustomPoolModal', () => {
  it('precio 0: enlace apagado y deshabilitado; el body no lo pide', async () => {
    const fn = vi.fn<typeof fetch>(async () => jsonResponse(customPool({ state: 'pending_payment' }), 201))
    vi.stubGlobal('fetch', fn)
    const w = mount(RenewCustomPoolModal, {
      props: { show: true, pool: customPool({ price: '0.00' }) },
      global: { plugins: [i18n] },
    })
    const box = w.get('[data-test="renew-send-link"]').element as HTMLInputElement
    expect(box.checked).toBe(false)
    expect(box.disabled).toBe(true)
    expect(w.find('[data-test="renew-no-price"]').exists()).toBe(true)
    await w.get('[data-test="renew-submit"]').trigger('click')
    await flushPromises()
    expect(JSON.parse(fn.mock.calls[0][1]!.body as string)).toEqual({ send_payment_link: false })
  })

  it('con precio: enlace marcado por defecto; si se baja a 0 se apaga', async () => {
    const w = mount(RenewCustomPoolModal, {
      props: { show: true, pool: customPool() },
      global: { plugins: [i18n] },
    })
    const box = () => w.get('[data-test="renew-send-link"]').element as HTMLInputElement
    expect(box().checked).toBe(true)
    expect(box().disabled).toBe(false)
    await w.get('[data-test="renew-price"]').setValue('0')
    expect(box().checked).toBe(false)
    expect(box().disabled).toBe(true)
  })
})
