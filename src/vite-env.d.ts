/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/vanillajs" />

interface ImportMetaEnv {
  readonly VITE_SPOTIFY_CLIENT_ID: string
  readonly VITE_SPOTIFY_CLIENT_SECRET: string
  readonly VITE_GOOGLE_CLIENT_ID: string
  readonly VITE_API_URL: string
  /** Clave de API del navegador para Google Picker (F4). Vacía → "Vincular Google Sheets" oculto. */
  readonly VITE_GOOGLE_PICKER_API_KEY?: string
  /** Número del proyecto de Google Cloud del cliente OAuth (`setAppId` del Picker, F4). */
  readonly VITE_GOOGLE_CLOUD_APP_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

interface Window {
  dataLayer: unknown[]
  gtag: (...args: unknown[]) => void
  /** Evento `beforeinstallprompt` capturado por `pwa/installCapture.ts` (spec PWA §4.3). */
  __gsInstallPrompt?: BeforeInstallPromptEvent | null
  /** `appinstalled` ya llegó en esta carga. */
  __gsInstalled?: boolean
}

/** Chrome/Edge/Android: no está en lib.dom. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

interface Navigator {
  /** Safari de iOS: `true` con la web abierta desde la pantalla de inicio. */
  readonly standalone?: boolean
}
