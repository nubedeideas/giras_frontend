import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { makeMeta } from '@/test/blogFixtures'
import { blogPostRoutes } from './routes'

vi.mock('@/views/BlogPostView.vue', () => ({
  default: defineComponent({
    name: 'BlogPostView',
    props: { post: { type: Object, required: true } },
    setup: (props) => () => h('p', { class: 'stub' }, (props.post as { html: string }).html),
  }),
}))

const post = (slug: string) => ({ meta: makeMeta({ slug }), html: `<p>${slug}</p>` })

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
