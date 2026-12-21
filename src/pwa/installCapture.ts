// Único código de la PWA en el chunk de entrada (spec 2026-12-21-pwa-spec §4.3, ≤ 400 B br): el
// navegador lanza `beforeinstallprompt` una sola vez y muy pronto, antes de que el TM llegue a
// Ajustes, así que se captura aquí y `composables/useInstallPrompt.ts` lo recoge de `window`.
// No importa nada (ni analytics): el entry no puede crecer.

/** Aviso a `useInstallPrompt` de que el evento ya está en `window.__gsInstallPrompt`. */
export const INSTALL_PROMPT_EVENT = 'gs:installprompt'

export function installCapture(win: Window = window) {
  win.addEventListener('beforeinstallprompt', (e) => {
    // Sin la mini barra de Chrome: el TM instala desde Ajustes › App en este dispositivo.
    e.preventDefault()
    win.__gsInstallPrompt = e as BeforeInstallPromptEvent
    win.dispatchEvent(new Event(INSTALL_PROMPT_EVENT))
  })
  win.addEventListener('appinstalled', () => {
    win.__gsInstalled = true
    win.__gsInstallPrompt = null
    win.dispatchEvent(new Event(INSTALL_PROMPT_EVENT))
    ;(win.dataLayer = win.dataLayer || []).push({ event: 'pwa_install' })
  })
}
