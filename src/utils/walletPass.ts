/**
 * Estado del pase de Wallet por persona del crew y errores del reenvío del enlace (spec W5 §4.3).
 * Puras: sin API ni stores.
 */
import { DateTime } from 'luxon'
import type { CrewWallet, WalletPlatform } from '@/composables/useCrewLinks'
import { ApiError } from '@/utils/apiClient'
import { apiErrorCodes } from '@/utils/notificationErrors'

export type WalletSummaryState = 'none' | 'sent' | 'installed' | 'inactive'

export interface WalletSummary {
  state: WalletSummaryState
  /** Orden ios, android; solo con `state === 'installed'`. */
  installedOn: WalletPlatform[]
}

const INSTALLED = new Set(['installed', 'active'])
const IN_FLIGHT = new Set(['pending', 'generated', 'sent'])
const DEAD = new Set(['expired', 'revoked'])
const PLATFORM_ORDER: WalletPlatform[] = ['ios', 'android']

function millis(iso: string | null): number | null {
  if (!iso) return null
  const dt = DateTime.fromISO(iso)
  return dt.isValid ? dt.toMillis() : null
}

/**
 * installed: algún pase en installed|active.
 * sent: algún pase en pending|generated|sent, o `link_sent_at` no nulo.
 * inactive: solo pases expired|revoked y sin `link_sent_at` posterior al último pase (el último
 * `installed_at` conocido; sin fecha, cualquier envío cuenta como posterior).
 * none: el resto.
 * Un estado desconocido de TourPass cuenta como no instalado (y no hace la fila «inactiva»).
 */
export function walletSummary(wallet: CrewWallet): WalletSummary {
  const passes = wallet.passes ?? []
  const installed = passes.filter((p) => INSTALLED.has(p.status)).map((p) => p.platform)
  if (installed.length) {
    return { state: 'installed', installedOn: PLATFORM_ORDER.filter((p) => installed.includes(p)) }
  }
  if (passes.some((p) => IN_FLIGHT.has(p.status))) return { state: 'sent', installedOn: [] }
  const dead = passes.filter((p) => DEAD.has(p.status))
  const sentAt = millis(wallet.link_sent_at)
  if (dead.length) {
    const lastPass = dead.reduce<number | null>((acc, p) => {
      const at = millis(p.installed_at)
      return at !== null && (acc === null || at > acc) ? at : acc
    }, null)
    if (sentAt !== null && (lastPass === null || sentAt > lastPass)) {
      return { state: 'sent', installedOn: [] }
    }
    return { state: 'inactive', installedOn: [] }
  }
  if (wallet.link_sent_at) return { state: 'sent', installedOn: [] }
  return { state: 'none', installedOn: [] }
}

/** Fecha corta en la zona de la gira: 'd LLL, HH:mm' (luxon con zona explícita). */
export function formatWalletWhen(iso: string, zone: string, locale: string): string {
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(zone || 'UTC')
  const shown = dt.isValid ? dt : DateTime.fromISO(iso, { zone: 'utc' })
  return shown.isValid ? shown.setLocale(locale).toFormat('d LLL, HH:mm') : iso
}

const LINK_ERROR_KEYS: Record<string, string> = {
  plan_limit_reached: 'notif.planLimitReached',
  plan_limit_unavailable: 'notif.quotaUnavailable',
  wallet_link_cooldown: 'tourHub.crew.wallet.errors.cooldown',
  no_phone: 'tourHub.crew.wallet.errors.noPhone',
  wallet_passes_disabled: 'tourHub.crew.wallet.errors.disabled',
  portal_disabled: 'tourHub.crew.wallet.errors.link',
  portal_unavailable: 'tourHub.crew.wallet.errors.link',
  link_revoked: 'tourHub.crew.wallet.errors.link',
  contact_not_in_crew: 'tourHub.crew.wallet.errors.link',
  wallet_link_template_unavailable: 'tourHub.crew.wallet.errors.template',
  wallet_link_send_failed: 'tourHub.crew.wallet.errors.send',
}

/**
 * Códigos de un error de POST .../send-wallet-link/: los envueltos (`details.code`, cupo) y el
 * `code` plano de `_crew_error` (`{code, detail}`).
 */
export function walletLinkErrorCodes(e: unknown): string[] {
  const codes = apiErrorCodes(e)
  if (e instanceof ApiError) {
    const data = e.data as { code?: unknown } | null
    if (data && typeof data === 'object' && typeof data.code === 'string') codes.push(data.code)
  }
  return codes
}

/** Clave i18n del error del reenvío. Nunca el código crudo ni el `message` del backend. */
export function walletLinkErrorKey(e: unknown): string {
  for (const code of walletLinkErrorCodes(e)) {
    if (Object.prototype.hasOwnProperty.call(LINK_ERROR_KEYS, code)) return LINK_ERROR_KEYS[code]
  }
  return 'tourHub.crew.wallet.errors.send'
}
