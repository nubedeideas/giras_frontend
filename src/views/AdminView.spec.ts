import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createHead } from '@unhead/vue/client'
import i18n from '@/i18n'
import AdminView from './AdminView.vue'

const CostsStub = defineComponent({
  name: 'CostsTab',
  props: {
    tour: { type: String, default: null },
    openDiscrepancies: { type: Boolean, default: false },
  },
  emits: ['clearTour'],
  template:
    '<div data-test="tab-costs" :data-tour="tour" :data-open="String(openDiscrepancies)" />',
})

const TAB_STUBS = {
  ToursTab: { template: '<div data-test="tab-tours" />' },
  UsersTab: { template: '<div data-test="tab-users" />' },
  BillingTab: { template: '<div data-test="tab-payments" />' },
  PaymentProvidersTab: { template: '<div data-test="tab-providers" />' },
  PlansTab: { template: '<div data-test="tab-plans" />' },
  CustomPoolsTab: { template: '<div data-test="tab-pools" />' },
  UsageTab: { template: '<div data-test="tab-usage" />' },
  AllowlistTab: { template: '<div data-test="tab-allowlist" />' },
  CostsTab: CostsStub,
}

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin', component: AdminView },
      { path: '/home', component: { template: '<div />' } },
      { path: '/login', component: { template: '<div />' } },
    ],
  })
  await router.push(path)
  await router.isReady()
  const w = mount(AdminView, {
    global: { plugins: [i18n, router, createHead()], stubs: TAB_STUBS },
  })
  await flushPromises()
  return { w, router }
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

