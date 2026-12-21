/**
 * Distintivos oficiales «Añadir a Apple Wallet» y «Añadir a Google Wallet» (spec W5 §4.2).
 *
 * Los SVG de `public/wallet-badges/` son los archivos de los paquetes oficiales, sin modificar:
 * nunca se dibujan ni se editan. Actualizar uno = sustituir el archivo y cambiar su `sha256` y el
 * `downloadedOn` de su fuente en el mismo commit (`badges.spec.ts` lo comprueba).
 */

export interface WalletBadge {
  /** Ruta pública (sirve el estático de `public/`). */
  src: string
  /** Del `viewBox` del archivo. */
  width: number
  height: number
  sha256: string
}

export type WalletBadgePlatform = 'apple' | 'google'
export type WalletBadgeLocale = 'es' | 'en'

export interface WalletBadgeSource {
  /** Página oficial de donde se descargó. */
  url: string
  /** URL del paquete descargado. */
  packageUrl: string
  /** YYYY-MM-DD */
  downloadedOn: string
  /** Nombre o fecha del paquete y archivos de origen. */
  version: string
  /** Reglas de la guía aplicadas. */
  rules: string[]
}

/** Altura a la que se pintan los dos distintivos (≥ 44 px táctil; Google pide ≥ 48 dp). */
export const WALLET_BADGE_HEIGHT = 48

export const WALLET_BADGES: Record<WalletBadgePlatform, Record<WalletBadgeLocale, WalletBadge>> = {
  apple: {
    es: {
      src: '/wallet-badges/apple/add-to-apple-wallet-es.svg',
      width: 132.525,
      height: 35.211,
      sha256: 'be973073bd9d7876e1bfbe500044bafc111dff382b74c2b2400e9165ce44d3f0',
    },
    en: {
      src: '/wallet-badges/apple/add-to-apple-wallet-en.svg',
      width: 110.739,
      height: 35.016,
      sha256: '052b3b446860fd2f9b49c2f0336038947623a5a9433ee3583585b8552ff6f506',
    },
  },
  google: {
    es: {
      src: '/wallet-badges/google/add-to-google-wallet-es.svg',
      width: 298,
      height: 50,
      sha256: 'b2f6002c00e794352ba2e032606392131385fa0813ef8cc4a958e2f5fb8ebd5b',
    },
    en: {
      src: '/wallet-badges/google/add-to-google-wallet-en.svg',
      width: 283,
      height: 50,
      sha256: '83709de651f171bb2e278140dd938abb97ec96e3f8e0fa9ebab6fc05a87c9c7c',
    },
  },
}

export const WALLET_BADGES_SOURCE: Record<WalletBadgePlatform, WalletBadgeSource> = {
  apple: {
    url: 'https://developer.apple.com/wallet/add-to-apple-wallet-guidelines/',
    packageUrl: 'https://developer.apple.com/file/?file=wallet&agree=Yes',
    downloadedOn: '2026-12-21',
    version:
      'Add-to-Apple-Wallet.zip: ES/RGB/ES_Add_to_Apple_Wallet_RGB_101921.svg y US_UK/RGB/US-UK_Add_to_Apple_Wallet_RGB_101421.svg',
    rules: [
      'Licencia: Apple Wallet Marketing Artwork License Agreement; uso solo con pases del Apple Developer Program y mientras se sea miembro',
      'Solo los distintivos que da Apple, sin modificar ni crear versiones propias',
      'SVG RGB para web; distintivo localizado (ES para español, US-UK para inglés)',
      'Sobre fondo blanco o claro (bg-bg-3)',
      'Espacio libre mínimo de 0,1 × la altura (a 48 px, 4,8 px; se dejan 8 px)',
      'Secundario frente al mensaje principal; sin taparlo con texto ni gráficos',
      'Sin altura mínima en pantalla en la guía: 48 px por el objetivo táctil',
    ],
  },
  google: {
    url: 'https://developers.google.com/wallet/generic/resources/brand-guidelines',
    packageUrl: 'https://developers.google.com/static/wallet/download-assets/add-to-wallet-svg.zip',
    downloadedOn: '2026-12-21',
    version:
      'add-to-wallet-svg.zip (last-modified 2026-07-28): esES_ y enUS_add_to_google_wallet_wallet-button.svg (variante principal)',
    rules: [
      'Solo los botones que da Google, sin cambiar fuente, color, radio, relleno ni proporción',
      'Variante principal (primary) sobre fondo blanco o claro',
      'Altura mínima de 48 dp: se pinta a 48 px',
      'Espacio libre mínimo de 8 dp por cada lado',
      'Igual o mayor que los otros botones de la página',
      'Botón localizado en español de España (esES) e inglés de EE. UU. (enUS)',
    ],
  },
}

/** Distintivo en el idioma de la interfaz: `en` → inglés; cualquier otro → español. */
export function walletBadge(platform: WalletBadgePlatform, locale: string): WalletBadge {
  return WALLET_BADGES[platform][locale === 'en' ? 'en' : 'es']
}
