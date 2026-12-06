import { apiClient } from '@/utils/apiClient'
import { isGoogleScopeMissing } from '@/composables/useGoogleIntegration'
import { toArray } from '@/utils/pagination'
import type { Paginated } from '@/types'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ImportRole {
  uuid: string
  name: string
  slug: string
  color: string
  is_system: boolean
}

/** Estado de un teléfono para WhatsApp (`importer.phones.normalize_phone`). */
export type PhoneStatus = 'valid' | 'not_mobile' | 'invalid'

/** Un teléfono de un contacto de Google (`person_summary`, spec 2026-12-06 §3.1.3). */
export interface GooglePhone {
  /** E.164 si se puede normalizar; si no, el valor recortado. */
  phone: string
  /** `mobile` | `work` | `home` | `fax` | `other` | `''` (mapa `PHONE_LABELS` del backend). */
  label: string
  status: PhoneStatus
}

/**
 * Un contacto de la agenda de Google, leído en vivo de People API
 * (`GET /api/contacts/google-contacts/`, `GoogleContactItemSerializer`). No está guardado en
 * Giras salvo que `contact_uuid` venga relleno (contacto ya importado, confirmado y vivo).
 */
export interface GoogleContactItem {
  /** `people/c…`: identifica al contacto en Google y es la clave para importarlo. */
  resource_name: string
  display_name: string
  first_name: string
  last_name: string
  /** `''` si no hay. */
  primary_email: string
  /** Principal por defecto (primer móvil válido; si no, el primero) o `''`. Está en `phones`. */
  primary_phone: string
  /**
   * Todos los teléfonos, sin repetidos. Opcional hasta desplegar F1 (con el backend anterior no
   * viene y el contacto se trata como de un solo teléfono).
   */
  phones?: GooglePhone[]
  company_name: string
  job_title: string
  /** Foto principal de Google (no la de iniciales por defecto); `''` si no hay. */
  photo_url: string
  /** Contacto de Giras ya importado con ese `resource_name`, o `null`. */
  contact_uuid: string | null
  /** Rol de ese contacto de Giras, o `null`. */
  role: ImportRole | null
}

/** `GET /api/contacts/google-contacts/`: dict plano, sin paginar. */
export interface GoogleContactsList {
  results: GoogleContactItem[]
  total: number
  /** La agenda tiene más contactos que el máximo del servidor (`total`). */
  truncated: boolean
}

export interface GoogleImportItem {
  resource_name: string
  role_uuid?: string | null
  /** Teléfono que recibe los avisos. Solo se manda si el contacto tiene más de un teléfono. */
  primary_phone?: string
}

export type GoogleImportStatus = 'created' | 'updated' | 'restored' | 'existing'

export interface GoogleImportResultItem {
  resource_name: string
  contact_uuid: string
  status: GoogleImportStatus
  /**
   * Llegó `primary_phone` y no se aplicó (contacto ya importado, `existing`, o el número ya no
   * está en Google). Opcional hasta desplegar F1.
   */
  primary_phone_ignored?: boolean
}

export interface GoogleImportFailure {
  resource_name: string
  /** `not_found` lo devuelve el backend; `request_failed` lo pone el cliente si falla un lote. */
  code: 'not_found' | 'request_failed'
}

/** `POST /api/contacts/google-contacts/import/` (unido sobre todos los lotes). */
export interface GoogleImportResult {
  results: GoogleImportResultItem[]
  failed: GoogleImportFailure[]
}

/** `POST /api/contacts/` (`ContactCreateSerializer`): no trae `full_name`. */
export interface CreatedContact {
  uuid: string
  contact_type: 'person' | 'company'
  first_name: string
  last_name: string
  company_name: string
}

/**
 * 403 `google_scope_missing` a mitad de la importación: lleva lo ya importado en lotes anteriores
 * (`partial`) para que quien llama lo vincule a la gira antes de pedir reconectar. `scopeError` es
 * el `ApiError` original (pasa `isGoogleScopeMissing`).
 */
export class GoogleImportScopeError extends Error {
  readonly scopeError: unknown
  readonly partial: GoogleImportResult

  constructor(scopeError: unknown, partial: GoogleImportResult) {
    super('google_scope_missing')
    this.name = 'GoogleImportScopeError'
    this.scopeError = scopeError
    this.partial = partial
  }
}

/** Máximo de contactos por petición de importación (`GOOGLE_CONTACTS_IMPORT_MAX`). */
export const IMPORT_CHUNK = 200

