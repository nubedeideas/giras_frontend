/**
 * Helpers puros del importador (F1, spec 2026-11-22-importacion-f1-equipo.md §4.1): confianza,
 * fases, orden y estado de las filas, si se puede confirmar, fuentes diferidas, claves i18n de
 * error y la validación previa de la subida. F2 (2026-11-22-importacion-f2-actividades.md §4.2):
 * filas de actividad (por día, orden, estado, issues, zona) y formato de horas y fechas locales.
 * F3 (2026-11-23-importacion-f3-ics-ical.md §4.2): filas de calendario (cambiadas o canceladas en
 * el calendario), avisos `ics_*` y origen de la zona `ics`/`ics_calendar`.
 * F4 (2026-11-23-importacion-f4-google-sheets.md §4.2 y §4.4): filas de una hoja de Google (origen
 * pestaña y fila, textos de cambio y retirada de hoja, "se vinculará") y jobs de fuente en vivo.
 * F5b-2 (2026-11-23-importacion-f5b-reextraer-unificar.md §4.5): qué jobs y filas se pueden volver
 * a leer, recuento de filas releídas y errores de `reextract`.
 * Propuestas de actividades, fase 1 (2026-11-29-propuestas-actividades-fase1.md §4.2): filas
 * propuestas por las reglas de Giras, su motivo, los check-ins por definir y los parches en bloque.
 */
import { DateTime } from 'luxon'
import { ApiError } from '@/utils/apiClient'
import { apiErrorCodes } from '@/utils/notificationErrors'
import { proposalReasonKey } from '@/utils/proposalReason'
import type { ActivityType } from '@/composables/useActivityTypes'
import {
  IMPORT_REEXTRACT_SOURCE_KINDS,
  type ImportActivityRow,
  type ImportActivityRowPatch,
  type ImportDeferredReason,
  type ImportJob,
  type ImportJobStatus,
  type ImportMatchCandidate,
  type ImportSourceRef,
  type ImportRowAction,
  type ImportTeamRow,
  type ImportTimezoneSource,
} from '@/composables/useImportJobs'

// ─── Confianza ────────────────────────────────────────────────────────────────

export type ConfidenceTone = 'high' | 'medium' | 'low'

export const CONFIDENCE_HIGH = 0.9
export const CONFIDENCE_MEDIUM = 0.7

/** Verde ≥ 0,90; ámbar 0,70-0,89; rojo < 0,70. */
export function confidenceTone(c: number): ConfidenceTone {
  if (c >= CONFIDENCE_HIGH) return 'high'
  if (c >= CONFIDENCE_MEDIUM) return 'medium'
  return 'low'
}

// ─── Fases del procesamiento ──────────────────────────────────────────────────

/** Fases que pinta `ImportProgress`, en orden. */
export const IMPORT_PHASES = ['uploaded', 'detecting', 'extracting', 'normalizing'] as const
export type ImportPhase = (typeof IMPORT_PHASES)[number]

/** Clave i18n de la fase en curso (`importer.progress.*`). */
export function phaseLabelKey(status: ImportJobStatus): string {
  if (status === 'confirming') return 'importer.progress.confirming'
  if ((IMPORT_PHASES as readonly string[]).includes(status)) return `importer.progress.${status}`
  return 'importer.progress.normalizing'
}

/** Índice de la fase del job (las terminales cuentan como pasadas todas). */
export function phaseIndex(status: ImportJobStatus): number {
  const i = (IMPORT_PHASES as readonly string[]).indexOf(status)
  return i === -1 ? IMPORT_PHASES.length : i
}

// ─── Filas ────────────────────────────────────────────────────────────────────

/** Primero las que piden acción, luego las rojas y después el orden de origen (estable). */
export function sortRows(rows: ImportTeamRow[]): ImportTeamRow[] {
  const rank = (r: ImportTeamRow) =>
    r.needs_action ? 0 : r.action !== 'skip' && confidenceTone(r.confidence) === 'low' ? 1 : 2
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => rank(a.row) - rank(b.row) || a.i - b.i)
    .map((x) => x.row)
}

export type RowStatus =
  | 'new'
  | 'existing'
  | 'adds_info'
  | 'already_in_tour'
  | 'name_suggestion'
  | 'skipped'

export function rowStatus(row: ImportTeamRow): RowStatus {
  if (row.action === 'skip') return 'skipped'
  switch (row.match?.status) {
    case 'existing':
      return 'existing'
    case 'existing_adds_info':
      return 'adds_info'
    case 'already_in_tour':
      return 'already_in_tour'
    case 'name_suggestion':
      // "Es otra persona" ya decidido: se crea como nuevo.
      return row.reviewed && row.action === 'create' ? 'new' : 'name_suggestion'
    default:
      return 'new'
  }
}

/** Clave i18n del estado de la fila (`importer.status.*`). */
export function rowStatusKey(row: ImportTeamRow): string {
  return `importer.status.${rowStatus(row)}`
}

/** Nombre visible de una fila (cae en empresa, puesto o la referencia de origen). */
export function rowDisplayName(r: ImportTeamRow): string {
  return (
    r.display_name ||
    [r.first_name, r.last_name].filter(Boolean).join(' ') ||
    r.company ||
    r.role_text ||
    r.source_ref?.row ||
    r.client_id
  )
}

/**
 * Contactos entre los que elegir en el resolutor: con `name_suggestion`, los candidatos (o el
 * contacto sugerido); con `multiple_matches`, el contacto elegido por el servidor más el resto.
 * Sin duplicados por `contact_uuid`.
 */
export function matchCandidates(r: ImportTeamRow): ImportMatchCandidate[] {
  const m = r.match
  if (!m) return []
  const multiple = r.issues.includes('multiple_matches')
  if (m.status !== 'name_suggestion' && !multiple) return []
  const out: ImportMatchCandidate[] = []
  const seen = new Set<string>()
  const push = (c: ImportMatchCandidate) => {
    if (!c.contact_uuid || seen.has(c.contact_uuid)) return
    seen.add(c.contact_uuid)
    out.push(c)
  }
  if (m.contact_uuid && (multiple || !m.candidates?.length)) {
    push({ contact_uuid: m.contact_uuid, contact_name: m.contact_name ?? '', contact_phone: m.contact_phone })
  }
  for (const c of m.candidates ?? []) push(c)
  return out
}

