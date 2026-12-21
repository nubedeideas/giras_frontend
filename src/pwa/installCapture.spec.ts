import { describe, expect, it, vi } from 'vitest'
import { INSTALL_PROMPT_EVENT, installCapture } from './installCapture'

function fakeWindow() {
  const target = new EventTarget() as EventTarget & Partial<Window>
  return target as unknown as Window
}

describe('installCapture', () => {
  it('beforeinstallprompt: preventDefault y guarda el evento en window', () => {
    const win = fakeWindow()
    installCapture(win)
    const notified = vi.fn()
    win.addEventListener(INSTALL_PROMPT_EVENT, notified)
    const event = new Event('beforeinstallprompt', { cancelable: true })
    win.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(win.__gsInstallPrompt).toBe(event)
    expect(notified).toHaveBeenCalledTimes(1)
  })

  it('appinstalled: marca la instalación, suelta el evento y avisa a GTM', () => {
    const win = fakeWindow()
    installCapture(win)
    win.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }))
    win.dispatchEvent(new Event('appinstalled'))
    expect(win.__gsInstalled).toBe(true)
    expect(win.__gsInstallPrompt).toBeNull()
    expect(win.dataLayer).toEqual([{ event: 'pwa_install' }])
  })
})
