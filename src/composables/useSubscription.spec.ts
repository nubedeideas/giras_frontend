import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { myCustomPlan, poolSummary } from '@/test/customPools'
import { useSubscription } from './useSubscription'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

describe('useSubscription (plan Custom anual)', () => {
  it('myCustomPlan y renewCustomPlan: URLs y respuestas', async () => {
    const fn = mockFetch(
      jsonResponse({ pool: myCustomPlan() }),
      jsonResponse({
        status: 'payment_required',
        billing_period: 'year',
        payment_url: 'https://pay/r',
        pool: myCustomPlan({ renewal_available: false }),
      })
    )
    const api = useSubscription()
    const mine = await api.myCustomPlan()
    expect(mine.pool?.tours).toHaveLength(2)
    const r = await api.renewCustomPlan()
    expect(r.payment_url).toBe('https://pay/r')

    expect(callAt(fn, 0)).toMatchObject({
      url: 'http://api.test/api/subscriptions/custom-plan/',
      init: { method: 'GET' },
    })
    expect(callAt(fn, 1)).toMatchObject({
      url: 'http://api.test/api/subscriptions/custom-plan/renew/',
      init: { method: 'POST' },
    })
  })

  it('change-plan a Custom devuelve billing_period y custom_pool', async () => {
    const fn = mockFetch(
      jsonResponse({
        status: 'success',
        message: 'Esta gira usa tu plan Custom hasta el 02/12/2027',
        billing_period: 'year',
        subscription: {},
        custom_pool: poolSummary(),
      })
    )
    const r = await useSubscription().changePlan('T1', 'custom')
    expect(r.status).toBe('success')
    expect(r.custom_pool?.uuid).toBe('POOL1')
    expect(callAt(fn, 0).url).toBe('http://api.test/api/tours/T1/subscription/change-plan/')
    expect(JSON.parse(callAt(fn, 0).init.body as string)).toEqual({ plan_code: 'custom' })
  })
})
