import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createHead, renderSSRHead } from '@unhead/vue/server'
import i18n from '@/i18n'
import BlogIndexView from './BlogIndexView.vue'

// `virtual:blog/posts` sale de los fixtures (vitest.config.ts); `override` permite probar el blog
// vacío sin otro archivo de test.
const state = vi.hoisted(() => ({ override: null as unknown[] | null }))
vi.mock('virtual:blog/posts', async (importOriginal) => {
  const real = await importOriginal<{ posts: unknown[] }>()
  return {
    get posts() {
      return state.override ?? real.posts
    },
  }
})

async function mountIndex(locale: 'es' | 'en' = 'es') {
  i18n.global.locale.value = locale
  const Empty = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: Empty }],
  })
  await router.push('/blog')
  await router.isReady()
  const head = createHead({ disableDefaults: true })
  const wrapper = mount(BlogIndexView, { global: { plugins: [i18n, router, head] } })
  const { headTags } = await renderSSRHead(head)
  return { wrapper, headTags }
}

const jsonLdTypes = (headTags: string) =>
  [...headTags.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse(m[1])['@type']
  )

afterEach(() => {
  state.override = null
  i18n.global.locale.value = 'es'
})

describe('BlogIndexView', () => {
  it('tarjetas en orden, con enlace, fecha y sin borradores', async () => {
    const { wrapper } = await mountIndex()
    const cards = wrapper.findAll('[data-testid="blog-card"]')
    expect(cards.map((c) => c.attributes('href'))).toEqual([
      '/blog/segundo-articulo',
      '/blog/primer-articulo',
    ])
    expect(wrapper.findAll('time').map((t) => t.attributes('datetime'))).toEqual([
      '2026-12-07',
      '2026-11-30',
    ])
    expect(cards[0].find('time').text()).toBe('7 de diciembre de 2026')
    expect(wrapper.find('ul').attributes('aria-label')).toBe('Artículos')
    expect(wrapper.text()).not.toContain('Borrador')
    expect(wrapper.find('[data-testid="blog-rss"]').attributes('href')).toBe('/blog/rss.xml')
    expect(wrapper.find('[data-testid="blog-language-note"]').exists()).toBe(false)
  })

  it('head: JSON-LD Blog y BreadcrumbList, RSS y sin noindex', async () => {
    const { headTags } = await mountIndex()
    expect(jsonLdTypes(headTags)).toEqual(['Blog', 'BreadcrumbList'])
    expect(headTags).toContain('type="application/rss+xml"')
    expect(headTags).toContain('<link rel="canonical" href="https://giras.pro/blog">')
    expect(headTags).not.toContain('noindex')
  })

  it('sin artículos: estado vacío, sin RSS y con noindex', async () => {
    state.override = []
    const { wrapper, headTags } = await mountIndex()
    expect(wrapper.find('[data-testid="blog-empty"]').text()).toContain(
      'Muy pronto publicaremos el primer artículo.'
    )
    expect(wrapper.find('[data-testid="blog-empty"] a').attributes('href')).toBe('/tour-managers')
    expect(wrapper.find('main ul').exists()).toBe(false)
    expect(wrapper.find('[data-testid="blog-rss"]').exists()).toBe(false)
    expect(headTags).toContain('noindex')
    expect(headTags).not.toContain('application/rss+xml')
  })

  it('en inglés avisa de que los artículos están en español', async () => {
    const { wrapper } = await mountIndex('en')
    expect(wrapper.find('[data-testid="blog-language-note"]').text()).toBe(
      'Our articles are written in Spanish.'
    )
    expect(wrapper.find('time').text()).toBe('7 December 2026')
  })
})
