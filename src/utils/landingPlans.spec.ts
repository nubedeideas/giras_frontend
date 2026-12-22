import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import es from '@/i18n/es'
import PricingSection from '@/components/landing/pricing-section.vue'
import { LANDING_PLANS, formatPlanCount } from './landingPlans'

// Fuente única de precios y límites de la landing (spec 2026-12-22-contenidos-web §4.3.2 y §6):
// la sección de precios de la portada, el resumen de /tour-managers, el JSON-LD de la portada y
// llms-full.txt salen de LANDING_PLANS.

describe('LANDING_PLANS', () => {
  it('snapshot de precios y límites (cambiarlos cambia la web pública y llms-full.txt)', () => {
    expect(LANDING_PLANS).toEqual([
      { id: 'starter', name: 'Starter', price: 179, maxShows: 10, whatsappLimit: 500 },
      { id: 'premium', name: 'Premium', price: 300, maxShows: 20, whatsappLimit: 1000 },
      { id: 'custom', name: 'Custom', price: null, maxShows: null, whatsappLimit: null },
    ])
  })

  it('formatPlanCount agrupa los miles por idioma', () => {
    expect(formatPlanCount(500, 'es')).toBe('500')
    expect(formatPlanCount(1000, 'es')).toBe('1.000')
    expect(formatPlanCount(1000, 'en')).toBe('1,000')
    expect(formatPlanCount(1250000, 'es')).toBe('1.250.000')
  })

  it('los textos de precios no llevan cifras fijas de shows ni de notificaciones', () => {
    for (const id of ['starter', 'premium'] as const) {
      expect(es.landing.pricing.plans[id].limit).toContain('{shows}')
      expect(es.landing.pricing.plans[id].notifications).toContain('{count}')
    }
    expect(es.tmExtra.pricing.plans.starter).toContain('{shows}')
    expect(es.tmExtra.pricing.plans.premium).toContain('{count}')
  })
})

describe('sección de precios de la portada con LANDING_PLANS', () => {
  afterEach(() => {
    i18n.global.locale.value = 'es'
  })

  it('pinta los límites de la constante, en español y en inglés', () => {
    // Sin catálogo (fetch sin respuesta): solo cuentan los valores fijos.
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    const mountPricing = () =>
      mount(PricingSection, { global: { plugins: [i18n], stubs: { RouterLink: true } } })
    const text = mountPricing().text()
    expect(text).toContain('Hasta 10 shows por gira')
    expect(text).toContain('500 notificaciones incluidas')
    expect(text).toContain('Hasta 20 shows por gira')
    expect(text).toContain('1.000 notificaciones incluidas')
    expect(text.replace(/\u00a0/g, ' ')).toContain('179 €')
    expect(text.replace(/\u00a0/g, ' ')).toContain('300 €')

    i18n.global.locale.value = 'en'
    const en = mountPricing().text()
    expect(en).toContain('Up to 20 shows per tour')
    expect(en).toContain('1,000 notifications included')
  })
})
