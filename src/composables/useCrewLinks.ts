import { ref } from 'vue'
import { apiClient, buildQuery } from '@/utils/apiClient'
import type { Paginated } from '@/types'

// ─── Types ────────────────────────────────────────────────────────────────────
// Shape de GET/POST /api/tours/{uuid}/crew-links/... (apps/crew/serializers.py::crew_link_row).

export type CrewLinkState =
  | 'active'
  | 'revoked'
  | 'expired'
  | 'disabled'
  | 'unavailable'
  | 'not_crew'
  | 'none'

export type CrewSource = 'member' | 'default_group' | 'group' | 'day_sheet' | 'contact_relation'

export interface CrewLink {
  uuid: string
  /** Solo si `state === 'active'` */
  url: string | null
  version: number
  created_at: string
  rotated_at: string | null
  revoked_at: string | null
  view_count: number
  first_viewed_at: string | null
  last_viewed_at: string | null
}

/** Estados de `TourPass` (apps/wallet_passes/models.py). */
export type TourPassStatus =
  | 'pending'
  | 'generated'
  | 'sent'
  | 'installed'
  | 'active'
  | 'expired'
  | 'revoked'

export type WalletPlatform = 'ios' | 'android'

export interface CrewWalletPass {
  platform: WalletPlatform
  status: TourPassStatus
  installed_at: string | null
}

/** Bloque `wallet` de la fila (W5, B-1: apps/wallet_passes/services/panel.py::wallet_rows). */
export interface CrewWallet {
  /** Pases no borrados de la persona en la gira, en orden ios, android. */
  passes: CrewWalletPass[]
  /** Último envío entregado de la bienvenida (plantilla con el botón «Añadir a Wallet»). */
  link_sent_at: string | null
  /** Último aviso reflejado en sus pases (`PassNotice` `pushed`). */
  last_notice_at: string | null
  /**
   * Zona IANA del pase (`resolve_portal_timezone`, regla de zona única), igual en todas las filas;
   * `"UTC"` si no hay. Las fechas del bloque se pintan en ella. Ausente en backends anteriores.
   */
  timezone?: string
}

export interface CrewLinkRow {
  /** Sin teléfono ni email: solo si los tiene */
  contact: { uuid: string; display_name: string; has_phone: boolean; has_email: boolean }
  /** [] si ya no es crew pero tiene enlace */
  sources: CrewSource[]
  /** 'none' si no hay enlace */
  state: CrewLinkState
  link: CrewLink | null
  /** W5 (B-1). `null` con el flag global apagado; ausente en backends anteriores. */
  wallet?: CrewWallet | null
}

/** Códigos de error (`{code, detail}`) de las acciones de enlace. */
export type CrewLinkErrorCode =
  | 'contact_not_in_crew'
  | 'portal_disabled'
  | 'link_revoked'
  | 'link_not_found'

/**
 * Códigos de POST .../send-wallet-link/ (W5, B-4). Los de cupo llegan envueltos
 * (`details.code`); el resto, `{code, detail}` plano.
 */
export type WalletLinkSendErrorCode =
  | 'contact_not_in_crew'
  | 'wallet_passes_disabled'
  | 'portal_disabled'
  | 'portal_unavailable'
  | 'link_revoked'
  | 'no_phone'
  | 'wallet_link_cooldown'
  | 'wallet_link_template_unavailable'
  | 'wallet_link_send_failed'
  | 'plan_limit_reached'
  | 'plan_limit_unavailable'

// ─── Composable ───────────────────────────────────────────────────────────────

export function useCrewLinks() {
  const loading = ref(false)
  const error = ref('')

  const base = (tourUuid: string) => `/tours/${tourUuid}/crew-links/`

  /** GET /api/tours/{uuid}/crew-links/ (paginado, no crea enlaces). */
  async function listCrewLinks(
    tourUuid: string,
    page?: number,
    pageSize = 100
  ): Promise<Paginated<CrewLinkRow>> {
    loading.value = true
    error.value = ''
    try {
      const qs = buildQuery({ page, page_size: pageSize })
      return await apiClient.get<Paginated<CrewLinkRow>>(`${base(tourUuid)}?${qs}`, {
        fallback: 'Error al cargar los enlaces del crew',
      })
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Error al cargar los enlaces del crew'
      throw e
    } finally {
      loading.value = false
    }
  }

  /** POST /api/tours/{uuid}/crew-links/{contact_uuid}/: 201 si lo crea, 200 si existía. */
  function ensureCrewLink(tourUuid: string, contactUuid: string): Promise<CrewLinkRow> {
    return apiClient.post<CrewLinkRow>(`${base(tourUuid)}${contactUuid}/`, {}, {
      fallback: 'Error al crear el enlace',
    })
  }

  /** POST .../rotate/: el enlace anterior deja de funcionar. */
  function rotateCrewLink(tourUuid: string, contactUuid: string): Promise<CrewLinkRow> {
    return apiClient.post<CrewLinkRow>(`${base(tourUuid)}${contactUuid}/rotate/`, {}, {
      fallback: 'Error al regenerar el enlace',
    })
  }

  /** POST .../revoke/ (idempotente). */
  function revokeCrewLink(tourUuid: string, contactUuid: string): Promise<CrewLinkRow> {
    return apiClient.post<CrewLinkRow>(`${base(tourUuid)}${contactUuid}/revoke/`, {}, {
      fallback: 'Error al revocar el enlace',
    })
  }

  /**
   * POST .../send-wallet-link/ (W5, B-4): manda a esa persona la bienvenida v2 por WhatsApp, con
   * el botón «Añadir a Wallet». Gasta 1 WhatsApp del cupo; 429 si se repite antes de 10 minutos.
   */
  function sendWalletLink(tourUuid: string, contactUuid: string): Promise<{ row: CrewLinkRow }> {
    return apiClient.post<{ row: CrewLinkRow }>(
      `${base(tourUuid)}${contactUuid}/send-wallet-link/`,
      {},
      { fallback: 'Error al enviar el enlace del pase' }
    )
  }

  return {
    loading,
    error,
    listCrewLinks,
    ensureCrewLink,
    rotateCrewLink,
    revokeCrewLink,
    sendWalletLink,
  }
}
