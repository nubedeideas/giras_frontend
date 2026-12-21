import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import {
  markNeedRefresh,
  resetPwaUpdateForTests,
  setPwaRegistration,
} from '@/composables/usePwaUpdate'
import PwaUpdateBanner from './PwaUpdateBanner.vue'
import DeviceAppCard from './DeviceAppCard.vue'

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15'
const FIREFOX_UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'

function stubPlatform({ ua = FIREFOX_UA, standalone = false } = {}) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => ({ matches: standalone && q === '(display-mode: standalone)' }))
  )
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  useAuthStore().isLoggedIn = true
  resetPwaUpdateForTests()
  window.__gsInstallPrompt = null
  window.__gsInstalled = false
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
  window.__gsInstallPrompt = null
})

describe('PwaUpdateBanner', () => {
  it('solo se ve con una versión nueva esperando y «Actualizar» manda SKIP_WAITING', async () => {
    const w = mount(PwaUpdateBanner, { global: { plugins: [i18n] } })
    expect(w.find('[data-test="pwa-update-banner"]').exists()).toBe(false)
    const postMessage = vi.fn()
    setPwaRegistration({ waiting: { postMessage } } as unknown as ServiceWorkerRegistration)
    markNeedRefresh()
    await w.vm.$nextTick()
    const banner = w.find('[data-test="pwa-update-banner"]')
    expect(banner.text()).toContain('Hay una versión nueva de Giras.')
    expect(banner.classes()).toContain('sidebar-dark')
    const original = window.location
    const reload = vi.fn()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload } })
    try {
      await w.find('[data-test="pwa-update-action"]').trigger('click')
      expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
      // Sin navigator.serviceWorker en jsdom no hay controllerchange que esperar: recarga ya.
      await new Promise((r) => setTimeout(r))
      expect(reload).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }
  })
})

describe('DeviceAppCard', () => {
  const mountCard = () =>
    mount(DeviceAppCard, { attachTo: document.body, global: { plugins: [i18n] } })

  it('standalone: «Ya usas Giras como app»', async () => {
    stubPlatform({ standalone: true })
    const w = mountCard()
    await w.vm.$nextTick()
    expect(w.find('[data-test="device-app-installed"]').text()).toBe('Ya usas Giras como app.')
    w.unmount()
  })

  it('con el evento capturado: «Instalar Giras» lanza el diálogo nativo', async () => {
    stubPlatform()
    const prompt = vi.fn().mockResolvedValue(undefined)
    window.__gsInstallPrompt = {
      prompt,
      userChoice: Promise.resolve({ outcome: 'dismissed', platform: 'web' }),
    } as unknown as BeforeInstallPromptEvent
    const w = mountCard()
    await w.vm.$nextTick()
    await w.find('[data-test="device-app-install"]').trigger('click')
    expect(prompt).toHaveBeenCalledTimes(1)
    w.unmount()
  })

  it('iPhone en Safari: abre la hoja con los pasos', async () => {
    stubPlatform({ ua: IPHONE_UA })
    const w = mountCard()
    await w.vm.$nextTick()
    await w.find('[data-test="device-app-ios-how"]').trigger('click')
    expect(document.querySelector('[data-test="ios-install-sheet"]')).not.toBeNull()
    w.unmount()
  })

  it('sin ningún caso (Firefox de escritorio) no se pinta', async () => {
    stubPlatform()
    const w = mountCard()
    await w.vm.$nextTick()
    expect(w.find('[data-test="device-app-card"]').exists()).toBe(false)
    w.unmount()
  })
})
