import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { poolSummary } from '@/test/customPools'
import ChoosePlanModal from './ChoosePlanModal.vue'

const PLAN = {
  uuid: 'p1',
  code: 'basic',
  name: 'Básico',
  description: 'Para empezar',
  price: '49',
  currency: 'EUR',
  notification_limit: 200,
  is_unlimited_notifications: false,
  max_shows: 10,
  is_unlimited_shows: false,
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

function mountModal() {
  return mount(ChoosePlanModal, {
    props: { show: true, tourUuid: 'tour-1', currentPlanCode: null },
    global: { plugins: [i18n] },
  })
}

describe('ChoosePlanModal', () => {
  it('la X cierra mientras carga los planes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(() => new Promise<Response>(() => {}))
    )
    const w = mountModal()
    await w.vm.$nextTick()
    const close = w.get('[data-test="choose-plan-close"]')
    expect(close.attributes('aria-label')).toBe('Cerrar')
    await close.trigger('click')
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('la X cierra desde la lista de planes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse([PLAN]))
    )
    const w = mountModal()
    await flushPromises()
    expect(w.text()).toContain('Básico')
    await w.get('[data-test="choose-plan-close"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('precio formateado con su moneda, sin el código crudo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () =>
        jsonResponse([{ ...PLAN, price: '179.00' }, { ...PLAN, uuid: 'p2', code: 'premium', price: '350.00', currency: 'USD' }])
      )
    )
    const w = mountModal()
    await flushPromises()
    const prices = w.findAll('[data-test="plan-price"]').map((p) => p.text().replace(/\s/g, ' '))
    expect(prices[0]).toBe('179,00 €')
    expect(prices[1]).not.toContain('USD')
    expect(prices[1]).toContain('350,00')
  })

  it('payment_required: el enlace se envía por email (no por WhatsApp)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) =>
        String(input).includes('change-plan')
          ? jsonResponse({ status: 'payment_required', payment_url: 'https://checkout.stripe.com/x', subscription: {} })
          : jsonResponse([PLAN])
      )
    )
    const w = mountModal()
    await flushPromises()
    await w.get('button.w-full').trigger('click')
    await flushPromises()
    const text = w.get('[data-test="payment-link-sent"]').text()
    expect(text).toBe('Te hemos enviado el enlace de pago por email. También puedes pagar ahora:')
    expect(text).not.toContain('WhatsApp')
    expect(w.get('a').attributes('href')).toBe('https://checkout.stripe.com/x')
  })

  it('502 de change-plan: mensaje conocido traducido y el resto, genérico', async () => {
    let error = 'El pago no está disponible ahora mismo. Contacta con soporte.'
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) =>
        String(input).includes('change-plan') ? jsonResponse({ error }, 502) : jsonResponse([PLAN])
      )
    )
    i18n.global.locale.value = 'en'
    const w = mountModal()
    await flushPromises()
    await w.get('button.w-full').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Payment is not available right now. Contact support.')
    error = 'Cobry: timeout interno'
    await w.get('button.w-full').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('The payment link could not be created.')
    expect(w.text()).not.toContain('timeout interno')
  })

  describe('plan Custom anual', () => {
    const CUSTOM = {
      ...PLAN,
      uuid: 'p4',
      code: 'custom',
      name: 'Custom',
      price: '2400.00',
      notification_limit: 3000,
      max_shows: 0,
      is_unlimited_shows: true,
      billing_period: 'year',
    }

    function stub(changePlan: unknown, plans: unknown[] = [CUSTOM]) {
      vi.stubGlobal(
        'fetch',
        vi.fn<typeof fetch>(async (input) =>
          String(input).includes('change-plan') ? jsonResponse(changePlan) : jsonResponse(plans)
        )
      )
    }

    it('con precio: «/año», cupo anual compartido y «Contratar»', async () => {
      stub({}, [{ ...PLAN, billing_period: 'tour' }, CUSTOM])
      const w = mountModal()
      await flushPromises()
      const periods = w.findAll('[data-test="plan-period"]').map((p) => p.text())
      expect(periods).toEqual(['/gira', '/año'])
      const limits = w.findAll('[data-test="plan-limits"]').map((p) => p.text())
      expect(limits[1]).toContain('3000 WhatsApp al año para todas tus giras Custom')
      expect(w.get('[data-test="plan-custom-cta"]').text()).toBe('Contratar')
    })

    it('sin precio: «A medida» y «Consultar»', async () => {
      stub({}, [{ ...CUSTOM, price: '0.00', notification_limit: 0 }])
      const w = mountModal()
      await flushPromises()
      expect(w.get('[data-test="plan-price"]').text()).toBe('A medida')
      expect(w.find('[data-test="plan-period"]').exists()).toBe(false)
      expect(w.get('[data-test="plan-custom-cta"]').text()).toBe('Consultar')
    })

    it('success con custom_pool: la gira usa el plan Custom hasta la fecha', async () => {
      stub({ status: 'success', billing_period: 'year', subscription: {}, custom_pool: poolSummary() })
      const w = mountModal()
      await flushPromises()
      await w.get('button.w-full').trigger('click')
      await flushPromises()
      expect(w.get('[data-test="plan-result"]').text()).toBe(
        'Esta gira usa tu plan Custom hasta el 2 de diciembre de 2027'
      )
      expect(w.emitted('changed')).toHaveLength(1)
    })

    it('payment_required anual: texto del pago anual y enlace', async () => {
      stub({
        status: 'payment_required',
        billing_period: 'year',
        payment_url: 'https://pay/custom',
        subscription: {},
        custom_pool: poolSummary({ state: 'pending_payment', valid_until: null }),
      })
      const w = mountModal()
      await flushPromises()
      await w.get('button.w-full').trigger('click')
      await flushPromises()
      expect(w.get('[data-test="payment-link-sent"]').text()).toBe(
        'El plan Custom es un pago anual para todas tus giras. Te hemos enviado el enlace por email. También puedes pagar ahora:'
      )
      expect(w.get('a').attributes('href')).toBe('https://pay/custom')
    })

    it('admin_setup_required: texto traducido', async () => {
      stub({ status: 'admin_setup_required', billing_period: 'year', custom_pool: null })
      i18n.global.locale.value = 'en'
      const w = mountModal()
      await flushPromises()
      await w.get('button.w-full').trigger('click')
      await flushPromises()
      expect(w.get('[data-test="plan-result"]').text()).toBe(
        'The Custom plan is tailored: we will contact you to activate it'
      )
    })
  })
})