describe('AdminView', () => {
  it('shell de la app: marco .app-frame, sidebar night y barra móvil', async () => {
    const { w } = await mountAt('/admin')
    expect(w.get('[data-testid="admin-frame"]').classes()).toContain('app-frame')
    const sidebar = w.get('[data-testid="admin-sidebar"]')
    expect(sidebar.classes()).toEqual(expect.arrayContaining(['sidebar-dark', 'w-60', 'lg:flex']))
    expect(sidebar.get('[data-testid="admin-nav-group-business"]').text()).toBe('Negocio')
    expect(sidebar.get('[data-testid="admin-nav-group-settings"]').text()).toBe('Configuración')
    expect(sidebar.text()).toContain('Volver a la app')
    expect(w.get('[data-testid="admin-mobile-bar"]').classes()).toContain('sidebar-dark')
  })

  it('sin ?tab= abre «Giras activas», marcada como activa en lima', async () => {
    const { w } = await mountAt('/admin')
    expect(w.find('[data-test="tab-tours"]').exists()).toBe(true)
    const item = w.get('[data-testid="admin-nav-tours"]')
    expect(item.attributes('aria-current')).toBe('page')
    expect(item.classes()).toEqual(expect.arrayContaining(['bg-acid', 'text-night']))
    const other = w.get('[data-testid="admin-nav-plans"]')
    expect(other.attributes('aria-current')).toBeUndefined()
    expect(other.classes()).not.toContain('bg-acid')
  })

  it('?tab=subscriptions redirige a tours conservando el resto de la query', async () => {
    const { w, router } = await mountAt('/admin?tab=subscriptions&x=1')
    expect(router.currentRoute.value.query).toEqual({ tab: 'tours', x: '1' })
    expect(w.find('[data-test="tab-tours"]').exists()).toBe(true)
  })

  it('?tab=billing redirige a payments y abre Facturación', async () => {
    const { w, router } = await mountAt('/admin?tab=billing&search=a')
    expect(router.currentRoute.value.query).toEqual({ tab: 'payments', search: 'a' })
    expect(w.find('[data-test="tab-payments"]').exists()).toBe(true)
  })

  it('pestaña desconocida → tours, sin tocar la URL', async () => {
    const { w, router } = await mountAt('/admin?tab=nope')
    expect(w.find('[data-test="tab-tours"]').exists()).toBe(true)
    expect(router.currentRoute.value.query.tab).toBe('nope')
  })

  it('?tab=payments&search=x abre Facturación con la búsqueda en la URL', async () => {
    const { w, router } = await mountAt('/admin?tab=payments&search=tm%40x.es')
    expect(w.find('[data-test="tab-payments"]').exists()).toBe(true)
    expect(router.currentRoute.value.query.search).toBe('tm@x.es')
    expect(w.get('[data-testid="admin-nav-payments"]').text()).toBe('Facturación')
  })

  it('?tab=costs&tour=u abre Costes filtrado y con las discrepancias desplegadas', async () => {
    const { w } = await mountAt('/admin?tab=costs&tour=u')
    const costs = w.get('[data-test="tab-costs"]')
    expect(costs.attributes('data-tour')).toBe('u')
    expect(costs.attributes('data-open')).toBe('true')
  })

  it('?tab=costs&section=discrepancies (aviso del inbox) despliega las discrepancias', async () => {
    const { w } = await mountAt('/admin?tab=costs&section=discrepancies')
    expect(w.get('[data-test="tab-costs"]').attributes('data-open')).toBe('true')
    const { w: plain } = await mountAt('/admin?tab=costs')
    expect(plain.get('[data-test="tab-costs"]').attributes('data-open')).toBe('false')
  })

  it('quitar el filtro de gira deja Costes con las discrepancias abiertas', async () => {
    const { w, router } = await mountAt('/admin?tab=costs&tour=u')
    w.getComponent(CostsStub).vm.$emit('clearTour')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'costs', section: 'discrepancies' })
  })

  it('quitar el filtro de gira conserva el periodo de Costes (month o from/to)', async () => {
    const { w, router } = await mountAt('/admin?tab=costs&tour=u&from=2026-11-16&to=2026-12-15')
    w.getComponent(CostsStub).vm.$emit('clearTour')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({
      tab: 'costs',
      section: 'discrepancies',
      from: '2026-11-16',
      to: '2026-12-15',
    })

    const month = await mountAt('/admin?tab=costs&tour=u&month=2026-10')
    month.w.getComponent(CostsStub).vm.$emit('clearTour')
    await flushPromises()
    expect(month.router.currentRoute.value.query).toEqual({
      tab: 'costs',
      section: 'discrepancies',
      month: '2026-10',
    })
  })

  it('?tab=usage&user=u&tour=t abre Logs de uso conservando la preselección', async () => {
    const { w, router } = await mountAt('/admin?tab=usage&user=u&tour=t')
    expect(w.find('[data-test="tab-usage"]').exists()).toBe(true)
    expect(router.currentRoute.value.query).toEqual({ tab: 'usage', user: 'u', tour: 't' })
    expect(w.get('[data-testid="admin-nav-usage"]').text()).toBe('Logs de uso')
  })

  it('la sidebar cambia de pestaña con replace', async () => {
    const { w, router } = await mountAt('/admin?tab=tours')
    await w.get('[data-testid="admin-nav-providers"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'providers' })
    expect(w.find('[data-test="tab-providers"]').exists()).toBe(true)
    expect(w.text()).toContain('Procesadores')
  })

  it('la barra móvil también cambia de pestaña', async () => {
    const { w, router } = await mountAt('/admin')
    await w.get('[data-testid="admin-mobile-nav-allowlist"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('allowlist')
    expect(w.find('[data-test="tab-allowlist"]').exists()).toBe(true)
  })

  it('?tab=users&user=u abre Usuarios en el grupo Negocio, tras Giras activas', async () => {
    const { w, router } = await mountAt('/admin?tab=users&user=u')
    expect(w.find('[data-test="tab-users"]').exists()).toBe(true)
    expect(router.currentRoute.value.query).toEqual({ tab: 'users', user: 'u' })
    const business = w.get('[data-testid="admin-sidebar"]')
    const item = business.get('[data-testid="admin-nav-users"]')
    expect(item.text()).toBe('Usuarios')
    expect(item.attributes('aria-current')).toBe('page')
    const order = business.findAll('[data-testid^="admin-nav-"]').map((n) => n.attributes('data-testid'))
    expect(order.indexOf('admin-nav-users')).toBe(order.indexOf('admin-nav-tours') + 1)
  })

  it('?tab=tours&tour=t abre Giras activas sin tocar la query; ?tour= solo llega a Costes con tab=costs', async () => {
    const { w, router } = await mountAt('/admin?tab=tours&tour=t')
    expect(w.find('[data-test="tab-tours"]').exists()).toBe(true)
    expect(router.currentRoute.value.query).toEqual({ tab: 'tours', tour: 't' })

    // Al pasar a Costes con la sidebar, la query se limpia y Costes no hereda la gira.
    await w.get('[data-testid="admin-nav-costs"]').trigger('click')
    await flushPromises()
    const costs = w.get('[data-test="tab-costs"]')
    expect(costs.attributes('data-tour')).toBeUndefined()
    expect(costs.attributes('data-open')).toBe('false')
  })
})
