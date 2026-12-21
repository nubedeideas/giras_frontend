import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { useAuthStore, type AuthUser } from '@/stores/auth'
import { stubMatchMedia } from '@/test/reminders'
import DashboardHeader from './DashboardHeader.vue'

const USER: AuthUser = {
  uuid: 'u1',
  email: 'oscar@example.com',
  first_name: 'Ana',
  last_name: 'Pérez',
  full_name: 'Ana Pérez',
  phone_number: null,
  avatar: null,
  bio: '',
  timezone: 'Europe/Madrid',
  language: 'es',
  google_id: null,
  telegram_id: null,
  is_verified: true,
  is_active: true,
  is_staff: false,
  is_superuser: false,
}

const stubs = {
  InboxBell: { template: '<button data-test="inbox-bell-stub" />' },
  InboxPanel: { template: '<div />' },
  TourMenuPanel: {
    name: 'TourMenuPanel',
    props: ['show', 'anchor', 'mobile', 'align'],
    template: '<div data-test="tour-menu-stub" />',
  },
  CreateTourModal: {
    name: 'CreateTourModal',
    props: ['show'],
    template: '<div data-test="create-tour-stub" />',
  },
}

async function mountHeader({ demo = false, path = '/home', superuser = false } = {}) {
  const auth = useAuthStore()
  auth.user = { ...USER, is_superuser: superuser }
  auth.isDemoMode = demo
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/home', name: 'home', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/admin', name: 'admin', component: { template: '<div />' } },
      { path: '/tour/import/:jobUuid', name: 'tour-import', component: { template: '<div />' } },
    ],
  })
  await router.push(path)
  await router.isReady()
  const w = mount(DashboardHeader, { global: { plugins: [i18n, router], stubs } })
  return { w, router }
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('DashboardHeader', () => {
  it('no pinta nombre ni email del usuario como texto', async () => {
    const { w } = await mountHeader()
    expect(w.text()).not.toContain(USER.email)
    expect(w.text()).not.toContain(USER.full_name)
    expect(w.find('[data-test="header-avatar"]').text()).toBe('AP')
  })

  it('sin nombre, el avatar usa la inicial del email', async () => {
    const { w } = await mountHeader()
    useAuthStore().user = { ...USER, first_name: '', last_name: '', full_name: '' }
    await w.vm.$nextTick()
    expect(w.find('[data-test="header-avatar"]').text()).toBe('O')
  })

  it('el avatar abre Ajustes en la pestaña general', async () => {
    const { w, router } = await mountHeader()
    const avatar = w.find('[data-test="header-avatar"]')
    expect(avatar.attributes('aria-label')).toBe('Abrir ajustes')
    expect(avatar.attributes('title')).toBe(USER.full_name)
    await avatar.trigger('click')
    await new Promise((r) => setTimeout(r))
    expect(router.currentRoute.value.fullPath).toBe('/settings?tab=general')
  })

  it('InboxBell presente fuera de demo y ausente en demo', async () => {
    expect((await mountHeader()).w.find('[data-test="inbox-bell-stub"]').exists()).toBe(true)
    setActivePinia(createPinia())
    expect((await mountHeader({ demo: true })).w.find('[data-test="inbox-bell-stub"]').exists()).toBe(
      false
    )
  })

  it('el selector de gira abre TourMenuPanel alineado a la derecha', async () => {
    const { w } = await mountHeader()
    const panel = () => w.findComponent({ name: 'TourMenuPanel' })
    expect(panel().props('show')).toBe(false)
    expect(panel().props('align')).toBe('end')
    expect(panel().props('mobile')).toBe(false)
    await w.find('[data-test="tour-select"]').trigger('click')
    expect(panel().props('show')).toBe(true)
    expect(panel().props('anchor')).toMatchObject({ width: expect.any(Number) })
  })

  it('en la revisión de una importación el título es importer.title', async () => {
    const { w } = await mountHeader({ path: '/tour/import/J1' })
    expect(w.text()).toContain('Revisar importación')
  })

  it('en móvil pasa mobile al panel', async () => {
    stubMatchMedia(true)
    const { w } = await mountHeader()
    expect(w.findComponent({ name: 'TourMenuPanel' }).props('mobile')).toBe(true)
  })
})