/** La fila pide elegir contacto ("¿Es la misma persona?" o varios contactos coinciden). */
export function needsResolver(r: ImportTeamRow): boolean {
  return r.action !== 'skip' && matchCandidates(r).length > 0
}

/** `uuid` del contacto con el que se vinculará la fila, o `null` si se crea. */
export function linkedContactUuid(r: ImportTeamRow): string | null {
  if (r.action !== 'link') return null
  return r.link_contact_uuid ?? r.match?.contact_uuid ?? null
}

/** Acción al recuperar una fila omitida: vincular si el servidor encontró el contacto, si no crear. */
export function restoreAction(r: ImportTeamRow): ImportRowAction {
  return r.match?.contact_uuid && r.match.status !== 'name_suggestion' ? 'link' : 'create'
}

export interface DetectedTeamItem {
  key: string
  /** `""` para el texto pegado (la vista pone "Texto pegado"). */
  filename: string
  people: number
}

/** Fuentes con equipo, agrupadas por documento (un PDF puede dar fuente de texto y escaneada). */
export function detectedTeam(job: Pick<ImportJob, 'detected'> | null | undefined): DetectedTeamItem[] {
  const sources = (job?.detected && 'sources' in job.detected ? job.detected.sources : []) ?? []
  const byKey = new Map<string, DetectedTeamItem>()
  for (const s of sources) {
    if (!s.processed || s.deferred || !s.people_found) continue
    const key = s.document_uuid ?? s.ref
    const item = byKey.get(key)
    if (item) item.people += s.people_found
    else byKey.set(key, { key, filename: s.filename, people: s.people_found })
  }
  return [...byKey.values()]
}

// ─── Actividades (F2) ─────────────────────────────────────────────────────────

/** Los 24 códigos que admite `PATCH draft/` (`importer/activity_types.py` del backend). */
export const ACTIVITY_TYPE_CODES: readonly string[] = [
  'show',
  'soundcheck',
  'rehearsal',
  'load_in',
  'load_out',
  'flight',
  'transport',
  'hotel_checkin',
  'hotel_checkout',
  'radio_interview',
  'tv_interview',
  'press_conference',
  'photo_session',
  'marketing',
  'team_meeting',
  'production_meeting',
  'security_meeting',
  'urgent_meeting',
  'meet_greet',
  'fan_activity',
  'signing',
  'day_off',
  'personal',
  'other',
]

export interface ActivityTypeOption {
  code: string
  name: string
  /** Color del tipo de la gira (solo para el punto) o `null` si la gira aún no lo tiene. */
  color: string | null
}

/**
 * Tipos que se pueden elegir en la revisión: los de la gira con uno de los 24 códigos (activos) y
 * los que traen las filas aunque la gira no los tenga (`type_available=false`: `confirm` los crea).
 * Ordenados por `display_order` de la gira y después por nombre.
 */
export function activityTypeOptions(
  types: Pick<ActivityType, 'code' | 'name' | 'color' | 'is_active' | 'display_order'>[],
  rows: Pick<ImportActivityRow, 'activity_type_code' | 'type_name'>[] = []
): ActivityTypeOption[] {
  const valid = new Set(ACTIVITY_TYPE_CODES)
  const out = new Map<string, ActivityTypeOption & { order: number }>()
  for (const ty of types) {
    if (!valid.has(ty.code) || ty.is_active === false || out.has(ty.code)) continue
    out.set(ty.code, { code: ty.code, name: ty.name, color: ty.color || null, order: ty.display_order ?? 0 })
  }
  for (const r of rows) {
    if (!r.activity_type_code || out.has(r.activity_type_code)) continue
    out.set(r.activity_type_code, {
      code: r.activity_type_code,
      name: r.type_name || r.activity_type_code,
      color: null,
      order: Number.MAX_SAFE_INTEGER,
    })
  }
  return [...out.values()]
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map(({ code, name, color }) => ({ code, name, color }))
}

/**
 * La fila de actividad pide decisión: la marca del servidor (`needs_action`) o, sin omitir, que no
 * tenga instante (sin fecha o sin hora y sin "Todo el día"): `confirm` la rechazaría con
 * `unresolved_rows` aunque su confianza no baje de 0,70.
 */
export function activityNeedsAction(r: ImportActivityRow): boolean {
  // F3: "Cancelada en el calendario" llega con `skip` ("Mantener") y `needs_action` hasta que el
  // usuario elige: omitida no basta para darla por resuelta.
  if (r.match?.status === 'cancelled_in_source') return r.action !== 'cancel' && r.needs_action
  // F4: emparejado débil de una hoja, igual: llega con `skip` y pide decisión hasta elegir.
  if (isSheetWeakRow(r) && r.action === 'skip') return r.needs_action
  if (r.action === 'skip') return false
  return r.needs_action || !r.scheduled_at
}

/** Primero las que piden acción, luego las rojas y después por `scheduled_at` (sin hora al final). */
export function sortActivityRows(rows: ImportActivityRow[]): ImportActivityRow[] {
  const rank = (r: ImportActivityRow) =>
    activityNeedsAction(r) ? 0 : r.action !== 'skip' && confidenceTone(r.confidence) === 'low' ? 1 : 2
  const time = (r: ImportActivityRow) => (r.scheduled_at ? Date.parse(r.scheduled_at) : Infinity)
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => rank(a.row) - rank(b.row) || time(a.row) - time(b.row) || a.i - b.i)
    .map((x) => x.row)
}

export interface ActivityDayGroup {
  /** `YYYY-MM-DD` local o `null` ("Sin fecha", siempre al final). */
  date: string | null
  rows: ImportActivityRow[]
}

