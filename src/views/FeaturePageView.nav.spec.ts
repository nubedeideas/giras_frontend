import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { createHead, renderDOMHead } from '@unhead/vue/client'
import i18n from '@/i18n'
import es from '@/i18n/es'
import { jsonResponse } from '@/test/http'
import { routes, setupRouterGuards } from '@/router'
import { FEATURES, type FeatureId } from '@/features/catalog'
import App from '@/App.vue'

// Navegación SPA entre páginas de funcionalidad (misma vista, FeaturePageView): al pasar de una a
// otra tienen que cambiar el contenido, las metas, el JSON-LD y el `cta_source` del lead. Sin el
// `key` de App.vue, Vue reutilizaba la instancia y se quedaba todo el de la página anterior.

let wrapper: VueWrapper | null = null
let router: Router
let head: ReturnType<typeof createHead>

function mockApi() {
  const fn = vi.fn<typeof fetch>((input) => {
    const url = String(input)
    if (url.includes('/leads/')) return Promise.resolve(jsonResponse({ success: true }, 201))
    return Promise.reject(new Error(`URL no mockeada: ${url}`))
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

async function settle() {
  await flushPromises()
  await renderDOMHead(head, { document })
}

async function mountAt(path: string) {
  router = createRouter({ history: createMemoryHistory(), routes })
  setupRouterGuards(router)
  head = createHead()
  await router.push(path)
  await router.isReady()
  wrapper = mount(App, {
    attachTo: document.body,
    global: { plugins: [router, i18n, head], stubs: { ClientOnly: true } },
  })
  await settle()
}

async function go(path: string) {
  await router.push(path)
  await settle()
}

function faqPages() {
  const blocks = [...document.head.querySelectorAll('script[type="application/ld+json"]')].map(
    (s) => JSON.parse(s.textContent ?? '{}')
  )
  const nodes = blocks.flatMap((b) => (b['@graph'] ?? []) as Record<string, unknown>[])
  return nodes.filter((n) => n['@type'] === 'FAQPage')
}

function expectPage(feature: FeatureId) {
  const texts = es.featurePages[feature]
  const url = `https://giras.pro${FEATURES[feature].path}`
  expect(wrapper!.get('h1').text()).toBe(texts.title)
  expect(document.title).toBe(texts.meta.title.replace("{'|'}", '|'))
  expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(url)
  const faq = faqPages()
  expect(faq).toHaveLength(1)
  expect(faq[0]['@id']).toBe(`${url}#faq`)
  expect((faq[0].mainEntity as { name: string }[]).map((q) => q.name)).toEqual(
    texts.faq.map((f) => f.q)
  )
}

async function submitLead(fetchMock: ReturnType<typeof mockApi>) {
  const w = wrapper!
  const input = w.get('#prueba input[type="email"]')
  ;(input.element as HTMLInputElement).value = 'tm@banda.es'
  await input.trigger('input')
  await w.get('#prueba form').trigger('submit')
  await flushPromises()
  const call = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]
  return JSON.parse(String(call[1]?.body)).cta_source
}

beforeEach(() => {
  i18n.global.locale.value = 'es'
  window.dataLayer = []
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.head.innerHTML = ''
})

describe('navegación SPA entre páginas de funcionalidad', () => {
  it('importación → avisos → importación: contenido, head, JSON-LD y cta_source', async () => {
    const fetchMock = mockApi()
    await mountAt(FEATURES.import.path)
    expectPage('import')

    await go(FEATURES.whatsapp.path)
    expectPage('whatsapp')
    expect(await submitLead(fetchMock)).toBe('feature_whatsapp')

    await go(FEATURES.import.path)
    expectPage('import')
    // Instancia nueva: el formulario vuelve a estar vacío y envía con el origen de esta página.
    expect(wrapper!.find('[data-testid="feature-import-cta-success"]').exists()).toBe(false)
    expect(await submitLead(fetchMock)).toBe('feature_import')
  })
})
