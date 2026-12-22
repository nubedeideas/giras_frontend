import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import LandingFooter from './footer.vue'

// `virtual:blog/routes` sale de los fixtures (dos artículos publicados); `override` simula un blog
// sin artículos.
const state = vi.hoisted(() => ({ override: null as Record<string, unknown> | null }))
vi.mock('virtual:blog/routes', async (importOriginal) => {
  const real = await importOriginal<{ postLoaders: Record<string, unknown> }>()
  return {
    get postLoaders() {
      return state.override ?? real.postLoaders
    },
  }
})

function mountFooter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }],
  })
  return mount(LandingFooter, { global: { plugins: [i18n, router] } })
}

afterEach(() => {
  state.override = null
})

describe('footer de la landing', () => {
  it('con artículos publicados enlaza al blog, delante de Soporte', () => {
    const hrefs = mountFooter()
      .findAll('a')
      .map((a) => a.attributes('href'))
    expect(hrefs).toContain('/blog')
    expect(hrefs.indexOf('/blog')).toBe(hrefs.indexOf('/soporte') - 1)
  })

  it('enlaza a la landing de tour managers', () => {
    const tm = mountFooter()
      .findAll('a')
      .find((a) => a.attributes('href') === '/tour-managers')
    expect(tm?.text()).toBe('Tour managers')
  })

  it('sin artículos no muestra «Blog»', () => {
    state.override = {}
    const hrefs = mountFooter()
      .findAll('a')
      .map((a) => a.attributes('href'))
    expect(hrefs).not.toContain('/blog')
    expect(hrefs).toContain('/soporte')
  })
})