/**
 * Agrupa por la fecha local de la fila (`date`); si no la trae pero sí `scheduled_at`, por su día en
 * `tz` (la zona de la gira). Días en orden y, dentro de cada uno, el orden de `sortActivityRows`.
 */
export function groupActivitiesByDay(rows: ImportActivityRow[], tz: string): ActivityDayGroup[] {
  const byDate = new Map<string | null, ImportActivityRow[]>()
  for (const r of rows) {
    let date = r.date
    if (!date && r.scheduled_at) {
      const dt = DateTime.fromISO(r.scheduled_at, { zone: 'utc' }).setZone(tz)
      date = dt.isValid ? dt.toISODate() : null
    }
    const list = byDate.get(date ?? null)
    if (list) list.push(r)
    else byDate.set(date ?? null, [r])
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b)))
    .map(([date, list]) => ({ date, rows: sortActivityRows(list) }))
}

/** Documento de origen de una fila ("Abrir documento" lo descarga con el token, vía `apiClient`). */
export interface ImportSourceDocument {
  tourUuid: string
  uuid: string
  filename: string
}

export type ActivityStatus =
  | 'new'
  | 'duplicate'
  | 'possible_duplicate'
  | 'duplicate_in_draft'
  | 'replace'
  | 'skipped'
  | 'duplicate_kept'
  | 'duplicate_in_draft_kept'
  // F3: filas de calendario ya importadas
  | 'updated_in_source'
  | 'updated_conflict'
  | 'updated_kept'
  | 'cancelled_in_source'
  | 'cancelled_kept'
  | 'cancel'
  // F4: duplicado de un import manual que se vinculará a la hoja (`match.link`, `skip`)
  | 'duplicate_link'
  // F4: fila reescrita en la hoja que no se parece a la actividad (`match.weak`), sin decidir
  | 'updated_weak'

/** La fila sale de un calendario (`.ics` subido o suscripción iCal). */
export function isCalendarRow(r: Pick<ImportActivityRow, 'source_ref'>): boolean {
  return r.source_ref?.kind === 'ics'
}

/** El evento del calendario ya importado cambió (`updated_in_source`). */
export function isCalendarChangeRow(r: Pick<ImportActivityRow, 'match'>): boolean {
  return r.match?.status === 'updated_in_source'
}

/** El evento del calendario ya importado se canceló o desapareció (`cancelled_in_source`). */
export function isCalendarCancelRow(r: Pick<ImportActivityRow, 'match'>): boolean {
  return r.match?.status === 'cancelled_in_source'
}

// ─── Hoja de Google (F4) ──────────────────────────────────────────────────────

/** La fila (de actividad o de equipo) sale de una hoja de Google vinculada. */
export function isSheetRow(r: { source_ref?: Pick<ImportSourceRef, 'kind'> | null }): boolean {
  return r.source_ref?.kind === 'gsheet'
}

/**
 * Duplicado de una actividad importada a mano (o manual) que, al confirmar con `skip`, se vinculará
 * a la hoja (`match.link`). Con `create` ("No vincular") se crea como nueva.
 */
export function isSheetLinkRow(r: Pick<ImportActivityRow, 'match'>): boolean {
  return r.match?.link === true && r.match.status === 'duplicate'
}

/** Número de fila de la hoja: `row_number` o, si falta, el de `row` ("Itinerario!12" → 12). */
export function sheetRowNumber(
  s: Pick<ImportSourceRef, 'row' | 'row_number'> | null | undefined
): number | null {
  if (!s) return null
  if (typeof s.row_number === 'number' && Number.isInteger(s.row_number) && s.row_number > 0) {
    return s.row_number
  }
  const m = /!(\d+)$/.exec(s.row ?? '')
  return m ? Number(m[1]) : null
}

/**
 * Fila de la hoja reescrita en su sitio con otro contenido (`updated_in_source` + `match.weak`):
 * emparejada solo por posición, el TM decide si sustituye la actividad o la mantiene.
 */
export function isSheetWeakRow(r: Pick<ImportActivityRow, 'match'>): boolean {
  return r.match?.status === 'updated_in_source' && r.match.weak === true
}

/** Motivo de una retirada de hoja (`match.reason`); `row_removed` si no llega. */
export function sheetCancelReason(r: Pick<ImportActivityRow, 'match'>): 'row_removed' | 'slot_gone' {
  return r.match?.reason === 'slot_gone' ? 'slot_gone' : 'row_removed'
}

/**
 * Fila de cancelación del calendario cuya actividad ya no existe o ya está cancelada: el backend
 * la deja en `new` (por `uid`, sin actividad) o `duplicate` y nunca la crea ni la cancela, así que
 * "Editar" y "Recuperar" no harían nada. Se reconoce por su `source_ref.row` (`r<n>`: retirada
 * del feed) o por `new` con `by="uid"` (un evento `CANCELLED` sin actividad viva); `raw.cancel`
 * no llega al front. Limitación: un evento `CANCELLED` (`e<n>`) cuya actividad se canceló en
 * Giras llega como `duplicate` normal y no se distingue.
 */
export function isCalendarCancelGone(r: Pick<ImportActivityRow, 'source_ref' | 'match'>): boolean {
  if (!isCalendarRow(r) || isCalendarCancelRow(r)) return false
  if (/^r\d+$/.test(r.source_ref?.row ?? '')) return true
  return r.match?.status === 'new' && r.match?.by === 'uid'
}

/**
 * Estado de la fila. Un duplicado seguro (`duplicate`, `duplicate_in_draft`) que el usuario recupera
 * (`create`) conserva su insignia (`*_kept`) y el resolutor de duplicado. F3: "Cambió en el
 * calendario" (con conflicto, por decidir hasta elegir) y "Cancelada en el calendario" (por decidir
 * hasta elegir "Cancelar actividad" o "Mantener").
 */
