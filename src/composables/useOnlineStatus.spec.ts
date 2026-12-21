import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import OfflineBanner from '@/components/pwa/OfflineBanner.vue'
import { resetOnlineStatusForTests, useOnlineStatus } from './useOnlineStatus'

beforeEach(() => {
  resetOnlineStatusForTests()
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  window.dispatchEvent(new Event('online'))
})

describe('useOnlineStatus', () => {
  it('reacciona a offline y online', () => {
    const { online } = useOnlineStatus()
    expect(online.value).toBe(true)
    window.dispatchEvent(new Event('offline'))
    expect(online.value).toBe(false)
    window.dispatchEvent(new Event('online'))
    expect(online.value).toBe(true)
  })

  it('arranca con navigator.onLine', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(useOnlineStatus().online.value).toBe(false)
  })
})

describe('OfflineBanner', () => {
  it('se ve sin red y desaparece al volver', async () => {
    const w = mount(OfflineBanner, { global: { plugins: [i18n] } })
    expect(w.find('[data-test="offline-banner"]').exists()).toBe(false)
    window.dispatchEvent(new Event('offline'))
    await w.vm.$nextTick()
    const banner = w.find('[data-test="offline-banner"]')
    expect(banner.exists()).toBe(true)
    expect(banner.attributes('role')).toBe('status')
    expect(banner.attributes('aria-live')).toBe('polite')
    expect(banner.text()).toBe('Sin conexión. Lo que ves puede no estar actualizado.')
    window.dispatchEvent(new Event('online'))
    await w.vm.$nextTick()
    expect(w.find('[data-test="offline-banner"]').exists()).toBe(false)
  })
})
