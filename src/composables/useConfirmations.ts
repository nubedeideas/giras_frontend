import { apiClient, buildQuery } from '@/utils/apiClient'

// ─── Types ────────────────────────────────────────────────────────────────────
// Shape de GET /api/notifications/confirmations/summary/?tour=<uuid>&activities=<uuid,...>
// (`apps/notifications/confirmation_views.py::ConfirmationsSummaryView`, spec plantillas v2 §3.6).
// Solo el TM de la gira (403 `tm_only` al resto). Cuenta personas, no mensajes; las actividades
// sin confirmables no aparecen en `results`.

export interface ConfirmationSummary {
  activity_uuid: string
  confirmed: number
  total: number
}

/** Máximo de uuids por llamada que acepta el backend. */
export const CONFIRMATION_SUMMARY_MAX = 100

/**
 * Resumen de confirmaciones de varias actividades de una gira. Con más de 100 uuids se parte en
 * varias llamadas (en serie). Sin uuids no llama a la API.
 */
export async function getConfirmationSummary(
  tourUuid: string,
  activityUuids: string[]
): Promise<ConfirmationSummary[]> {
  const unique = [...new Set(activityUuids.filter(Boolean))]
  const out: ConfirmationSummary[] = []
  for (let i = 0; i < unique.length; i += CONFIRMATION_SUMMARY_MAX) {
    const chunk = unique.slice(i, i + CONFIRMATION_SUMMARY_MAX)
    const qs = buildQuery({ tour: tourUuid, activities: chunk.join(',') })
    const data = await apiClient.get<{ results: ConfirmationSummary[] }>(
      `/notifications/confirmations/summary/?${qs}`,
      { fallback: 'No se han podido cargar las confirmaciones' }
    )
    out.push(...(data?.results ?? []))
  }
  return out
}

/** Índice por `activity_uuid`. */
export function summaryByActivity(rows: ConfirmationSummary[]): Map<string, ConfirmationSummary> {
  return new Map(rows.map((r) => [r.activity_uuid, r]))
}

export function useConfirmations() {
  return { getConfirmationSummary }
}
