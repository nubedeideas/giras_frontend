import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import i18n from '@/i18n'
import es from '@/i18n/es'
import { jsonResponse } from '@/test/http'
import { FEATURES, type FeatureId } from '@/features/catalog'
import FeaturePageView from './FeaturePageView.vue'
import FeaturesHubView from './FeaturesHubView.vue'

vi.mock('@/composables/usePageMeta', () => ({ usePageMeta: vi.fn(), useJsonLd: vi.fn() }))

// Páginas de funcionalidad y hub (spec 2026-12-22-contenidos-web §4.4 y §6).

let wrapper: VueWrapper | null = null

function mountFeature(feature: FeatureId) {
  wrapper = mount(FeaturePageView, {
    props: { feature },
    attachTo: document.body,
    global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
  })
  return wrapper
}

/** `fetch` por URL: solo el formulario puede llamar (a /leads/). */
function mockApi(lead?: Response) {
  const fn = vi.fn<typeof fetch>((input) => {
    const url = String(input)
    if (url.includes('/leads/') && lead) return Promise.resolve(lead)
    return Promise.reject(new Error(`URL no mockeada: ${url}`))
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

const linkTargets = (w: VueWrapper, selector: string) => {
  const container = w.get(selector).element
  return w
    .findAllComponents(RouterLinkStub)
    .filter((l) => container.contains(l.element))
    .map((l) => l.props('to'))
}

beforeEach(() => {
  i18n.global.locale.value = 'es'
  window.dataLayer = []
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

const pages = es.featurePages

describe.each([
  ['import', pages.import],
  ['whatsapp', pages.whatsapp],
] as const)('FeaturePageView (%s)', (feature, texts) => {
  it('H1 único, breadcrumb, CTA a #prueba y 4 preguntas', async () => {
    const fetchMock = mockApi()
    const w = mountFeature(feature)
    await flushPromises()
    expect(w.findAll('h1')).toHaveLength(1)
    expect(w.get('h1').text()).toBe(texts.title)
    const crumbs = w.get('[data-testid="breadcrumb"]')
    expect(crumbs.text()).toContain(pages.common.breadcrumbHome)
    expect(crumbs.text()).toContain(pages.common.breadcrumbFeatures)
    expect(crumbs.get('[aria-current="page"]').text()).toBe(texts.name)
    expect(linkTargets(w, '[data-testid="breadcrumb"]')).toEqual(['/', '/funcionalidades'])
    expect(w.get('[data-testid="feature-cta-primary"]').attributes('href')).toBe('#prueba')
    expect(w.get('#preguntas').findAll('[data-testid="faq-item"]')).toHaveLength(4)
    expect(w.get('#preguntas h2').text()).toBe(texts.faqHeading)
    // Estática: nada llama a la API al cargar.
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('pinta cada sección del catálogo con su H2', () => {
    mockApi()
    const w = mountFeature(feature)
    const h2 = w.findAll('[data-testid^="feature-section-"] h2').map((h) => h.text())
    expect(h2).toEqual(
      FEATURES[feature].sections.map(
        (s) => (texts.sections as Record<string, { heading: string }>)[s.id].heading
      )
    )
  })

  it('«Sigue explorando» enlaza a las otras funcionalidades y a /tour-managers', () => {
    mockApi()
    const w = mountFeature(feature)
    const targets = linkTargets(w, '[data-testid="feature-explore"]')
    expect(targets).toEqual([
      ...FEATURES[feature].related.map((id) => FEATURES[id].path),
      '/tour-managers',
    ])
    expect(targets).not.toContain(FEATURES[feature].path)
  })

  it(`el formulario envía el lead con cta_source "${FEATURES[feature].ctaSource}"`, async () => {
    const fetchMock = mockApi(jsonResponse({ success: true }, 201))
    const w = mountFeature(feature)
    expect(w.get('#prueba h2').text()).toBe(pages.common.cta.heading)
    const input = w.get('#prueba input[type="email"]')
    ;(input.element as HTMLInputElement).value = 'tm@banda.es'
    await input.trigger('input')
    await w.get('#prueba form').trigger('submit')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('http://api.test/api/leads/')
    const body = JSON.parse(String(init?.body))
    expect(body).toMatchObject({ email: 'tm@banda.es', cta_source: FEATURES[feature].ctaSource })
    expect(w.get(`[data-testid="feature-${feature}-cta-success"]`).text()).toContain(
      es.tmLanding.cta.successSub
    )
  })

  it('valida el email y traduce el 429', async () => {
    const fetchMock = mockApi(jsonResponse({ detail: 'Throttled' }, 429))
    const w = mountFeature(feature)
    await w.get('#prueba form').trigger('submit')
    expect(w.get(`#feature-${feature}-cta-error`).text()).toBe(es.landing.cta.errors.required)
    expect(fetchMock).not.toHaveBeenCalled()
    const input = w.get('#prueba input[type="email"]')
    ;(input.element as HTMLInputElement).value = 'tm@banda.es'
    await input.trigger('input')
    await w.get('#prueba form').trigger('submit')
    await flushPromises()
    expect(w.get(`#feature-${feature}-cta-error`).text()).toBe(es.landing.cta.errors.rateLimit)
  })
})

describe('FeaturePageView: visual de cada página', () => {
  it('importación: la miniatura abre la demo de 45 s y lo registra', async () => {
    mockApi()
    const w = mountFeature('import')
    expect(w.find('[data-testid="whatsapp-reminder-card"]').exists()).toBe(false)
    expect(w.get('[data-testid="feature-cta-secondary"]').text()).toContain(
      pages.import.ctaSecondary
    )
    await w.get('[data-testid="feature-open-demo"]').trigger('click')
    await flushPromises()
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.querySelector('video')?.getAttribute('src')).toBe('/video/giras-demo-45s.mp4')
    const events = (window.dataLayer as Array<Record<string, unknown>>).filter(
      (e) => e.event === 'demo_open'
    )
    expect(events).toEqual([{ event: 'demo_open', demo_placement: 'feature_import' }])
  })

  it('importación: «Cuando el itinerario cambia» enlaza a los avisos', () => {
    mockApi()
    const w = mountFeature('import')
    expect(
      w.get('[data-testid="feature-section-link-changes"]').findComponent(RouterLinkStub).props('to')
    ).toBe(FEATURES.whatsapp.path)
  })

  it('avisos: el aviso de ejemplo con «Confirmar» y «Ver Day Sheet», y el CTA baja a él', () => {
    mockApi()
    const w = mountFeature('whatsapp')
    const card = w.get('#ejemplo [data-testid="whatsapp-reminder-card"]')
    expect(card.text()).toContain(es.tmExtra.team.whatsapp.confirm)
    expect(card.text()).toContain(es.tmExtra.team.whatsapp.daySheet)
    expect(w.get('[data-testid="feature-cta-secondary"]').attributes('href')).toBe('#ejemplo')
    expect(w.find('[data-testid="feature-open-demo"]').exists()).toBe(false)
  })
})

describe('FeaturesHubView', () => {
  it('una tarjeta por funcionalidad publicada (H2) y el paso a /tour-managers, sin API', () => {
    const fetchMock = mockApi()
    wrapper = mount(FeaturesHubView, {
      global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    })
    const w = wrapper
    expect(w.get('h1').text()).toBe(pages.hub.title)
    expect(w.findAll('[data-testid^="feature-card-"] h2').map((h) => h.text())).toEqual([
      pages.cards.import.title,
      pages.cards.whatsapp.title,
    ])
    const targets = w.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(targets).toContain(FEATURES.import.path)
    expect(targets).toContain(FEATURES.whatsapp.path)
    expect(targets).toContain('/tour-managers')
    expect(targets).toContain('/tour-managers#prueba')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
