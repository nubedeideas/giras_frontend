import { ref } from 'vue'
import { apiClient, buildQuery } from '@/utils/apiClient'

// ─── Types ────────────────────────────────────────────────────────────────────

/** Variable usada en la simulación, ordenada por posición; sin las de URL (van en el botón). */
export interface WhatsAppPreviewVariable {
  position: number
  key: string
  value: string
  /**
   * `activity`: dato de la actividad; `fallback`: el dato faltaba y el motor puso su respaldo
   * («Por confirmar»...); `per_recipient`: depende de cada destinatario (`[Nombre]`).
   */
  source: 'activity' | 'fallback' | 'per_recipient'
}

export interface WhatsAppPreviewButton {
  type: 'quick_reply' | 'url'
  title: string
}

/**
 * Shape de GET /api/events/activities/{uuid}/whatsapp-preview/?contact=<uuid opcional>
 * (`apps/notifications/services/whatsapp_preview.py::build_whatsapp_preview`, spec
 * 2026-12-04-actividades-detalle-enriquecido §6). Solo lectura: no envía ni gasta cupo.
 * Errores: 400 `contact_not_in_tour` (en `details.code`), 403 miembro no admin, 404.
 */
export interface WhatsAppPreview {
  /** `email` si no hay plantilla de WhatsApp con SID para el tipo de actividad. */
  channel: 'whatsapp' | 'email'
  fallback_reason: 'no_approved_template' | null
  /** `null` con `channel = 'email'`. */
  template: { slug: string; name: string } | null
  /** Body con las variables sustituidas, en formato de WhatsApp sin procesar (`*`, `_`, `~`, `\n`). */
  body: string
  /** Pie de la plantilla v2 («Giras Pro»); `null` (o ausente en backends viejos) sin pie. */
  footer?: string | null
  buttons: WhatsAppPreviewButton[]
  variables: WhatsAppPreviewVariable[]
  /** Nombre del contacto pedido, o `null` (entonces el body dice `[Nombre]`). */
  recipient_name: string | null
  /** ISO UTC con `Z`. */
  generated_at: string
}

/** Código de `details.code` del 400 cuando `contact` no es un contacto de la gira. */
export const CONTACT_NOT_IN_TOUR = 'contact_not_in_tour'

// ─── Composable ───────────────────────────────────────────────────────────────

export function useWhatsAppPreview() {
  const loading = ref(false)
  const error = ref<unknown>(null)

  /** Lanza el `ApiError` tal cual: quien lo pinta decide el texto (403, códigos). */
  async function getWhatsAppPreview(
    activityUuid: string,
    contactUuid?: string
  ): Promise<WhatsAppPreview> {
    loading.value = true
    error.value = null
    try {
      const query = buildQuery({ contact: contactUuid })
      return await apiClient.get<WhatsAppPreview>(
        `/events/activities/${activityUuid}/whatsapp-preview/${query ? `?${query}` : ''}`
      )
    } catch (e) {
      error.value = e
      throw e
    } finally {
      loading.value = false
    }
  }

  return { loading, error, getWhatsAppPreview }
}