describe('DashboardHeader: «+ Nueva gira» abre CreateTourModal', () => {
  it('el create del panel cierra el panel y abre el modal; close lo cierra', async () => {
    const { w } = await mountHeader()
    const modal = () => w.findComponent({ name: 'CreateTourModal' })
    expect(modal().props('show')).toBe(false)
    await w.get('[data-test="tour-select"]').trigger('click')
    expect(w.findComponent({ name: 'TourMenuPanel' }).props('show')).toBe(true)
    w.findComponent({ name: 'TourMenuPanel' }).vm.$emit('create')
    await w.vm.$nextTick()
    expect(w.findComponent({ name: 'TourMenuPanel' }).props('show')).toBe(false)
    expect(modal().props('show')).toBe(true)
    modal().vm.$emit('close')
    await w.vm.$nextTick()
    expect(modal().props('show')).toBe(false)
  })
})

describe('DashboardHeader: aviso del cartel tras crear', () => {
  it('created con posterFailed muestra el aviso i18n y se puede cerrar', async () => {
    const { w } = await mountHeader()
    const modal = w.findComponent({ name: 'CreateTourModal' })
    modal.vm.$emit('created', {}, false)
    await w.vm.$nextTick()
    expect(w.find('[data-test="tour-poster-warning"]').exists()).toBe(false)
    modal.vm.$emit('created', {}, true)
    await w.vm.$nextTick()
    expect(w.get('[data-test="tour-poster-warning"]').text()).toContain(
      'La gira se ha creado, pero no se ha podido subir el cartel. Puedes subirlo desde Mi Gira.'
    )
    await w.get('[data-test="tour-poster-warning-close"]').trigger('click')
    expect(w.find('[data-test="tour-poster-warning"]').exists()).toBe(false)
  })
})

describe('DashboardHeader: móvil', () => {
  it('el nombre de la sección queda solo para lectores de pantalla en móvil', async () => {
    stubMatchMedia(true)
    const { w } = await mountHeader({ path: '/settings' })
    const h1 = w.get('[data-test="header-title"]')
    expect(h1.text()).toBe('Configuración')
    // sr-only por debajo de lg; en escritorio (lg) vuelve a verse con elipsis
    expect(h1.classes()).toEqual(
      expect.arrayContaining(['sr-only', 'lg:not-sr-only', 'lg:truncate'])
    )
    expect(h1.classes()).not.toContain('truncate')
  })

  it('Panel Admin: botón solo para superusuarios y solo en móvil, a /admin', async () => {
    expect((await mountHeader()).w.find('[data-test="header-admin"]').exists()).toBe(false)
    setActivePinia(createPinia())
    const { w } = await mountHeader({ superuser: true })
    const link = w.get('[data-test="header-admin"]')
    expect(link.attributes('href')).toBe('/admin')
    expect(link.attributes('aria-label')).toBe('Abrir el Panel Admin')
    expect(link.classes()).toEqual(expect.arrayContaining(['lg:hidden', 'w-11', 'h-11']))
  })
})

describe('DashboardHeader › Recargar (PWA)', () => {
  function stubDisplayMode(standalone: boolean) {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: standalone && query === '(display-mode: standalone)',
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))
    )
  }

  it('solo aparece con la app instalada (standalone)', async () => {
    stubDisplayMode(false)
    expect((await mountHeader()).w.find('[data-test="header-reload"]').exists()).toBe(false)

    setActivePinia(createPinia())
    stubDisplayMode(true)
    const { w } = await mountHeader()
    const btn = w.find('[data-test="header-reload"]')
    expect(btn.exists()).toBe(true)
    expect(btn.attributes('aria-label')).toBe('Recargar')
    expect(btn.classes()).toContain('lg:hidden')
    expect(btn.classes()).toContain('w-11')
  })

  it('recarga la página al pulsarlo', async () => {
    stubDisplayMode(true)
    const original = window.location
    const reload = vi.fn()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload } })
    try {
      const { w } = await mountHeader()
      await w.find('[data-test="header-reload"]').trigger('click')
      expect(reload).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }
  })
})
