import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { defineComponent, h, type SetupContext } from 'vue'
import { createHead } from '@unhead/vue/client'
import App from './App.vue'

afterEach(() => {
  document.documentElement.classList.remove('spa-boot', 'spa-boot-dark')
})

describe('App', () => {
  it('al montar quita spa-boot y spa-boot-dark del <html>', async () => {
    document.documentElement.classList.add('spa-boot', 'spa-boot-dark')
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/login', component: defineComponent({ render: () => h('p', 'login') }) }],
    })
    router.push('/login')
    await router.isReady()
    // ClientOnly lo registra vite-ssg; en el test basta un stub.
    mount(App, {
      global: {
        plugins: [router, createHead()],
        stubs: { ClientOnly: true, ConsentBanner: true },
      },
    })
    expect(document.documentElement.classList.contains('spa-boot')).toBe(false)
    expect(document.documentElement.classList.contains('spa-boot-dark')).toBe(false)
  })

  it.each([
    ['/login', {}, true],
    ['/crew/x', { crew: true }, false],
    ['/tours/acciones/x', { tokenLink: true }, false],
  ])('ConsentBanner en %s: %s', async (path, meta, shown) => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path, component: { render: () => h('p', 'vista') }, meta }],
    })
    router.push(path)
    await router.isReady()
    const ClientOnly = {
      setup: (_: unknown, { slots }: SetupContext) => () => slots.default?.(),
    }
    const ConsentBanner = { name: 'ConsentBanner', render: () => h('aside') }
    const w = mount(App, {
      global: { plugins: [router, createHead()], stubs: { ClientOnly, ConsentBanner } },
    })
    expect(w.findComponent({ name: 'ConsentBanner' }).exists()).toBe(shown)
  })
})
