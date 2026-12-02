import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createHead } from '@unhead/vue/client'
import i18n from '@/i18n'
import AdminView from './AdminView.vue'

const TAB_STUBS = {
  SubscriptionsTab: { template: '<div data-test="tab-subscriptions" />' },
  PaymentsTab: { template: '<div data-test="tab-payments" />' },
  PaymentProvidersTab: { template: '<div data-test="tab-providers" />' },
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

describe('AdminView', () => {
  it('?tab=providers muestra la pestaña «Procesadores»', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/admin', component: AdminView },
        { path: '/home', component: { template: '<div />' } },
      ],
    })
    await router.push('/admin?tab=providers')
    await router.isReady()
    const w = mount(AdminView, { global: { plugins: [i18n, router, createHead()], stubs: TAB_STUBS } })
    await flushPromises()
    expect(w.find('[data-test="tab-providers"]').exists()).toBe(true)
    expect(w.find('[data-test="tab-subscriptions"]').exists()).toBe(false)
    expect(w.text()).toContain('Procesadores')
  })
})
