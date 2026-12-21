import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import IosInstallSheet from '@/components/pwa/IosInstallSheet.vue'
import { IOS_HINT_SEEN_KEY, useInstallPrompt } from './useInstallPrompt'

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15'
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0'

function stubPlatform({ ua = ANDROID_UA, standalone = false } = {}) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => ({ matches: standalone && q === '(display-mode: standalone)' }))
  )
}

function fakePromptEvent(outcome: 'accepted' | 'dismissed' = 'accepted') {
  return {
    prompt: vi.fn().mockResolvedValue(undefined),
    userChoice: Promise.resolve({ outcome, platform: 'web' }),
  } as unknown as BeforeInstallPromptEvent
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  useAuthStore().isLoggedIn = true
  window.__gsInstallPrompt = null
  window.__gsInstalled = false
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
  window.__gsInstallPrompt = null
  window.__gsInstalled = false
})

describe('useInstallPrompt', () => {
  it('canPrompt con el evento capturado por installCapture', async () => {
    stubPlatform()
    const event = fakePromptEvent()
    window.__gsInstallPrompt = event
    const api = useInstallPrompt()
    expect(api.canPrompt.value).toBe(true)
    await expect(api.prompt()).resolves.toBe('accepted')
    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(api.canPrompt.value).toBe(false)
    expect(api.installed.value).toBe(true)
    expect(window.__gsInstallPrompt).toBeNull()
  })

  it('sin evento no puede pedir la instalación', async () => {
    stubPlatform()
    const api = useInstallPrompt()
    expect(api.canPrompt.value).toBe(false)
    await expect(api.prompt()).resolves.toBe('unavailable')
  })

  it('el evento que llega después se recoge (gs:installprompt)', async () => {
    stubPlatform()
    const w = mount(
      { template: '<i>{{ api.canPrompt.value }}</i>', setup: () => ({ api: useInstallPrompt() }) },
      { global: { plugins: [i18n] } }
    )
    expect(w.text()).toBe('false')
    window.__gsInstallPrompt = fakePromptEvent()
    window.dispatchEvent(new Event('gs:installprompt'))
    await w.vm.$nextTick()
    expect(w.text()).toBe('true')
    w.unmount()
  })

  it('showIosHint: solo en iOS, sin standalone, con sesión y sin la marca', () => {
    stubPlatform({ ua: IPHONE_UA })
    expect(useInstallPrompt().showIosHint.value).toBe(true)

    stubPlatform({ ua: IPHONE_UA, standalone: true })
    expect(useInstallPrompt().showIosHint.value).toBe(false)

    stubPlatform({ ua: ANDROID_UA })
    expect(useInstallPrompt().showIosHint.value).toBe(false)

    stubPlatform({ ua: IPHONE_UA })
    useAuthStore().isLoggedIn = false
    expect(useInstallPrompt().showIosHint.value).toBe(false)

    useAuthStore().isLoggedIn = true
    localStorage.setItem(IOS_HINT_SEEN_KEY, '1')
    expect(useInstallPrompt().showIosHint.value).toBe(false)
  })
})

describe('IosInstallSheet', () => {
  it('se marca como vista al cerrarla y emite close', async () => {
    stubPlatform({ ua: IPHONE_UA })
    const w = mount(IosInstallSheet, {
      props: { show: true },
      attachTo: document.body,
      global: { plugins: [i18n] },
    })
    await w.vm.$nextTick()
    const sheet = document.querySelector('[data-test="ios-install-sheet"]') as HTMLElement
    expect(sheet).not.toBeNull()
    expect(sheet.getAttribute('role')).toBe('dialog')
    expect(sheet.textContent).toContain('Instala Giras en tu iPhone')
    expect(document.activeElement).toBe(sheet)
    ;(document.querySelector('[data-test="ios-install-dismiss"]') as HTMLElement).click()
    expect(localStorage.getItem(IOS_HINT_SEEN_KEY)).toBe('1')
    expect(w.emitted('close')).toHaveLength(1)
    expect(useInstallPrompt().showIosHint.value).toBe(false)
    w.unmount()
  })

  it('Escape la cierra y también la marca como vista', async () => {
    stubPlatform({ ua: IPHONE_UA })
    const w = mount(IosInstallSheet, {
      props: { show: true },
      attachTo: document.body,
      global: { plugins: [i18n] },
    })
    await w.vm.$nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(w.emitted('close')).toHaveLength(1)
    expect(localStorage.getItem(IOS_HINT_SEEN_KEY)).toBe('1')
    w.unmount()
  })

  it('devuelve el foco al disparador al cerrarse', async () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    const w = mount(IosInstallSheet, {
      props: { show: true },
      attachTo: document.body,
      global: { plugins: [i18n] },
    })
    await w.vm.$nextTick()
    expect(document.activeElement).not.toBe(opener)
    await w.setProps({ show: false })
    expect(document.activeElement).toBe(opener)
    w.unmount()
    opener.remove()
  })
})
