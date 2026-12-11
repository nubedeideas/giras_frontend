import { apiClient } from '@/utils/apiClient'
import type { WalletMode } from '@/composables/useCrewPortal'

// ─── Types ────────────────────────────────────────────────────────────────────
// Shape de GET/PATCH /api/admin/wallet-link/ (`apps/settings/views_admin.py::AdminWalletLinkView`,
// solo superusuario). PATCH `{mode}`; 400 `details.code=["wallet_pass_unavailable"]` si se pide
// `pass` con `pass_available=false`, 400 `details.mode` con un valor no válido.

export interface WalletLinkSetting {
  mode: WalletMode
  /** ISO o `null` si nunca se ha cambiado (sin fila: `agenda`). */
  updated_at: string | null
  /** `WALLET_PASSES_ENABLED`: sin pases, la opción `pass` va deshabilitada. */
  pass_available: boolean
}

export const WALLET_MODES: WalletMode[] = ['agenda', 'placeholder', 'pass']

export const WALLET_PASS_UNAVAILABLE = 'wallet_pass_unavailable'

export function useAdminWalletLink() {
  function get(): Promise<WalletLinkSetting> {
    return apiClient.get<WalletLinkSetting>('/admin/wallet-link/', {
      fallback: 'No se ha podido cargar el enlace de Wallet',
    })
  }

  function update(mode: WalletMode): Promise<WalletLinkSetting> {
    return apiClient.patch<WalletLinkSetting>(
      '/admin/wallet-link/',
      { mode },
      { fallback: 'No se ha podido guardar el enlace de Wallet' }
    )
  }

  return { get, update }
}