export function activityStatus(r: ImportActivityRow): ActivityStatus {
  if (r.action === 'cancel') return 'cancel'
  if (isCalendarCancelRow(r)) return activityNeedsAction(r) ? 'cancelled_in_source' : 'cancelled_kept'
  if (isCalendarChangeRow(r)) {
    if (r.match.weak && r.needs_action) return 'updated_weak'
    if (r.action === 'skip') return 'updated_kept'
    if (r.match.conflict && r.needs_action) return 'updated_conflict'
    if (r.action === 'replace') return 'updated_in_source'
  }
  if (r.action === 'replace') return 'replace'
  const status = r.match?.status
  if (r.action === 'skip' && isSheetLinkRow(r)) return 'duplicate_link'
  if (r.action === 'skip') {
    if (status === 'duplicate') return 'duplicate'
    if (status === 'duplicate_in_draft' || r.duplicate_of) return 'duplicate_in_draft'
    return 'skipped'
  }
  if (status === 'duplicate') return 'duplicate_kept'
  if (status === 'duplicate_in_draft' || r.duplicate_of) return 'duplicate_in_draft_kept'
  // "Crear igualmente" ya decidido (`reviewed`): se crea como nueva.
  if (status === 'possible_duplicate' && !r.reviewed) return 'possible_duplicate'
  return 'new'
}

/**
 * Clave i18n del estado de la fila (`importer.activityStatus.*`). F4: en filas de hoja, los textos
 * de cambio y retirada son "de la hoja" (`slot_gone`: "La fila ya no incluye esta actividad").
 */
export function activityStatusKey(r: ImportActivityRow): string {
  const status = activityStatus(r)
  // Solo las hojas emparejan por posición: siempre texto "de la hoja".
  if (status === 'updated_weak') return 'importer.activityStatus.updated_sheet_weak'
  if (isSheetRow(r)) {
    if (status === 'updated_in_source') return 'importer.activityStatus.updated_in_sheet'
    if (status === 'updated_conflict') return 'importer.activityStatus.updated_sheet_conflict'
    if (status === 'cancelled_in_source') {
      return sheetCancelReason(r) === 'slot_gone'
        ? 'importer.sheetCancel.slot_gone'
        : 'importer.activityStatus.removed_in_sheet'
    }
  }
  return `importer.activityStatus.${status}`
}

const ACTIVITY_ISSUES = new Set([
  'month_inferred',
  'replace_target_changed',
  'time_missing',
  'time_unverified',
  'time_assumed',
  'date_missing',
  'date_unverified',
  'year_assumed',
  'date_ambiguous_dmy',
  'weekday_mismatch',
  'outside_tour',
  'timezone_inherited',
  'type_uncertain',
  'flight_number_invalid',
  'ocr_uncertain',
  'partial_row',
  'in_past',
  'checkout_inferred',
  // F5a: fecha de la celda de la hoja (no del texto que leyó la IA), informativo.
  'date_from_cell',
  // F5b-2: fila editada que la relectura no ha vuelto a encontrar (se conserva), informativo.
  'reextract_kept',
  // Propuestas (fase 1): check-in propuesto sin hotel (bloqueo duro). `proposed_by_rules` no tiene
  // texto: lo cuenta la insignia "Propuesta".
  'hotel_name_missing',
])

/**
 * Clave i18n de un issue de actividad, o `null` si no tiene texto propio (`possible_duplicate` lo
 * cuenta el estado; uno desconocido no se pinta nunca en crudo).
 */
export function activityIssueKey(code: string): string | null {
  return ACTIVITY_ISSUES.has(code) ? `importer.activityIssues.${code}` : null
}

const TZ_SOURCES = new Set<ImportTimezoneSource>([
  'iata',
  'city',
  'airports',
  'country',
  'geocoding',
  'ai_hint',
  'tour',
  'user',
  'ics',
  'ics_calendar',
  'gsheet',
  'proposal',
])

/** Clave i18n de por qué la fila tiene esa zona (`importer.tzSource.*`). */
export function timezoneSourceKey(source: string | null | undefined): string | null {
  return source && TZ_SOURCES.has(source as ImportTimezoneSource)
    ? `importer.tzSource.${source}`
    : null
}

/** `HH:mm` local de un instante UTC en `tz` (`""` si no hay instante o no es válido). */
export function formatLocalTime(iso: string | null | undefined, tz: string): string {
  if (!iso) return ''
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(tz)
  return dt.isValid ? dt.toFormat('HH:mm') : ''
}

/** Fecha local corta ("mié 3 dic") de un instante UTC en `tz`. */
export function formatLocalDate(iso: string | null | undefined, tz: string, locale = 'es'): string {
  if (!iso) return ''
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(tz).setLocale(locale)
  return dt.isValid ? dt.toFormat('ccc d LLL') : ''
}

/** Fecha de calendario `YYYY-MM-DD` como "mié 3 dic" (sin zona: ya es local). */
export function formatDayLabel(date: string, locale = 'es'): string {
  const dt = DateTime.fromISO(date).setLocale(locale)
  return dt.isValid ? dt.toFormat('ccc d LLL') : date
}

/** Abreviatura de la zona en ese instante ("CET", "GMT-6"); la IANA si no hay instante. */
export function zoneShortName(tz: string, iso: string | null | undefined, locale = 'es'): string {
  const base = iso ? DateTime.fromISO(iso, { zone: 'utc' }) : DateTime.now()
  const dt = base.setZone(tz).setLocale(locale)
  if (!dt.isValid) return tz
  return dt.offsetNameShort ?? tz
}

const DAY_NUMBER_RE = /\b(day|d[ií]a|jour|tag|giorno|dia)\s*\d{1,3}\b/i

/**
 * Algún indicio de días numerados ("DAY 3", "Día 3"): el supuesto "Día 1 = …" solo tiene sentido
 * entonces. El contrato de la fila no trae `day_number`: se mira `date_source`, el "Día 1" ya fijado
 * y el texto de fecha o la cabecera de contexto.
 */
export function hasDayNumbers(
  rows: ImportActivityRow[],
  dayOneDate?: string | null
): boolean {
  if (dayOneDate) return true
  return rows.some(
    (r) =>
      r.date_source === 'day_number' ||
      DAY_NUMBER_RE.test(r.date_text ?? '') ||
      DAY_NUMBER_RE.test(r.source_ref?.context ?? '')
  )
}

