import { ref } from 'vue'
import { apiClient } from '@/utils/apiClient'

// ─── Types ────────────────────────────────────────────────────────────────────
// Shape de GET /api/tours/{uuid}/day-sheet-contacts/ y PATCH .../{contact_uuid}/
// (apps/tours/serializers.py::DaySheetContactRowSerializer; spec 2026-11-30 §5.2).
// Solo admin de la gira o staff (403 al resto, 404 si no la ve).

export interface DaySheetContactRow {
  contact: {
    uuid: string
    display_name: string
    role_label: string
    has_phone: boolean
    has_whatsapp: boolean
  }
  in_tour: boolean
  /** Actividades vivas (no borradas ni draft) de la gira en las que participa */
  activity_count: number
  show_in_day_sheet: boolean
}

export interface DaySheetContactList {
  count: number
  results: DaySheetContactRow[]
}

export function useDaySheetContacts() {
  const loading = ref(false)
  const error = ref('')

  const base = (tourUuid: string) => `/tours/${encodeURIComponent(tourUuid)}/day-sheet-contacts/`

  /** GET /api/tours/{uuid}/day-sheet-contacts/ (sin paginar, tope de 500). */
  async function list(tourUuid: string): Promise<DaySheetContactList> {
    loading.value = true
    error.value = ''
    try {
      return await apiClient.get<DaySheetContactList>(base(tourUuid), {
        fallback: 'Error al cargar los contactos del day sheet',
      })
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Error al cargar los contactos del day sheet'
      throw e
    } finally {
      loading.value = false
    }
  }

  /** PATCH /api/tours/{uuid}/day-sheet-contacts/{contact_uuid}/ con `{show_in_day_sheet}`. */
  function setFlag(
    tourUuid: string,
    contactUuid: string,
    value: boolean
  ): Promise<DaySheetContactRow> {
    return apiClient.patch<DaySheetContactRow>(
      `${base(tourUuid)}${encodeURIComponent(contactUuid)}/`,
      { show_in_day_sheet: value },
      { fallback: 'Error al guardar el cambio' }
    )
  }

  return { loading, error, list, setFlag }
}