describe('ChoosePlanModal: preselección y selector de gira (F7)', () => {
  const STARTER = { ...PLAN, uuid: 's', code: 'starter', name: 'Starter', price: '179.00' }
  const PREMIUM = { ...PLAN, uuid: 'p', code: 'premium', name: 'Premium', price: '350.00' }
  const CUSTOM0 = { ...PLAN, uuid: 'c', code: 'custom', name: 'Custom', price: '0.00' }

  function usageOf(plan: string, isActive = true) {
    return { plan_code: plan, plan_name: plan, is_active: isActive }
  }

  /** Mock por URL: catálogo, usage por gira y change-plan. */
  function stubApi(usageByTour: Record<string, unknown>, plans: unknown[] = [STARTER, PREMIUM]) {
    const fn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url.includes('change-plan')) return jsonResponse({ status: 'success', subscription: {} })
      const m = url.match(/tours\/([^/]+)\/subscription\/usage/)
      if (m) return jsonResponse(usageByTour[m[1]] ?? usageOf('free'))
      return jsonResponse(plans)
    })
    vi.stubGlobal('fetch', fn)
    return fn
  }

  const calls = (fn: ReturnType<typeof stubApi>, part: string) =>
    fn.mock.calls.filter((c) => String(c[0]).includes(part))

  function mountF7(props: Record<string, unknown>) {
    return mount(ChoosePlanModal, {
      props: { show: true, tourUuid: 'T1', ...props },
      global: { plugins: [i18n] },
    })
  }

  it('resalta el plan, insignia y «Continuar con Premium»; change-plan solo al pulsar', async () => {
    const fn = stubApi({ T1: usageOf('free') })
    const w = mountF7({ preselectedPlanCode: 'premium' })
    await flushPromises()
    expect(calls(fn, '/tours/T1/subscription/usage/')).toHaveLength(1)
    expect(calls(fn, 'change-plan')).toHaveLength(0)
    const card = w.get('[data-test="plan-card-premium"]')
    expect(card.classes()).toContain('border-line-acid')
    expect(card.get('[data-test="plan-preselected-badge"]').text()).toBe('Elegido en la web')
    expect(w.get('[data-test="plan-card-starter"]').classes()).toContain('border-line')
    const btn = w.get('[data-test="plan-continue"]')
    expect(btn.text()).toBe('Continuar con Premium')
    await btn.trigger('click')
    await flushPromises()
    const change = calls(fn, 'change-plan')
    expect(change).toHaveLength(1)
    expect(String(change[0][0])).toContain('/tours/T1/subscription/change-plan/')
    expect(JSON.parse(String(change[0][1]?.body))).toEqual({ plan_code: 'premium' })
  })

  it('preselección igual al plan actual y activo: «Plan actual» y sin botón', async () => {
    stubApi({ T1: usageOf('premium') })
    const w = mountF7({ preselectedPlanCode: 'premium' })
    await flushPromises()
    expect(w.find('[data-test="plan-continue"]').exists()).toBe(false)
    expect(w.get('[data-test="plan-card-premium"] [data-test="plan-current-badge"]').text()).toBe(
      'Plan actual'
    )
  })

  it('mismo plan pero pendiente de pago: ofrece continuar', async () => {
    stubApi({ T1: usageOf('premium', false) })
    const w = mountF7({ preselectedPlanCode: 'premium' })
    await flushPromises()
    expect(w.find('[data-test="plan-continue"]').exists()).toBe(true)
  })

  it('custom con precio 0: sin preselección', async () => {
    stubApi({ T1: usageOf('free') }, [STARTER, PREMIUM, CUSTOM0])
    const w = mountF7({ preselectedPlanCode: 'custom' })
    await flushPromises()
    expect(w.find('[data-test="plan-continue"]').exists()).toBe(false)
    expect(w.find('[data-test="plan-preselected-badge"]').exists()).toBe(false)
  })

  it('plan que no está en el catálogo: sin preselección y sin error', async () => {
    stubApi({ T1: usageOf('free') }, [STARTER])
    const w = mountF7({ preselectedPlanCode: 'premium' })
    await flushPromises()
    expect(w.find('[data-test="plan-continue"]').exists()).toBe(false)
    expect(w.text()).toContain('Starter')
  })

  it('selector de gira: cambia el uuid de change-plan y vuelve a pedir usage', async () => {
    const fn = stubApi({ T1: usageOf('free'), T2: usageOf('starter') })
    const w = mountF7({
      preselectedPlanCode: 'premium',
      tourOptions: [
        { uuid: 'T1', name: 'Gira uno' },
        { uuid: 'T2', name: 'Gira dos' },
      ],
    })
    await flushPromises()
    const select = w.get('[data-test="choose-plan-tour"]')
    expect(w.text()).toContain('Gira')
    expect(select.findAll('option').map((o) => o.text())).toEqual(['Gira uno', 'Gira dos'])
    await select.setValue('T2')
    await flushPromises()
    expect(calls(fn, '/tours/T2/subscription/usage/')).toHaveLength(1)
    expect(w.find('[data-test="plan-card-starter"] [data-test="plan-current-badge"]').exists()).toBe(
      true
    )
    await w.get('[data-test="plan-continue"]').trigger('click')
    await flushPromises()
    expect(String(calls(fn, 'change-plan')[0][0])).toContain('/tours/T2/subscription/change-plan/')
  })

  it('respuesta de usage obsoleta no pinta la gira anterior', async () => {
    let releaseT1: (r: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) => {
        const url = String(input)
        if (url.includes('/tours/T1/')) return new Promise<Response>((r) => (releaseT1 = r))
        if (url.includes('/tours/T2/')) return jsonResponse(usageOf('starter'))
        return jsonResponse([STARTER, PREMIUM])
      })
    )
    const w = mountF7({
      tourOptions: [
        { uuid: 'T1', name: 'Uno' },
        { uuid: 'T2', name: 'Dos' },
      ],
    })
    await flushPromises()
    // T1 sigue cargando: el selector sigue visible y el spinner sale debajo, sin catálogo.
    expect(w.find('[data-test="choose-plan-usage-loading"]').exists()).toBe(true)
    expect(w.find('[data-test="plan-card-starter"]').exists()).toBe(false)
    await w.get('[data-test="choose-plan-tour"]').setValue('T2')
    await flushPromises()
    releaseT1(jsonResponse(usageOf('premium')))
    await flushPromises()
    expect(w.find('[data-test="plan-card-starter"] [data-test="plan-current-badge"]').exists()).toBe(
      true
    )
    expect(w.find('[data-test="plan-card-premium"] [data-test="plan-current-badge"]').exists()).toBe(
      false
    )
  })

  it('sin tourOptions no hay selector; con currentPlanCode (SubscriptionManager) no pide usage', async () => {
    const fn = stubApi({})
    const w = mountF7({ currentPlanCode: 'starter' })
    await flushPromises()
    expect(w.find('[data-test="choose-plan-tour"]').exists()).toBe(false)
    expect(calls(fn, 'usage')).toHaveLength(0)
    expect(w.find('[data-test="plan-continue"]').exists()).toBe(false)
    expect(w.find('[data-test="plan-card-starter"] [data-test="plan-current-badge"]').exists()).toBe(
      true
    )
  })

  it('error de usage: sin plan actual, el catálogo funciona', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) =>
        String(input).includes('usage')
          ? jsonResponse({ detail: 'x' }, 500)
          : jsonResponse([STARTER, PREMIUM])
      )
    )
    const w = mountF7({ preselectedPlanCode: 'starter' })
    await flushPromises()
    expect(w.find('[data-test="plan-current-badge"]').exists()).toBe(false)
    expect(w.get('[data-test="plan-continue"]').text()).toBe('Continuar con Starter')
  })
})