const HOTEL_CODES = new Set(['hotel_checkin', 'hotel_checkout'])

export function isHotelRow(r: Pick<ImportActivityRow, 'activity_type_code'>): boolean {
  return HOTEL_CODES.has(r.activity_type_code)
}

/** Check-out emparejado de una estancia (la marca "Salida de {hotel}"). */
export function isPairedCheckout(r: ImportActivityRow): boolean {
  return r.activity_type_code === 'hotel_checkout' && !!r.pair_id
}

/** Hora local que se pinta: `start_time` (`HH:MM`) o, si no, la de `scheduled_at`. */
export function activityTime(r: ImportActivityRow): string {
  if (r.all_day) return ''
  return r.start_time || formatLocalTime(r.scheduled_at, r.timezone)
}

export interface DetectedActivitiesItem {
  key: string
  filename: string
  activities: number
}

/** Fuentes con actividades, agrupadas por documento (como `detectedTeam`). */
export function detectedActivities(
  job: Pick<ImportJob, 'detected'> | null | undefined
): DetectedActivitiesItem[] {
  const sources = (job?.detected && 'sources' in job.detected ? job.detected.sources : []) ?? []
  const byKey = new Map<string, DetectedActivitiesItem>()
  for (const s of sources) {
    if (!s.processed || s.deferred || !s.activities_found) continue
    const key = s.document_uuid ?? s.ref
    const item = byKey.get(key)
    if (item) item.activities += s.activities_found
    else byKey.set(key, { key, filename: s.filename, activities: s.activities_found })
  }
  return [...byKey.values()]
}

/** Filas por resolver del job: equipo (`needs_action`) y actividades (`activityNeedsAction`). */
export function pendingCounts(job: ImportJob | null | undefined): {
  team: number
  activities: number
  total: number
} {
  const team = (job?.draft?.team ?? []).filter((r) => r.needs_action).length
  const activities = (job?.draft?.activities ?? []).filter(activityNeedsAction).length
  return { team, activities, total: team + activities }
}

// ─── Propuestas de actividades (fase 1) ───────────────────────────────────────

/** Fila deducida por las reglas de Giras (`proposal`, o `client_id` `p:…` si no la trae). */
export function isRuleProposal(r: Pick<ImportActivityRow, 'client_id' | 'proposal'>): boolean {
  return !!r.proposal || r.client_id.startsWith('p:')
}

/** Check-in propuesto sin hotel y no omitido: bloquea la confirmación hasta escribirlo u omitirlo. */
export function isUndefinedCheckin(
  r: Pick<ImportActivityRow, 'client_id' | 'proposal' | 'action' | 'issues'>
): boolean {
  return isRuleProposal(r) && r.action !== 'skip' && r.issues.includes('hotel_name_missing')
}

/**
 * Motivo legible de una propuesta como clave i18n (`importer.proposals.reason.*`) con sus
 * parámetros, o `null` si la fila no trae `proposal`. Sin aeropuerto, la variante `…NoAirport`.
 */
export function proposalReason(
  r: Pick<ImportActivityRow, 'proposal'>
): { key: string; params: Record<string, string> } | null {
  const p = r.proposal
  if (!p?.reason_code) return null
  return proposalReasonKey(p.reason_code, p.reason_params)
}

/** Máximo de filas por `PATCH draft/` (`MAX_PATCH_ROWS` del backend). */
export const MAX_PATCH_ROWS = 300

/** Trozos de como mucho `MAX_PATCH_ROWS` parches, en orden. */
export function chunkPatches<T>(patches: T[], size = MAX_PATCH_ROWS): T[][] {
  const out: T[][] = []
  for (let i = 0; i < patches.length; i += size) out.push(patches.slice(i, i + size))
  return out
}

/** Cálculo de los parches de una acción en bloque sobre las propuestas, a partir de las filas. */
export type ProposalBulkBuilder = (rows: ImportActivityRow[]) => ImportActivityRowPatch[]

/** "Descartar todas": `skip` de las propuestas que no lo están. */
export function proposalSkipPatches(rows: ImportActivityRow[]): ImportActivityRowPatch[] {
  return rows
    .filter((r) => isRuleProposal(r) && r.action !== 'skip')
    .map((r) => ({ client_id: r.client_id, action: 'skip' }))
}

/** "Recuperar todas": `create` de las propuestas omitidas. */
export function proposalRestorePatches(rows: ImportActivityRow[]): ImportActivityRowPatch[] {
  return rows
    .filter((r) => isRuleProposal(r) && r.action === 'skip')
    .map((r) => ({ client_id: r.client_id, action: 'create' }))
}

/** "Omitir los check-ins por definir": `skip` de los check-ins propuestos sin hotel. */
export function undefinedCheckinSkipPatches(rows: ImportActivityRow[]): ImportActivityRowPatch[] {
  return rows
    .filter(isUndefinedCheckin)
    .map((r) => ({ client_id: r.client_id, action: 'skip' }))
}

// ─── Calendario (F3) ──────────────────────────────────────────────────────────

/** `activity_uuid` de las actividades que ya no están en el feed (`detected.ical.removed`). */
export function removedActivityUuids(job: Pick<ImportJob, 'detected'> | null | undefined): string[] {
  const d = job?.detected
  const removed = d && 'ical' in d ? (d.ical?.removed ?? []) : []
  return removed.map((x) => x.activity_uuid).filter(Boolean)
}

/**
 * `20261203T200000Z` (UTC), `20261203T200000` (local) o `20261203` (día) de `RECURRENCE-ID` como
 * fecha legible ("mié 3 dic 21:00"); en `tz` si es UTC. `""` si no se entiende.
 */
