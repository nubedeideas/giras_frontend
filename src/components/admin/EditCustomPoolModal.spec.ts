import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { codedError } from '@/test/paymentProviders'
import { customPool } from '@/test/customPools'
import type { CustomPool } from '@/composables/useAdminCustomPools'
import EditCustomPoolModal from './EditCustomPoolModal.vue'

const CATALOG = {
  count: 1,
  next: null,
  previous: null,
  results: [
    {
      uuid: 'PL4',
      code: 'custom',
      name: 'Custom',
      notification_limit: 3000,
      max_shows: 0,
      price: '2400.00',
      currency: 'EUR',
      billing_period: 'year',
    },
  ],
}
const USER = {
  uuid: 'USER-UUID',
  email: 'agencia@x.es',
  first_name: '',
  last_name: '',
  full_name: 'Agencia X',
  is_superuser: false,
  is_staff: false,
}

type Handler = (url: string, init?: RequestInit) => Response

function stubByUrl(handler: Handler) {
  const fn = vi.fn<typeof fetch>(async (input, init) => handler(String(input), init))
  vi.stubGlobal('fetch', fn)
  return fn
}

function mountModal(pool: CustomPool | null) {
  return mount(EditCustomPoolModal, {
    props: { show: true, pool },
    global: { plugins: [i18n] },
  })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('EditCustomPoolModal', () => {
  it('alta: precarga el catálogo Custom, sin campo de shows ni vencimiento y envía el uuid', async () => {
    vi.useFakeTimers()
    const fn = stubByUrl((url) => {
      if (url.includes('/admin/plans/')) return jsonResponse(CATALOG)
      if (url.includes('/api/users/'))
        return jsonResponse({ count: 1, next: null, previous: null, results: [USER] })
      return jsonResponse(customPool({ state: 'pending_payment' }), 201)
    })
    const w = mountModal(null)
    await flushPromises()
    expect((w.get('[data-test="pool-form-total"]').element as HTMLInputElement).value).toBe('3000')
    expect((w.get('[data-test="pool-form-price"]').element as HTMLInputElement).value).toBe(
      '2400.00'
    )
    expect(w.text()).not.toMatch(/shows/i)
    expect(w.find('[data-test="pool-form-valid-until"]').exists()).toBe(false)

    await w.get('[data-test="pool-form-user-search"]').setValue('agencia')
    vi.advanceTimersByTime(300)
    await flushPromises()
    await w.get('[data-test="pool-form-user-option"]').trigger('click')
    await w.get('[data-test="pool-form-submit"]').trigger('click')
    await flushPromises()

    const post = fn.mock.calls.find(
      ([u, init]) => String(u).endsWith('/admin/custom-pools/') && init?.method === 'POST'
    )
    expect(post).toBeTruthy()
    expect(JSON.parse(post![1]!.body as string)).toEqual({
      user: 'USER-UUID',
      total_notifications: 3000,
      price: '2400.00',
      currency: 'EUR',
    })
    expect(w.emitted('saved')).toHaveLength(1)
  })

  it('cupo 0 no se puede guardar (Custom nunca ilimitado)', async () => {
    stubByUrl(() => jsonResponse(CATALOG))
    const w = mountModal(customPool())
    await flushPromises()
    await w.get('[data-test="pool-form-total"]').setValue('0')
    expect(w.get('[data-test="pool-form-submit"]').attributes('disabled')).toBeDefined()
    expect(w.text()).toContain('El cupo debe ser de al menos 1 WhatsApp')
  })

  it('edición de un activado: «Vence el» y PATCH solo con lo que cambia', async () => {
    const fn = stubByUrl(() => jsonResponse(customPool()))
    const w = mountModal(customPool())
    await flushPromises()
    const date = w.get('[data-test="pool-form-valid-until"]')
    expect((date.element as HTMLInputElement).value).toBe('2027-12-02')
    await date.setValue('2028-01-15')
    await w.get('[data-test="pool-form-submit"]').trigger('click')
    await flushPromises()
    const [url, init] = fn.mock.calls[fn.mock.calls.length - 1]
    expect(String(url)).toBe('http://api.test/api/admin/custom-pools/POOL1/')
    expect(init?.method).toBe('PATCH')
    expect(JSON.parse(init!.body as string)).toEqual({ valid_until: '2028-01-15T12:00:00Z' })
  })

  it('pendiente de pago: sin «Vence el»; error con código traducido', async () => {
    stubByUrl(() => jsonResponse(codedError('pool_payment_in_progress'), 400))
    const w = mountModal(customPool({ state: 'pending_payment', activated_at: null }))
    await flushPromises()
    expect(w.find('[data-test="pool-form-valid-until"]').exists()).toBe(false)
    await w.get('[data-test="pool-form-price"]').setValue('1500.00')
    await w.get('[data-test="pool-form-submit"]').trigger('click')
    await flushPromises()
    const error = w.get('[data-test="pool-form-error"]').text()
    expect(error).toBe('Hay un pago en curso: espera a que se complete o caduque')
    expect(error).not.toContain('pool_payment_in_progress')
  })
})
