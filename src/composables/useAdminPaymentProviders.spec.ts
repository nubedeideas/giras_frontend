import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { providerList, providerView } from '@/test/paymentProviders'
import { useAdminPaymentProviders } from './useAdminPaymentProviders'
import { useAdminPayments } from './useAdminPayments'
import { useBilling } from './useBilling'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

describe('useAdminPaymentProviders', () => {
  it('método y URL de cada llamada; PATCH manda solo el body dado', async () => {
    const view = providerView('stripe')
    const fn = mockFetch(
      jsonResponse(providerList()),
      jsonResponse(view),
      jsonResponse(view),
      jsonResponse({ ok: true, message: 'ok', checked_at: '2026-12-02T10:00:00Z', provider: view }),
      jsonResponse(providerList())
    )
    const api = useAdminPaymentProviders()
    const list = await api.list()
    expect(list.providers).toHaveLength(3)
    await api.get('stripe')
    await api.update('stripe', { secrets: { webhook_secret: 'whsec_x' } })
    const test = await api.test('viva_wallet')
    expect(test.ok).toBe(true)
    await api.activate('stripe')

    const calls = [0, 1, 2, 3, 4].map((n) => callAt(fn, n))
    const base = 'http://api.test/api/admin/payment-providers'
    expect(calls[0]).toMatchObject({ url: `${base}/`, init: { method: 'GET' } })
    expect(calls[1]).toMatchObject({ url: `${base}/stripe/`, init: { method: 'GET' } })
    expect(calls[2]).toMatchObject({ url: `${base}/stripe/`, init: { method: 'PATCH' } })
    expect(JSON.parse(calls[2].init.body as string)).toEqual({
      secrets: { webhook_secret: 'whsec_x' },
    })
    expect(calls[3]).toMatchObject({ url: `${base}/viva_wallet/test/`, init: { method: 'POST' } })
    expect(calls[4]).toMatchObject({ url: `${base}/stripe/activate/`, init: { method: 'POST' } })
  })
})

describe('useAdminPayments', () => {
  it('lista con filtros provider e is_test; refund tipa la respuesta real', async () => {
    const fn = mockFetch(
      jsonResponse({ count: 0, next: null, previous: null, results: [] }),
      jsonResponse({
        message: 'Reembolso ejecutado en Stripe',
        refund_id: 're_1',
        status: 'succeeded',
        payment_status: 'refunded',
        provider: 'stripe',
      })
    )
    const api = useAdminPayments()
    await api.list({ provider: 'stripe', is_test: false })
    const r = await api.refund('P1', 'duplicado')
    expect(r.payment_status).toBe('refunded')
    expect(callAt(fn, 0).url).toBe(
      'http://api.test/api/admin/payments/?page_size=20&provider=stripe&is_test=false'
    )
    expect(callAt(fn, 1).url).toBe('http://api.test/api/admin/payments/P1/refund/')
  })
})

describe('useBilling.paymentReturn', () => {
  it('manda el slug del procesador y solo las pistas presentes', async () => {
    const fn = mockFetch(jsonResponse({ status: 'pending' }))
    await useBilling().paymentReturn({ provider: 'viva-wallet', s: '1234', t: 'abc' })
    expect(callAt(fn, 0).url).toBe(
      'http://api.test/api/subscriptions/payments/return/?provider=viva-wallet&s=1234&t=abc'
    )
  })
})