export function formatRecurrenceId(value: string | null | undefined, tz: string, locale = 'es'): string {
  if (!value) return ''
  const v = value.trim()
  const utc = v.endsWith('Z')
  const raw = utc ? v.slice(0, -1) : v
  const withTime = raw.includes('T')
  let dt = withTime
    ? DateTime.fromFormat(raw, "yyyyMMdd'T'HHmmss", { zone: utc ? 'utc' : tz })
    : DateTime.fromFormat(raw, 'yyyyMMdd', { zone: tz })
  if (!dt.isValid) return ''
  if (utc) dt = dt.setZone(tz)
  return dt.setLocale(locale).toFormat(withTime ? 'ccc d LLL HH:mm' : 'ccc d LLL')
}

const WARNING_CODES = new Set([
  'no_team_found',
  'rows_truncated',
  'sheet_truncated',
  'pdf_pages_truncated',
  'too_large_truncated',
  'no_content_found',
  'no_activities_found',
  'activity_rows_truncated',
  'block_truncated',
  'date_order_mixed',
  'ics_outside_window',
  'ics_series_truncated',
  'ics_cancelled_ignored',
  'ics_classification_unavailable',
  // F5b-2
  'reextract_failed',
  'second_pass_truncated',
  'reextract_truncated',
])

/** Clave i18n de un aviso del borrador (`importer.warnings.*`) o `null` si no tiene texto propio. */
export function warningKey(code: string | null | undefined): string | null {
  return code && WARNING_CODES.has(code) ? `importer.warnings.${code}` : null
}

// ─── Confirmar ────────────────────────────────────────────────────────────────

/**
 * Borrador de calendario: job de una suscripción (`calendar` o `source_kind="ical_sync"`) o con
 * filas de un `.ics`. Confirmarlo con todo "Mantener" no crea nada pero da por revisados sus
 * eventos (el backend los deja en `skipped`/`imported` y la suscripción deja de estar bloqueada).
 */
export function isCalendarJob(
  job: Pick<ImportJob, 'source_kind' | 'calendar' | 'draft'> | null | undefined
): boolean {
  if (!job) return false
  if (job.calendar || job.source_kind === 'ical_sync') return true
  return (job.draft?.activities ?? []).some(isCalendarRow)
}

/**
 * Job de una hoja de Google vinculada (F4): `sheet`, `source_kind="sheet_sync"` o filas de hoja.
 */
export function isSheetJob(
  job: Pick<ImportJob, 'source_kind' | 'sheet' | 'draft'> | null | undefined
): boolean {
  if (!job) return false
  if (job.sheet || job.source_kind === 'sheet_sync') return true
  return (job.draft?.activities ?? []).some(isSheetRow)
}

/**
 * Borrador de una fuente en vivo (calendario o hoja de Google, F3/F4): se puede confirmar sin
 * cambios para dar por revisadas sus filas (el backend las deja en `skipped`/`imported`).
 */
export function isLiveSourceJob(
  job: Pick<ImportJob, 'source_kind' | 'calendar' | 'sheet' | 'draft'> | null | undefined
): boolean {
  return isCalendarJob(job) || isSheetJob(job)
}

/**
 * `ready`, sin nada por resolver (equipo ni actividades) y con al menos una fila no omitida en
 * total. Se cuenta sobre las filas (no `summary.needs_action`) para incluir las actividades sin
 * instante, que el servidor rechazaría aunque no lleven `needs_action`. F3: un borrador de
 * calendario sin nada por resolver se puede confirmar aunque todo sea "Mantener" (`skip`). F4: lo
 * mismo con un borrador de hoja (y "Vincular" también es `skip`).
 */
export function canConfirm(job: ImportJob | null | undefined): boolean {
  if (!job || job.status !== 'ready' || !job.summary) return false
  if (pendingCounts(job).total > 0) return false
  if (isLiveSourceJob(job)) return true
  return (
    (job.draft?.team ?? []).some((r) => r.action !== 'skip') ||
    (job.draft?.activities ?? []).some((r) => r.action !== 'skip')
  )
}

// ─── Fuentes diferidas ────────────────────────────────────────────────────────

export interface DeferredItem {
  filename: string
  reason: ImportDeferredReason
  /** Solo en tramos de páginas de un PDF. */
  pages: number[] | null
}

/**
 * Una entrada por cada tramo de páginas de PDF diferido y otra por fuente diferida entera que no
 * traiga tramos.
 */
export function deferredSources(job: Pick<ImportJob, 'detected'> | null | undefined): DeferredItem[] {
  const sources = (job?.detected && 'sources' in job.detected ? job.detected.sources : []) ?? []
  const out: DeferredItem[] = []
  const seen = new Set<string>()
  for (const s of sources) {
    const pageSpans = (s.deferred_pages ?? []).filter((dp) => dp.pages.length)
    // Si la fuente trae sus tramos de páginas, ya dicen qué se aplaza y por qué: la línea de la
    // fuente entera los repetiría.
    if (s.deferred && s.deferred_reason && !pageSpans.length) {
      // Un PDF puede dar dos fuentes (texto y escaneada) diferidas por lo mismo: una sola línea.
      const key = `${s.document_uuid ?? s.filename}|${s.deferred_reason}`
      if (!seen.has(key)) {
        seen.add(key)
        out.push({ filename: s.filename, reason: s.deferred_reason, pages: null })
      }
    }
    for (const dp of pageSpans) {
      out.push({ filename: s.filename, reason: dp.reason, pages: [...dp.pages] })
    }
  }
  return out
}

/** `[3, 4, 5, 7]` → `"3-5, 7"`. */
export function pageRanges(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b)
  const parts: string[] = []
  let i = 0
  while (i < sorted.length) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
    parts.push(j === i ? `${sorted[i]}` : `${sorted[i]}-${sorted[j]}`)
    i = j + 1
  }
  return parts.join(', ')
}

// ─── Errores ──────────────────────────────────────────────────────────────────

