import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { useInboxStore } from '@/stores/inbox'
import { applyAppBadge, useAppBadge } from './useAppBadge'

function fakeNav() {
  return {
    setAppBadge: vi.fn().mockResolvedValue(undefined),
    clearAppBadge: vi.fn().mockResolvedValue(undefined),
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('applyAppBadge', () => {
  it('pone el número y lo limpia con 0', () => {
    const nav = fakeNav()
    applyAppBadge(3, nav as unknown as Navigator)
    expect(nav.setAppBadge).toHaveBeenCalledWith(3)
    applyAppBadge(0, nav as unknown as Navigator)
    expect(nav.clearAppBadge).toHaveBeenCalledTimes(1)
  })

  it('sin la API no falla', () => {
    expect(() => applyAppBadge(3, {} as Navigator)).not.toThrow()
    expect(() => applyAppBadge(0, {} as Navigator)).not.toThrow()
  })

  it('un rechazo de la API (sin permiso) no se propaga', async () => {
    const nav = { setAppBadge: vi.fn().mockRejectedValue(new Error('NotAllowed')) }
    expect(() => applyAppBadge(2, nav as unknown as Navigator)).not.toThrow()
    await Promise.resolve()
  })
})

describe('useAppBadge', () => {
  it('sigue el contador de no leídos del inbox', async () => {
    const nav = fakeNav()
    Object.assign(navigator, nav)
    try {
      const w = mount({ template: '<i />', setup: () => useAppBadge() })
      const inbox = useInboxStore()
      inbox.unreadCount = 3
      await w.vm.$nextTick()
      expect(nav.setAppBadge).toHaveBeenLastCalledWith(3)
      inbox.unreadCount = 0
      await w.vm.$nextTick()
      expect(nav.clearAppBadge).toHaveBeenCalled()
      w.unmount()
    } finally {
      // @ts-expect-error limpieza del stub
      delete navigator.setAppBadge
      // @ts-expect-error limpieza del stub
      delete navigator.clearAppBadge
    }
  })
})
