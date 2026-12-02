import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { customPool } from '@/test/customPools'
import { useAdminCustomPools } from './useAdminCustomPools'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

const base = 'http://api.test/api/admin/custom-pools'

describe('useAdminCustomPools', () => {
  it('lista con filtro state; alta con el uuid del cliente', async () => {
    const fn = mockFetch(
      jsonResponse({ count: 1, next: null, previous: null, results: [customPool()] }),
      jsonResponse(customPool({ state: 'pending_payment' }), 201)
    )
    const api = useAdminCustomPools()
    await api.list({ state: 'expired', search: '' })
    await api.create({ user: 'U1', total_notifications: 500, price: '900.00', currency: 'EUR' })

    expect(callAt(fn, 0).url).toBe(`${base}/?page_size=20&state=expired`)
    const create = callAt(fn, 1)
    expect(create).toMatchObject({ url: `${base}/`, init: { method: 'POST' } })
    expect(JSON.parse(create.init.body as string)).toEqual({
      user: 'U1',
      total_notifications: 500,
      price: '900.00',
      currency: 'EUR',
    })
  })

  it('request-payment, activate con nota, renew y PATCH', async () => {
    const pool = customPool()
    const fn = mockFetch(
      jsonResponse({ payment_url: 'https://pay/x', payment_uuid: 'PAY1', reused: false, pool }),
      jsonResponse(pool),
      jsonResponse({ ...pool, uuid: 'POOL2', payment_url: 'https://pay/y' }, 201),
      jsonResponse(pool)
    )
    const api = useAdminCustomPools()
    const r = await api.requestPayment('POOL1', false)
    expect(r.payment_url).toBe('https://pay/x')
    await api.activate('POOL1', 'Transferencia del 02/12')
    const renewed = await api.renew('POOL1', { price: '1500.00', send_payment_link: true })
    expect(renewed.payment_url).toBe('https://pay/y')
    await api.update('POOL1', { is_active: false })

    const calls = [0, 1, 2, 3].map((n) => callAt(fn, n))
    expect(calls[0]).toMatchObject({
      url: `${base}/POOL1/request-payment/`,
      init: { method: 'POST' },
    })
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ send_email: false })
    expect(calls[1]).toMatchObject({ url: `${base}/POOL1/activate/`, init: { method: 'POST' } })
    expect(JSON.parse(calls[1].init.body as string)).toEqual({ note: 'Transferencia del 02/12' })
    expect(calls[2]).toMatchObject({ url: `${base}/POOL1/renew/`, init: { method: 'POST' } })
    expect(JSON.parse(calls[2].init.body as string)).toEqual({
      price: '1500.00',
      send_payment_link: true,
    })
    expect(calls[3]).toMatchObject({ url: `${base}/POOL1/`, init: { method: 'PATCH' } })
  })
})
