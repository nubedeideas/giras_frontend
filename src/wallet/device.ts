/**
 * Plataforma de Wallet del dispositivo que abre `/w/<token>` (spec W5 §4.2). Pura: la vista le pasa
 * `navigator.userAgent` en `onMounted` (vite-ssg no admite `navigator` fuera de ahí).
 */
export type WalletDevice = 'ios' | 'android' | 'desktop'

/** iPhone/iPod → ios; Android → android; el resto (iPad incluido: sin app Wallet) → desktop. */
export function detectWalletDevice(userAgent: string): WalletDevice {
  if (/iPhone|iPod/.test(userAgent)) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  return 'desktop'
}