/** Códigos con mensaje propio en `importer.errors.*` (del job y de la API). */
const ERROR_CODES = new Set([
  'ai_unavailable',
  'ai_bad_response',
  'file_unreadable',
  'timeout',
  'internal_error',
  'expired',
  'empty_import',
  'too_large',
  'too_many_active_imports',
  'tour_closed',
  'unmasked_disabled',
  'unresolved_rows',
  'already_confirmed',
  'job_not_ready',
  // PATCH draft/ (§5)
  'unknown_row',
  'invalid_contact',
  'invalid_email',
  'invalid_role',
  'invalid_region',
  'too_many_rows',
  'invalid_value',
  'tour_required',
  // F1c (spec 2026-12-06 §4.3): `primary_phone` que no es uno de los teléfonos de la fila
  'phone_not_in_row',
  // PATCH draft/ y confirm de actividades (F2 §3.6, §3.7)
  'invalid_action',
  'invalid_type',
  'invalid_timezone',
  'unknown_city',
  'date_required',
  'activity_gone',
  // PATCH draft/ del orden de las fechas (F5a §3.3.5)
  'unknown_source',
  'date_order_mixed',
  // POST reextract/ (F5b-2 §3.6.1)
  'reextract_not_supported',
  'reextract_limit',
  'reextract_budget_exhausted',
  'reextract_attempts_limit',
  'hints_required',
  'second_pass_unavailable',
  'sources_gone',
])

/** Errores de validación del archivo (`apps/core/validators.py`, `validate_tour_document_file`). */
const FILE_CODES = new Set([
  'invalid_document_format',
  'invalid_image_format',
  'image_validation_error',
  'invalid_excel_format',
  'invalid_csv_format',
  'invalid_csv_content',
  'invalid_ics_format',
  'invalid_ics_content',
  'invalid_pdf_format',
  'invalid_pdf_content',
  'pdf_validation_error',
  'file_too_large',
])

/** Clave i18n de un código de error del job o de la API; nunca el código crudo. */
export function errorKey(code: string | null | undefined): string {
  if (code && ERROR_CODES.has(code)) return `importer.errors.${code}`
  if (code && FILE_CODES.has(code)) return 'importer.errors.invalidFile'
  return 'importer.errors.generic'
}

/**
 * `client_id` de las filas a las que se refiere un error (`details.rows`: `unknown_row`,
 * `invalid_contact`, `invalid_email`, `invalid_role`, `unresolved_rows`). Envuelto o en plano.
 */
export function apiErrorRows(e: unknown): string[] {
  if (!(e instanceof ApiError) || !e.fieldErrors) return []
  const fe = e.fieldErrors as Record<string, unknown>
  const nested = fe.details
  const nestedRows =
    nested && typeof nested === 'object' && !Array.isArray(nested)
      ? (nested as Record<string, unknown>).rows
      : undefined
  const strings = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : typeof v === 'string' ? [v] : []
  return [...new Set([...strings(fe.rows), ...strings(nestedRows)])]
}

/** Clave i18n de un error de la API del importador (`details.code`, o por estado). */
export function importErrorKey(e: unknown): string {
  for (const code of apiErrorCodes(e)) {
    const key = errorKey(code)
    if (key !== 'importer.errors.generic') return key
  }
  if (e instanceof ApiError) {
    if (e.status === 0) return 'importer.errors.network'
    if (e.status === 403) return 'importer.errors.forbidden'
    if (e.status === 404) return 'importer.errors.notFound'
    if (e.status === 429) return 'importer.errors.throttled'
  }
  return 'importer.errors.generic'
}

// ─── Subida: validación previa ────────────────────────────────────────────────

export const IMPORT_MAX_FILES = 6
export const IMPORT_MAX_TOTAL_BYTES = 20 * 1024 * 1024
export const IMPORT_MAX_TEXT_CHARS = 20_000

const MB = 1024 * 1024

export type ImportFileKind = 'pdf' | 'excel' | 'csv' | 'ics' | 'image'

const KIND_BY_EXT: Record<string, ImportFileKind> = {
  pdf: 'pdf',
  xlsx: 'excel',
  xls: 'excel',
  csv: 'csv',
  ics: 'ics',
  jpg: 'image',
  jpeg: 'image',
  png: 'image',
  webp: 'image',
  gif: 'image',
  // HEIC/HEIF: solo si el navegador sabe decodificarla (`downscaleImage` la pasa a JPEG).
  heic: 'image',
  heif: 'image',
}

/** Tamaño máximo por tipo (el de imagen, ya reducida con `downscaleImage`). */
export const IMPORT_MAX_BYTES: Record<ImportFileKind, number> = {
  pdf: 15 * MB,
  excel: 20 * MB,
  csv: 10 * MB,
  ics: 5 * MB,
  image: 5 * MB,
}

export function importFileKind(file: Pick<File, 'name' | 'type'>): ImportFileKind | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (KIND_BY_EXT[ext]) return KIND_BY_EXT[ext]
  if (file.type.startsWith('image/')) return 'image'
  return null
}

export type ImportFileProblem =
  | { code: 'fileType'; file: string }
  | { code: 'fileTooLarge'; file: string; mb: number }
  | { code: 'tooManyFiles' }
  | { code: 'too_large' }

/**
 * Comprueba tipos, tamaño por tipo, número de archivos y total. Se llama con las imágenes ya
 * reducidas. Devuelve el primer problema o `null`.
 */
export function validateImportFiles(files: Pick<File, 'name' | 'type' | 'size'>[]): ImportFileProblem | null {
  if (files.length > IMPORT_MAX_FILES) return { code: 'tooManyFiles' }
  let total = 0
  for (const f of files) {
    const kind = importFileKind(f)
    if (!kind) return { code: 'fileType', file: f.name }
    const max = IMPORT_MAX_BYTES[kind]
    if (f.size > max) return { code: 'fileTooLarge', file: f.name, mb: Math.round(max / MB) }
    total += f.size
  }
  if (total > IMPORT_MAX_TOTAL_BYTES) return { code: 'too_large' }
  return null
}

/** Hay algún `.ics` entre los archivos (F3: pista neutra en la subida, ya no "llegará pronto"). */
export function hasIcs(files: Pick<File, 'name' | 'type'>[]): boolean {
  return files.some((f) => importFileKind(f) === 'ics')
}

