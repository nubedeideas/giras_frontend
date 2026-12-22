import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import LandingHeader from './header.vue'

function makeRouter() {
  const Empty = { template: '<div />' }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Empty },
      { path: '/login', component: Empty },
      { path: '/soporte', component: Empty },
      { path: '/tour-managers', component: Empty },
      { path: '/funcionalidades', component: Empty },
    ],
  })
}

async function mountHeader(path = '/') {
  const router = makeRouter()
  await router.push(path)
  await router.isReady()
  return mount(LandingHeader, { global: { plugins: [i18n, router] } })
}

describe('landing header', () => {
  afterEach(() => {
    i18n.global.locale.value = 'es'
  })

  it('muestra «Planes» enlazando a la sección de precios de la portada', async () => {
    i18n.global.locale.value = 'es'
    const wrapper = await mountHeader('/soporte')
    const plans = wrapper.findAll('a').find((a) => a.text() === 'Planes')
    expect(plans).toBeDefined()
    expect(plans!.attributes('href')).toMatch(/\/#precios$/)
  })

  it('muestra «Entrar» enlazando a /login', async () => {
    i18n.global.locale.value = 'es'
    const wrapper = await mountHeader()
    const login = wrapper.findAll('a').find((a) => a.text() === 'Entrar')
    expect(login).toBeDefined()
    expect(login!.attributes('href')).toBe('/login')
  })

  it('enlaza a la landing de tour managers', async () => {
    i18n.global.locale.value = 'es'
    const wrapper = await mountHeader()
    const tm = wrapper.findAll('a').find((a) => a.text() === 'Tour managers')
    expect(tm).toBeDefined()
    expect(tm!.attributes('href')).toBe('/tour-managers')
  })

  it('enlaza a /funcionalidades desde sm (en móvil va en el pie)', async () => {
    i18n.global.locale.value = 'es'
    const wrapper = await mountHeader()
    const features = wrapper.findAll('a').find((a) => a.text() === 'Funcionalidades')
    expect(features).toBeDefined()
    expect(features!.attributes('href')).toBe('/funcionalidades')
    expect(features!.classes()).toEqual(
      expect.arrayContaining(['hidden', 'sm:inline-flex', 'min-h-[44px]', 'lg:min-h-0'])
    )
  })

  it('«Tour managers» solo desde md, y todos los enlaces con 44 px por debajo de lg', async () => {
    i18n.global.locale.value = 'es'
    const wrapper = await mountHeader()
    const links = wrapper.findAll('a')
    const tm = links.find((a) => a.text() === 'Tour managers')!
    expect(tm.classes()).toEqual(expect.arrayContaining(['hidden', 'md:inline-flex']))
    for (const a of links.filter((l) => l.text() !== ''))
      expect(a.classes(), a.text()).toEqual(expect.arrayContaining(['min-h-[44px]', 'lg:min-h-0']))
  })

  it('mantiene la bandera del selector de idioma', async () => {
    i18n.global.locale.value = 'en'
    const wrapper = await mountHeader()
    expect(wrapper.find('.fi.fi-gb').exists()).toBe(true)
    expect(wrapper.text()).toContain('Plans')
    expect(wrapper.text()).toContain('Sign in')
  })
})