/**
 * Estado de un contacto de Google respecto a la gira activa.
 * - `new`: no está en Giras (`contact_uuid === null`).
 * - `unlinked`: importado pero sin `ContactTourRelation` con esta gira; se puede volver a
 *   seleccionar para vincularlo.
 * - `inTour`: importado y ya vinculado a esta gira.
 *
 * Con `linked === null` (no se pudo saber qué contactos tiene la gira) nada se da por vinculado.
 */
export type ImportContactStatus = 'new' | 'unlinked' | 'inTour'

export function importContactStatus(
  c: Pick<GoogleContactItem, 'contact_uuid'>,
  linked: ReadonlySet<string> | null
): ImportContactStatus {
  if (c.contact_uuid === null) return 'new'
  return linked?.has(c.contact_uuid) ? 'inTour' : 'unlinked'
}

/** Nombre visible de un contacto recién creado a mano (persona o empresa). */
export function createdContactName(c: CreatedContact | null): string {
  if (!c) return ''
  const person = `${c.first_name ?? ''} ${c.last_name ?? ''}`.trim()
  return c.contact_type === 'company' ? c.company_name || person : person || c.company_name
}

// ─── Composable ───────────────────────────────────────────────────────────────

export function useGoogleContactsImport() {
  // ── Google contacts (en vivo, sin guardar) ───────────────────────────────────

  function fetchGoogleContacts(): Promise<GoogleContactsList> {
    return apiClient.get<GoogleContactsList>('/contacts/google-contacts/')
  }

  /**
   * Importa los elegidos en lotes de `IMPORT_CHUNK`, uno detrás de otro. Si un lote falla entero
   * (red, 502...), sus ítems pasan a `failed` con `request_failed` y se sigue con el resto.
   * El 403 `google_scope_missing` corta la importación (sin permiso ningún lote va a funcionar) y
   * se propaga como `GoogleImportScopeError` con lo importado hasta entonces.
   */
  async function importGoogleContacts(items: GoogleImportItem[]): Promise<GoogleImportResult> {
    const out: GoogleImportResult = { results: [], failed: [] }
    for (let i = 0; i < items.length; i += IMPORT_CHUNK) {
      const chunk = items.slice(i, i + IMPORT_CHUNK)
      try {
        const res = await apiClient.post<GoogleImportResult>(
          '/contacts/google-contacts/import/',
          { contacts: chunk }
        )
        out.results.push(...(res.results ?? []))
        out.failed.push(...(res.failed ?? []))
      } catch (e) {
        if (isGoogleScopeMissing(e)) throw new GoogleImportScopeError(e, out)
        console.error('[useGoogleContactsImport] importGoogleContacts', e)
        out.failed.push(
          ...chunk.map((c) => ({ resource_name: c.resource_name, code: 'request_failed' as const }))
        )
      }
    }
    return out
  }

  /**
   * Uuids de los contactos ya vinculados a la gira (`GET /api/contacts/?tour=<uuid>`, que solo
   * devuelve confirmados con `ContactTourRelation`). `null` si la consulta falla (p. ej. 403 para
   * quien no es admin de la gira): así el modal no bloquea contactos que quizá no estén vinculados.
   */
  async function fetchTourContactUuids(tourUuid: string): Promise<Set<string> | null> {
    try {
      const qs = new URLSearchParams({ page_size: '100', tour: tourUuid }).toString()
      const list = await apiClient.getAll<{ uuid: string }>(`/contacts/?${qs}`)
      return new Set(list.map((c) => c.uuid))
    } catch (e) {
      console.error('[useGoogleContactsImport] fetchTourContactUuids', e)
      return null
    }
  }

  // ── Roles ─────────────────────────────────────────────────────────────────────

  /** Devuelve `[]` si la consulta falla (se registra el error): los roles son opcionales aquí. */
  async function fetchRoles(): Promise<ImportRole[]> {
    try {
      const data = await apiClient.get<Paginated<ImportRole> | ImportRole[]>('/contacts/roles/')
      return toArray(data)
    } catch (e) {
      console.error('[useGoogleContactsImport] fetchRoles', e)
      return []
    }
  }

  // ── Create contact ────────────────────────────────────────────────────────────

  function createContact(payload: Record<string, unknown>): Promise<CreatedContact> {
    return apiClient.post<CreatedContact>('/contacts/', payload)
  }

  return {
    fetchGoogleContacts,
    importGoogleContacts,
    fetchTourContactUuids,
    fetchRoles,
    createContact,
  }
}