// ─── Relectura (F5b-2 §4.5) ───────────────────────────────────────────────────

/**
 * "Volver a leer" se ofrece (aunque esté agotado): `file`, `text` o `sheet_sync` (no calendarios,
 * D-F5b-14), `ready`, con `reextract` en el detalle (sin él, el backend aún no lo ofrece) y sin
 * relectura en curso. Solo para admins de la gira (`isAdmin`).
 */
export function reextractOffered(
  job: Pick<ImportJob, 'status' | 'source_kind' | 'reextract'> | null | undefined,
  isAdmin: boolean
): boolean {
  const r = job?.reextract
  if (!job || !r || !isAdmin) return false
  if (job.status !== 'ready' || r.running) return false
  return IMPORT_REEXTRACT_SOURCE_KINDS.includes(job.source_kind)
}

/** Sin relecturas: máximo alcanzado, presupuesto agotado o intentos agotados. */
export function reextractLimitReached(r: ImportJob['reextract'] | null | undefined): boolean {
  if (!r) return false
  if (r.count >= r.max || r.budget_exhausted) return true
  return typeof r.max_attempts === 'number' && (r.attempts ?? 0) >= r.max_attempts
}

/**
 * "Te quedan N relecturas": lo menor entre `max - count` (relecturas buenas) y
 * `max_attempts - attempts` (intentos, también los fallidos); nunca negativo.
 */
export function reextractRemaining(r: ImportJob['reextract'] | null | undefined): number {
  if (!r) return 0
  const byAttempts = (r.max_attempts ?? Infinity) - (r.attempts ?? 0)
  return Math.max(0, Math.min(r.max - r.count, byAttempts))
}

/** Se puede lanzar ya: se ofrece y no ha llegado a ningún límite. */
export function canReextractJob(
  job: Pick<ImportJob, 'status' | 'source_kind' | 'reextract'> | null | undefined,
  isAdmin: boolean
): boolean {
  return reextractOffered(job, isAdmin) && !reextractLimitReached(job?.reextract)
}

/**
 * Fila que se puede volver a leer (C7): `a{n}` o `t{n}` con su propia fila en el documento. Quedan
 * fuera las derivadas (check-out emparejado `a7o`, propuestas `p:…`), las de calendario y las que
 * proponen cancelar algo que ya no está en la hoja o el feed.
 */
export function isReextractableRow(row: ImportTeamRow | ImportActivityRow): boolean {
  if ('activity_type_code' in row) {
    if (!/^a\d+$/.test(row.client_id)) return false
    if (isCalendarRow(row) || isCalendarCancelRow(row)) return false
    return !!row.source_ref?.row
  }
  return /^t\d+$/.test(row.client_id)
}

/** `client_id` de las filas de `rows` que se pueden volver a leer, en orden. */
export function reextractableIds(rows: (ImportTeamRow | ImportActivityRow)[]): string[] {
  return rows.filter(isReextractableRow).map((r) => r.client_id)
}

/**
 * Filas releídas por la última relectura (`detected.reextract.rows`, lista de `client_id`) o, si no
 * lo trae, las pedidas (`client_ids`). `null` si no se sabe (relectura de todo sin recuento).
 */
export function reextractedRowsCount(job: Pick<ImportJob, 'detected'> | null | undefined): number | null {
  const d = job?.detected
  const r = d && 'reextract' in d ? d.reextract : undefined
  if (!r) return null
  if (Array.isArray(r.rows)) return r.rows.length
  if (r.scope === 'rows' && r.client_ids?.length) return r.client_ids.length
  return null
}

/** La última relectura ha fallado (`reextract.failed`, o el aviso `reextract_failed`). */
export function reextractFailed(job: Pick<ImportJob, 'reextract' | 'draft'> | null | undefined): boolean {
  if (!job) return false
  if (job.reextract?.failed) return true
  return (job.draft?.warnings ?? []).some((w) => w.code === 'reextract_failed')
}

/** Error de `reextract` como clave i18n con parámetros (nunca el código crudo). */
export function reextractErrorText(
  e: unknown,
  fallbackMax: number | null = null,
  fallbackMaxAttempts: number | null = null
): { key: string; params: Record<string, string | number> } {
  const codes = apiErrorCodes(e)
  const limit = ['reextract_limit', 'reextract_attempts_limit'].find((c) => codes.includes(c))
  if (limit) {
    let max: unknown = null
    if (e instanceof ApiError && e.fieldErrors) {
      const details = (e.fieldErrors as Record<string, unknown>).details
      if (details && typeof details === 'object' && !Array.isArray(details)) {
        max = (details as Record<string, unknown>).max
      }
      max ??= (e.fieldErrors as Record<string, unknown>).max
    }
    if (Array.isArray(max)) max = max[0]
    const n = Number(max ?? (limit === 'reextract_limit' ? fallbackMax : fallbackMaxAttempts))
    return { key: `importer.errors.${limit}`, params: { max: Number.isFinite(n) ? n : '' } }
  }
  if (codes.includes('unknown_row')) return { key: 'importer.reextract.unknownRow', params: {} }
  const key = importErrorKey(e)
  if (key === 'importer.errors.throttled') return { key: 'importer.reextract.throttled', params: {} }
  return { key, params: {} }
}

// ─── Aplicado automáticamente (sincronización F3, spec 2026-12-19 §6.3) ───────

/** Cambio de hora o lugar que el backend aplicó solo: va al bloque de solo lectura, no a revisión. */
export function isAutoAppliedRow(r: Pick<ImportActivityRow, 'auto_applied'>): boolean {
  return r.auto_applied === true
}

/** `result.auto_applied` del job (0 si falta: jobs anteriores o sin aplicación automática). */
export function autoAppliedResultCount(result: unknown): number {
  if (!result || typeof result !== 'object') return 0
  const auto = (result as { auto_applied?: unknown }).auto_applied
  const n = auto && typeof auto === 'object' ? (auto as { count?: unknown }).count : undefined
  return typeof n === 'number' && n > 0 ? n : 0
}
