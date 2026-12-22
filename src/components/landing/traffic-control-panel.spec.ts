import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import TrafficControlPanel from './traffic-control-panel.vue'

// El HTML prerenderizado lleva el hueco «--:--:--» (LandingSeo.ssr.spec); al montar, la hora real.
describe('panel «Avisos de hoy»', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 22, 21, 5, 9))
  })
  afterEach(() => {
    vi.useRealTimers()
    i18n.global.locale.value = 'es'
  })

  const clock = (w: ReturnType<typeof mount>) => w.get('[data-testid="traffic-clock"]').text()

  it.each(['es', 'en'] as const)('al montar pinta la hora en 24 h (%s) y avanza', async (lang) => {
    i18n.global.locale.value = lang
    const wrapper = mount(TrafficControlPanel, { global: { plugins: [i18n] } })
    await nextTick()
    expect(clock(wrapper)).toBe('21:05:09')
    await vi.advanceTimersByTimeAsync(1000)
    expect(clock(wrapper)).toBe('21:05:10')
    wrapper.unmount()
  })
})
