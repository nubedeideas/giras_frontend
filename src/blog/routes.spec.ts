import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { makeMeta } from '@/test/blogFixtures'
import { blogAuthorRoutes, blogPostRoutes } from './routes'

// Objeto de componente sin defineComponent (una sola definición por archivo para eslint).
vi.mock('@/views/BlogAuthorView.vue', () => ({
  default: {
    name: 'BlogAuthorView',
    props: { authorKey: { type: String, required: true } },
    setup: (props: { authorKey: string }) => () => h('p', { class: 'author' }, props.authorKey),
  },
}))

vi.mock('@/views/BlogPostView.vue', () => ({
  default: defineComponent({
    name: 'BlogPostView',
    props: { post: { type: Object, required: true } },
    setup: (props) => () => h('p', { class: 'stub' }, (props.post as { html: string }).html),
  }),
}))

const post = (slug: string) => ({ meta: makeMeta({ slug }), html: `<p>${slug}</p>`, faq: [] })

describe('blogPostRoutes', () => {
  const loaders = {
    'zeta-articulo': vi.fn(async () => ({ default: post('zeta-articulo') })),
    'alfa-articulo': vi.fn(async () => ({ default: post('alfa-articulo') })),
  }
  const routes = blogPostRoutes(loaders)

  it('una ruta pública por slug, ordenadas y con nombre único', () => {
    expect(routes.map((r) => [r.path, r.name])).toEqual([
      ['/blog/alfa-articulo', 'blog-post-alfa-articulo'],
      ['/blog/zeta-articulo', 'blog-post-zeta-articulo'],
    ])
    expect(routes.every((r) => r.meta?.public === true)).toBe(true)
    expect(routes[0].meta?.messages).toEqual(['pages'])
  })

  it('el componente resuelto pinta BlogPostView con el artículo de su loader', async () => {
    const component = await (routes[1].component as () => Promise<object>)()
    expect(loaders['zeta-articulo']).toHaveBeenCalledTimes(1)
    expect(loaders['alfa-articulo']).not.toHaveBeenCalled()
    const wrapper = mount(component)
    expect(wrapper.find('.stub').text()).toBe('<p>zeta-articulo</p>')
  })

  it('sin artículos, sin rutas', () => {
    expect(blogPostRoutes({})).toEqual([])
  })
})

describe('blogAuthorRoutes', () => {
  const routes = blogAuthorRoutes([
    { key: 'zeta', slug: 'zeta' },
    { key: 'eddy', slug: 'eddy' },
  ])

  it('una ruta pública por autor, /blog/autor/<slug>, ordenadas, con la clave como prop', () => {
    expect(routes.map((r) => [r.path, r.name])).toEqual([
      ['/blog/autor/eddy', 'blog-author-eddy'],
      ['/blog/autor/zeta', 'blog-author-zeta'],
    ])
    expect(routes.every((r) => r.meta?.public === true)).toBe(true)
    expect(routes[0].meta?.messages).toEqual(['pages'])
    expect(routes[0].props).toEqual({ authorKey: 'eddy' })
  })

  it('la vista es perezosa y pinta BlogAuthorView', async () => {
    const { default: View } = await (routes[0].component as () => Promise<{ default: object }>)()
    const wrapper = mount(View, { props: { authorKey: 'eddy' } })
    expect(wrapper.find('.author').text()).toBe('eddy')
  })

  it('sin autores con página, sin rutas', () => {
    expect(blogAuthorRoutes([])).toEqual([])
  })
})
