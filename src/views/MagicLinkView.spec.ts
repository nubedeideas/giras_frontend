import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse, mockFetch } from '@/test/http'
import { useAuthStore } from '@/stores/auth'
import MagicLinkView from './MagicLinkView.vue'
import { POST_LOGIN_REDIRECT_KEY, savePostLoginRedirect } from '@/utils/postLoginRedirect'

async function mountAt(query: Record<string, string>) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/auth/magic-link', component: MagicLinkView },
      { path: '/:pathMatch(.*)*', component: { template: '<div />' } },
    ],
  })
  await router.push({ path: '/auth/magic-link', query })
  await router.isReady()
  const w = mount({ template: '<RouterView />' }, { global: { plugins: [router, i18n] } })
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
})

afterEach(() => {
  i18n.global.locale.value = 'es'
  vi.unstubAllGlobals()
})

describe('MagicLinkView', () => {
  it('sin token: error traducido (EN)', async () => {
    const w = await mountAt({})
    expect(w.text()).toContain('Invalid link')
    expect(w.text()).toContain('the access token is missing')
    expect(w.text()).toContain('Go to sign in')
  })

  it('token caducado: texto i18n, no el mensaje en español del backend (EN)', async () => {
    mockFetch(jsonResponse({ error: 'Token expirado o ya usado' }, 400))
    const w = await mountAt({ token: 'abc' })
    expect(w.text()).toContain('This sign-in link is invalid or has expired.')
    expect(w.text()).not.toContain('Token expirado')
  })

  it('enlace caducado o usado: sugiere el código y enlaza a /login (ES)', async () => {
    i18n.global.locale.value = 'es'
    mockFetch(jsonResponse({ error: 'Token expirado o ya usado' }, 400))
    const w = await mountAt({ token: 'abc' })
    expect(w.get('[data-test="use-code-hint"]').text()).toBe(
      'Si tienes el código del email, puedes escribirlo en la pantalla de acceso.'
    )
    const link = w.get('[data-test="back-to-login"]')
    expect(link.text()).toBe('Ir a la pantalla de acceso')
    expect(link.attributes('href')).toBe('/login')
    await link.trigger('click')
    await flushPromises()
    expect(w.vm.$router.currentRoute.value.path).toBe('/login')
  })

  it('token válido con vuelta guardada: va al enlace de acción del TM, no a /home', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    try {
      const back = `/tours/acciones/${'m'.repeat(32)}`
      savePostLoginRedirect(back)
      vi.spyOn(useAuthStore(), 'verifyMagicLink').mockResolvedValue()
      const w = await mountAt({ token: 'abc' })
      expect(localStorage.getItem(POST_LOGIN_REDIRECT_KEY)).toBeNull()
      vi.advanceTimersByTime(1500)
      await flushPromises()
      expect(w.vm.$router.currentRoute.value.path).toBe(back)
    } finally {
      vi.useRealTimers()
    }
  })
})
