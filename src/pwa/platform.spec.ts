import { describe, expect, it } from 'vitest'
import { isIos, isStandalone, pushSupported } from './platform'

function win(opts: { standaloneMedia?: boolean; navStandalone?: boolean; push?: boolean } = {}) {
  const navigator: Record<string, unknown> = { standalone: opts.navStandalone }
  if (opts.push) navigator.serviceWorker = {}
  const w: Record<string, unknown> = {
    navigator,
    matchMedia: (q: string) => ({
      matches: q === '(display-mode: standalone)' && !!opts.standaloneMedia,
    }),
  }
  if (opts.push) {
    w.PushManager = function PushManager() {}
    w.Notification = function Notification() {}
  }
  return w as unknown as Window
}

const nav = (userAgent: string, platform = '', maxTouchPoints = 0) =>
  ({ userAgent, platform, maxTouchPoints }) as unknown as Navigator

describe('platform', () => {
  it('isStandalone: display-mode standalone o navigator.standalone de iOS', () => {
    expect(isStandalone(win())).toBe(false)
    expect(isStandalone(win({ standaloneMedia: true }))).toBe(true)
    expect(isStandalone(win({ navStandalone: true }))).toBe(true)
  })

  it('isIos: iPhone, iPad y el iPad que se presenta como Mac táctil', () => {
    expect(isIos(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X)'))).toBe(true)
    expect(isIos(nav('Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)'))).toBe(true)
    expect(isIos(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5))).toBe(true)
    expect(isIos(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0))).toBe(false)
    expect(isIos(nav('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 'Linux armv8l', 5))).toBe(false)
  })

  it('pushSupported: necesita serviceWorker, PushManager y Notification', () => {
    expect(pushSupported(win({ push: true }))).toBe(true)
    expect(pushSupported(win())).toBe(false)
  })
})
