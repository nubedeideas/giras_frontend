import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { defineComponent, h } from 'vue'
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
      global: { plugins: [router], stubs: { ClientOnly: true, ConsentBanner: true } },
    })
    expect(document.documentElement.classList.contains('spa-boot')).toBe(false)
    expect(document.documentElement.classList.contains('spa-boot-dark')).toBe(false)
  })
})
