import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createHead, renderSSRHead } from '@unhead/vue/server'
import i18n from '@/i18n'
import { BLOG_AUTHORS } from '@/blog/authors'
import { makeMeta } from '@/test/blogFixtures'
import BlogAuthorView from './BlogAuthorView.vue'

// `virtual:blog/posts` sale de los fixtures (ninguno publicado es de Eddy); `override` simula sus
// artículos.
const state = vi.hoisted(() => ({ override: null as unknown[] | null }))
vi.mock('virtual:blog/posts', async (importOriginal) => {
  const real = await importOriginal<{ posts: unknown[] }>()
  return {
    get posts() {
      return state.override ?? real.posts
    },
  }
})

const eddyPosts = () => [
  makeMeta({
    slug: 'segundo-de-eddy',
    title: 'Segundo de Eddy',
    author: 'eddy',
    date: '2026-12-14',
  }),
  makeMeta({ slug: 'de-giras', title: 'Del equipo', author: 'giras' }),
  makeMeta({
    slug: 'primero-de-eddy',
    title: 'Primero de Eddy',
    author: 'eddy',
    date: '2026-12-01',
  }),
]

async function mountAuthor(locale: 'es' | 'en' = 'es') {
  i18n.global.locale.value = locale
  const Empty = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: Empty }],
  })
  await router.push('/blog/autor/eddy')
  await router.isReady()
  const head = createHead({ disableDefaults: true })
  const wrapper = mount(BlogAuthorView, {
    props: { authorKey: 'eddy' },
    global: { plugins: [i18n, router, head] },
  })
  const { headTags } = await renderSSRHead(head)
  return { wrapper, headTags }
}

const jsonLd = (headTags: string) =>
  [...headTags.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse(m[1])
  )

afterEach(() => {
  state.override = null
  i18n.global.locale.value = 'es'
})

describe('BlogAuthorView', () => {
  it('breadcrumb, nombre, bio y solo los artículos del autor, en orden', async () => {
    state.override = eddyPosts()
    const { wrapper } = await mountAuthor()
    const crumbs = wrapper.findAll('main nav li:not([aria-hidden])')
    expect(crumbs.map((c) => c.text())).toEqual(['Inicio', 'Blog', 'Eddy'])
    expect(crumbs[2].attributes('aria-current')).toBe('page')
    expect(wrapper.find('h1').text()).toBe('Eddy')
    expect(wrapper.find('[data-testid="blog-author-bio"]').text()).toBe(BLOG_AUTHORS.eddy.bio)
    expect(wrapper.find('h2').text()).toBe('Artículos de Eddy')
    const cards = wrapper.findAll('[data-testid="blog-author-card"]')
    expect(cards.map((c) => c.attributes('href'))).toEqual([
      '/blog/segundo-de-eddy',
      '/blog/primero-de-eddy',
    ])
    expect(cards[0].find('time').attributes('datetime')).toBe('2026-12-14')
    expect(wrapper.find('[data-testid="blog-author-cta"]').attributes('href')).toBe(
      '/tour-managers'
    )
    expect(wrapper.find('[data-testid="blog-author-empty"]').exists()).toBe(false)
  })

  it('head: title, bio recortada, canonical, og:type profile, ProfilePage y breadcrumb', async () => {
    state.override = eddyPosts()
    const { headTags } = await mountAuthor()
    expect(headTags).toContain('<title>Eddy | Blog de Giras</title>')
    expect(headTags).toContain('<link rel="canonical" href="https://giras.pro/blog/autor/eddy">')
    expect(headTags).toContain('<meta property="og:type" content="profile">')
    const description = headTags.match(/<meta name="description" content="([^"]*)">/)![1]
    expect(description.length).toBeLessThanOrEqual(155)
    expect(description.endsWith('…')).toBe(true)
    expect(BLOG_AUTHORS.eddy.bio!.startsWith(description.slice(0, -1))).toBe(true)
    expect(headTags).not.toContain('noindex')
    const schemas = jsonLd(headTags)
    expect(schemas.map((s) => s['@type'])).toEqual(['ProfilePage', 'BreadcrumbList'])
    expect(schemas[0].mainEntity).toEqual({
      '@type': 'Person',
      name: 'Eddy',
      url: 'https://giras.pro/blog/autor/eddy',
      description: BLOG_AUTHORS.eddy.bio,
    })
    expect(schemas[1].itemListElement.map((i: { item: string }) => i.item)).toEqual([
      'https://giras.pro/',
      'https://giras.pro/blog',
      'https://giras.pro/blog/autor/eddy',
    ])
  })

  it('sin artículos publicados: estado vacío con enlace al blog y noindex', async () => {
    const { wrapper, headTags } = await mountAuthor()
    expect(wrapper.find('[data-testid="blog-author-empty"]').text()).toContain(
      'Eddy todavía no ha publicado ningún artículo.'
    )
    expect(wrapper.find('[data-testid="blog-author-empty"] a').attributes('href')).toBe('/blog')
    expect(wrapper.find('[data-testid="blog-author-card"]').exists()).toBe(false)
    expect(headTags).toContain('<meta name="robots" content="noindex, nofollow">')
  })

  it('en inglés: textos de la interfaz traducidos y aviso de idioma', async () => {
    state.override = eddyPosts()
    const { wrapper } = await mountAuthor('en')
    expect(wrapper.find('h2').text()).toBe('Articles by Eddy')
    expect(wrapper.find('[data-testid="blog-language-note"]').exists()).toBe(true)
  })
})
