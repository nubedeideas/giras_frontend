import { ref } from 'vue'
import { apiClient, buildQuery } from '@/utils/apiClient'

// ─── Types ────────────────────────────────────────────────────────────────────
// Contrato de /api/integrations/import-jobs/ (spec 2026-11-22-importacion-f1-equipo.md, §3.4.6,
// §3.5, §3.7 y §5; ampliado con F2 en 2026-11-22-importacion-f2-actividades.md, §3.5.1, §3.5.8,
// §3.6, §3.7.1, §3.11 y §5; con F3 en 2026-11-23-importacion-f3-ics-ical.md, §4.1 y §5; y con F4
// en 2026-11-23-importacion-f4-google-sheets.md, §3.6.4, §4.1 y §5; F5b-2 (relectura y segunda pasada)
// en 2026-11-23-importacion-f5b-reextraer-unificar.md, §3.6, §3.7, §3.8 y §5).
// Errores envueltos con `details.code` (`apiErrorCodes`).

export type ImportJobStatus =
  | 'uploaded'
  | 'detecting'
  | 'extracting'
  | 'normalizing'
  | 'ready'
  | 'confirming'
  | 'done'
  | 'failed'
  | 'discarded'

/** Estados en los que el job sigue procesándose (el front sondea). */
export const IMPORT_PROCESSING_STATUSES: readonly ImportJobStatus[] = [
  'uploaded',
  'detecting',
  'extracting',
  'normalizing',
  'confirming',
]

/**
 * `subscription` (F3) solo se lee: lo pone el backend en los jobs de una suscripción iCal. Nunca se
 * envía (el backend responde 400 `invalid_value`), por eso no está en `IMPORT_ENTRY_POINTS`.
 */
export type ImportEntryPoint =
  | 'tour'
  | 'onboarding'
  | 'contacts'
  | 'activities'
  | 'dashboard'
  | 'subscription'

/** Entradas que el front puede enviar al crear un job (sin `subscription`). */
export type ImportSendableEntryPoint = Exclude<ImportEntryPoint, 'subscription'>

export const IMPORT_ENTRY_POINTS: readonly ImportSendableEntryPoint[] = [
  'tour',
  'onboarding',
  'contacts',
  'activities',
  'dashboard',
]

/**
 * Qué espera encontrar quien importa (F2 §3.11). Solo desempata la detección y ordena los bloques
 * de la revisión: nunca descarta contenido. `any` no se manda al backend (es su valor por defecto).
 */
export type ImportExpected = 'team' | 'itinerary' | 'any'

export const IMPORT_EXPECTED: readonly ImportExpected[] = ['team', 'itinerary', 'any']

/**
 * `source_kind` del job. F3: `ics_file` si todo lo subido es `.ics` y `ical_sync` en los jobs de
 * una suscripción iCal; F4: `sheet_sync` en los de una hoja de Google vinculada; `google_calendar`
 * queda para F5.
 */
export type ImportSourceKind =
  | 'file'
  | 'text'
  | 'ics_file'
  | 'ical_sync'
  | 'sheet_sync'
  | 'google_calendar'

/** Tipo de fuente del preproceso (§3.4.2). */
export type ImportSourceType =
  | 'spreadsheet'
  | 'csv'
  | 'text'
  | 'image'
  | 'pdf_text'
  | 'pdf_scan'
  | 'ics'
  // F4: filas de una hoja de Google vinculada (jobs `sheet_sync`).
  | 'gsheet'

export type ImportDocKind = 'team' | 'itinerary' | 'mixed' | 'calendar' | 'unknown'

/**
 * Motivo de una fuente (o tramo de páginas de un PDF) diferida (§3.5.1). F2 ya no produce
 * `itinerary_coming_soon`, pero se conserva para los jobs de F1.
 */
export type ImportDeferredReason =
  | 'calendar_coming_soon'
  | 'itinerary_coming_soon'
  | 'unmasked_disabled'
  | 'scan_pages_limit'
  | 'pdf_encrypted'
  | 'not_team'
  | 'file_unreadable'
  // F3 (§3.4.4): el `.ics` supera los límites de componentes.
  | 'ics_too_large'

/** `error_code` de un job fallido o descartado por la purga (§3.5.7). */
export type ImportJobErrorCode =
  | 'ai_unavailable'
  | 'ai_bad_response'
  | 'file_unreadable'
  | 'timeout'
  | 'internal_error'
  | 'expired'

/** Issues de una fila del equipo (§3.4.6, §3.4.5). */
export type ImportRowIssue =
  // Fix de pasaportes (§3.3): el "teléfono" puede ser un pasaporte o documento; bloquea hasta
  // que se edite el teléfono, se borre, se omita la fila o se dé por buena.
  | 'phone_maybe_document'
  | 'phone_invalid'
  | 'phone_missing'
  | 'phone_not_mobile'
  | 'phone_unresolved'
  | 'email_unresolved'
  | 'role_uncertain'
  | 'name_partial'
  | 'ocr_uncertain'
  | 'partial_row'
  | 'name_mismatch'
  | 'multiple_matches'
  | 'duplicate_in_draft'
  | 'multiple_people'
  | 'email_invalid'
  // F5b-2 (§3.6.3): fila editada que la relectura no ha vuelto a encontrar; se conserva.
  | 'reextract_kept'

export type ImportMatchStatus =
  | 'new'
  | 'existing'
  | 'existing_adds_info'
  | 'already_in_tour'
  | 'name_suggestion'

export type ImportRowAction = 'create' | 'link' | 'skip'

export type ImportPhoneStatus = 'valid' | 'not_mobile' | 'invalid' | 'missing'

/** `source_ref` de una fila: de qué archivo, hoja y fila sale. */
export interface ImportSourceRef {
  /** `ref` de la fuente en `detected.sources` ("d1:Crew", "text", "img1"...). */
  source: string
  document_uuid: string | null
  filename: string
  sheet: string | null
  /** "Crew!12", "CSV!4", "L3", "p2:L7", "img1:3"... */
  row: string
  kind: ImportSourceType
  // F4 (§3.6.3): solo en filas de una hoja de Google (`kind: 'gsheet'`), de equipo y de actividad.
  /** `sheetId` de la pestaña. */
  gid?: number
  /** Fila de la hoja (1-based). */
  row_number?: number
}

/**
 * `source_ref` de una fila de actividad (F2 §3.5.8): añade página, el texto original de la fila
 * (`snippet`, sin enmascarar, máx. 300 caracteres; vacío en fotos y escaneados) y la cabecera de día
 * que la IA usó como contexto.
 */
export interface ImportActivitySourceRef extends ImportSourceRef {
  page: number | null
  snippet: string
  context: string | null
  // F3 (§4.1): solo en filas de calendario (`kind: 'ics'`).
  /** UID del evento del calendario. */
  uid?: string
  /** `20261203T200000Z` o `20261203` en una repetición; null en eventos sueltos. */
  recurrence_id?: string | null
  /** `SEQUENCE` del evento (informativo). */
  sequence?: number
}

/** Candidato de `match.candidates` (contrato real del backend tras la integración de F1). */
export interface ImportMatchCandidate {
  contact_uuid: string
  contact_name: string
  contact_phone: string | null
  contact_email?: string | null
  is_confirmed?: boolean
}

export interface ImportRowMatch {
  status: ImportMatchStatus
  /** `user` cuando el usuario ha elegido el contacto (`link_contact_uuid`). */
  by: 'phone' | 'email' | 'user' | null
  contact_uuid: string | null
  contact_name: string | null
  contact_phone: string | null
  candidates: ImportMatchCandidate[]
}

/** Fila de `draft.team[]` (§3.4.6). */
export interface ImportTeamRow {
  client_id: string
  source_ref: ImportSourceRef
  entity_type: 'person' | 'company'
  first_name: string
  last_name: string
  company: string
  display_name: string
  /** Puesto tal como venía en la hoja ("Monitores", "FOH"...). */
  role_text: string
  role_slug: string | null
  role_uuid: string | null
  role_name: string | null
  is_artist: boolean
  /** E.164 si es válido; si no, vacío o null. */
  phone: string | null
  phone_raw: string
  phone_status: ImportPhoneStatus
  extra_phones: string[]
  email: string
  extra_emails: string[]
  in_group: boolean
  in_group_default: boolean
  /** Ya está en el Equipo de la gira: la casilla "en el grupo" no aplica. */
  already_in_group: boolean
  match: ImportRowMatch
  action: ImportRowAction
  link_contact_uuid: string | null
  ai_confidence: number
  confidence: number
  issues: ImportRowIssue[]
  /** `client_id` de la primera fila con el mismo teléfono o email (`duplicate_in_draft`). */
  duplicate_of?: string | null
  needs_action: boolean
  reviewed: boolean
  edited: boolean
  // `user_action` y `phone_edited` son internos del borrador: el serializer no los expone.
}

export interface ImportPdfPages {
  total: number
  text: number[]
  scanned: number[]
  team: number[]
  /** F2: páginas de itinerario. Ausente en jobs de F1. */
  itinerary?: number[]
}

export interface ImportDeferredPages {
  pages: number[]
  reason: ImportDeferredReason
}

/** Fuente de `detected.sources[]` (§3.5.1). */
export interface ImportDetectedSource {
  ref: string
  document_uuid: string | null
  filename: string
  kind: ImportSourceType
  sheet: string | null
  doc_kind: ImportDocKind
  processed: boolean
  deferred: boolean
  deferred_reason: ImportDeferredReason | null
  /** Solo en fuentes `pdf_text`/`pdf_scan`. */
  pages?: ImportPdfPages
  /** Solo en fuentes `pdf_text`/`pdf_scan`. */
  deferred_pages?: ImportDeferredPages[]
  rows_scanned: number
  truncated: boolean
  people_found: number
  /** F2. Ausente en jobs de F1. */
  activities_found?: number
}

/** Evento ya importado que desapareció del feed (F3 §3.8.2): su fila propone cancelarlo. */
export interface ImportDetectedIcalRemoved {
  key: string
  activity_uuid: string
  summary: string
}

/** `detected.ical` de un job de suscripción (F3 §3.8.2). Solo en `source_kind="ical_sync"`. */
export interface ImportDetectedIcal {
  subscription_uuid: string
  name: string
  keys?: string[]
  removed?: ImportDetectedIcalRemoved[]
  new?: number
  changed?: number
  cancelled?: number
}

/**
 * F5b-2 (§3.6.1, §3.6.3): última relectura pedida (`detected.reextract`). `done_at` nulo mientras
 * dura; `rows` (filas releídas) llega al terminar. Las pistas no se leen en el front.
 */
export interface ImportDetectedReextract {
  id: string
  scope: ImportReextractScope
  client_ids?: string[]
  second_pass: boolean
  at: string
  done_at: string | null
  /** `client_id` de las filas releídas (puede ir vacía con `scope=all`). */
  rows?: string[]
  failed?: boolean
}

export interface ImportDetected {
  sources: ImportDetectedSource[]
  /** F2: lo que pidió la entrada al crear el job (`any` por defecto). Ausente en jobs de F1. */
  expected?: ImportExpected
  /** F3: solo en jobs de una suscripción iCal. */
  ical?: ImportDetectedIcal
  /** F5b-2: solo en jobs que se han vuelto a leer. */
  reextract?: ImportDetectedReextract
}

export type ImportWarningCode =
  | 'no_team_found'
  | 'rows_truncated'
  | 'sheet_truncated'
  | 'pdf_pages_truncated'
  | 'too_large_truncated'
  // F2 (§3.4, §3.5.2, §3.5.9)
  | 'no_content_found'
  | 'no_activities_found'
  | 'activity_rows_truncated'
  | 'block_truncated'
  | 'date_order_mixed'
  // F5a (§3.3.3): el orden elegido (usuario u hoja) contradice las fechas de una fuente.
  | 'date_order_contradicted'
  // F3 (§3.4.4)
  | 'ics_outside_window'
  | 'ics_series_truncated'
  | 'ics_cancelled_ignored'
  | 'ics_classification_unavailable'
  // F5b-2 (§3.6.3, §3.7): la relectura falló (borrador sin cambios) o la segunda pasada se cortó
  // por el tope de coste.
  | 'reextract_failed'
  | 'second_pass_truncated'
  // Topes de gasto: la relectura se cortó por el tope de coste; aplicó lo leído y dejó el resto.
  | 'reextract_truncated'

/** Aviso de `draft.warnings[]` (§3.5.2): código con parámetros opcionales. */
export interface ImportWarning {
  code: ImportWarningCode
  limit?: number
  source?: string
  /** F3: eventos afectados (`ics_outside_window`, `ics_series_truncated`, `ics_cancelled_ignored`). */
  count?: number
  /** F5a `date_order_contradicted`: orden elegido y el que dicen las fechas de `source`. */
  chosen?: ImportDateOrder
  detected?: ImportDateOrder
}

export type ImportDateOrder = 'dmy' | 'mdy' | 'ymd'

/**
 * F5a (§3.3.1): de dónde sale el orden de las fechas de una fuente, de más a menos fuerte.
 * `locale` y `language` marcan las fechas ambiguas como dudosas (`date_ambiguous_dmy`).
 */
export type ImportDateOrderSource =
  | 'user'
  | 'subscription'
  | 'detected'
  | 'tour'
  | 'inferred'
  | 'locale'
  | 'language'

/** Ajuste guardado de la gira (`Tour.date_order`) o de la hoja (`SheetSubscription.date_order`). */
export type DateOrderSetting = 'auto' | 'dmy' | 'mdy'

/** F5a: orden de una fuente (`assumptions.date_orders[source]`, clave = `source_ref.source`). */
export interface ImportSourceDateOrder {
  order: ImportDateOrder
  source: ImportDateOrderSource
  /** La fuente trae pistas de los dos órdenes, o lo elegido contradice sus fechas. */
  conflict: boolean
  /** Orden que dicen las propias fechas de la fuente; `null` si no lo deciden. */
  detected?: ImportDateOrder | null
  /** Archivo y hoja ("Vuelos.xlsx · Hoja1"); en `sheet_sync`, el título de la pestaña. */
  label: string
}

/** F5a: lo guardado para la casilla "Recordar" (`scope` `subscription` en jobs `sheet_sync`). */
export interface ImportDateOrderSaved {
  scope: 'tour' | 'subscription' | null
  value: DateOrderSetting
}

/**
 * F5b-1 (§3.5, D-F5b-10): orden guardado **ahora** en la gira (`Tour.date_order`) o, en jobs
 * `sheet_sync`, en la hoja vinculada (`SheetSubscription.date_order`), leído en cada respuesta del
 * detalle. No cambia `date_order_saved` ni el borrador.
 */
export interface ImportDateOrderLive {
  scope: 'tour' | 'subscription'
  value: DateOrderSetting
}

export type ImportTimezoneSource =
  | 'iata'
  | 'city'
  | 'airports'
  | 'country'
  | 'geocoding'
  | 'ai_hint'
  | 'tour'
  | 'user'
  // F3: zona del evento (`TZID`) o, en eventos flotantes, la del calendario (`X-WR-TIMEZONE`).
  | 'ics'
  | 'ics_calendar'
  // F4: filas de cancelación de una hoja de Google (zona de la actividad existente).
  | 'gsheet'
  // Propuestas de actividades (fase 1): la zona de la actividad de la que sale la propuesta.
  | 'proposal'

/** Zona resuelta de una ciudad del job (`assumptions.cities[city_key]`, F2 §3.5.1). */
export interface ImportCityTz {
  label: string
  /** ISO 3166-1 alfa-2 o null si no se sabe. */
  country: string | null
  timezone: string
  source: ImportTimezoneSource
  candidates: string[]
}

/**
 * Supuestos del job (F1 + F2 §3.5.1). Las claves de F2 son opcionales porque los jobs de F1 solo
 * traen la región.
 */
export interface ImportAssumptions {
  /** ISO 3166-1 alfa-2. */
  default_region: string
  default_region_source: 'tour_timezone' | 'fallback' | 'user'
  year?: number
  year_source?: 'tour' | 'user'
  date_order?: ImportDateOrder
  /** El de la fuente si todas coinciden; si no, el de la que tiene más fechas numéricas. */
  date_order_source?: ImportDateOrderSource
  /** F5a: alguna fuente en conflicto. */
  date_order_conflict?: boolean
  /** F5a (§3.3.4): solo las fuentes con alguna fecha numérica. */
  date_orders?: Record<string, ImportSourceDateOrder>
  /** F5a: las fuentes no usan todas el mismo orden. */
  date_order_mixed?: boolean
  /** F5a: ajuste guardado en la gira o en la hoja vinculada (solo lectura). */
  date_order_saved?: ImportDateOrderSaved
  default_timezone?: string
  default_timezone_source?: 'tour' | 'user'
  /** `YYYY-MM-DD` del "Día 1" o null. */
  day_one_date?: string | null
  /** Origen del "Día 1" (usuario o inferido de las filas); el contrato no cierra los valores. */
  day_one_source?: string | null
  /** `HH:MM`. */
  hotel_checkin_time?: string
  hotel_checkout_time?: string
  /** Clave `ciudad|país` ("madrid|es"). */
  cities?: Record<string, ImportCityTz>
}

// ─── Actividades (F2 §3.5.8) ─────────────────────────────────────────────────

/** Issues de una fila de actividad (§3.5.7). `in_past` es un booleano aparte, no un issue. */
export type ImportActivityIssue =
  | 'month_inferred'
  | 'replace_target_changed'
  | 'time_missing'
  | 'time_unverified'
  | 'time_assumed'
  | 'date_missing'
  | 'date_unverified'
  | 'year_assumed'
  | 'date_ambiguous_dmy'
  | 'weekday_mismatch'
  | 'outside_tour'
  | 'timezone_inherited'
  | 'type_uncertain'
  | 'flight_number_invalid'
  | 'ocr_uncertain'
  | 'partial_row'
  | 'possible_duplicate'
  // F3: salida de hotel deducida del fin del evento del calendario.
  | 'checkout_inferred'
  // F5a: fecha tomada de la celda de fecha de la hoja (informativo).
  | 'date_from_cell'
  // F5b-1 (§3.4): prueba, montaje o desmontaje sin lugar que hereda el recinto del show del mismo
  // día y ciudad (`metadata.venue_name`); informativo.
  | 'venue_from_show'
  // F5b-1 (§3.5): fila sin fecha que toma la de la fila anterior del grupo (−0,1, a revisar).
  | 'date_from_previous_row'
  // F5b-2 (§3.6.3): fila editada que la relectura no ha vuelto a encontrar; se conserva (informativo).
  | 'reextract_kept'
  // Propuestas (fase 1): check-in propuesto sin hotel. Bloqueo duro: `reviewed` no lo resuelve;
  // se resuelve con `fields.hotel_name` o con `action='skip'`.
  | 'hotel_name_missing'
  // Propuestas (fase 1): fila deducida por las reglas de Giras (informativo, sin texto propio).
  | 'proposed_by_rules'

export type ImportActivityMatchStatus =
  | 'new'
  | 'duplicate'
  | 'possible_duplicate'
  | 'duplicate_in_draft'
  // F3 (§3.6): el evento del calendario ya importado cambió o se canceló/desapareció.
  | 'updated_in_source'
  | 'cancelled_in_source'

/** F3: `cancel` solo en filas `cancelled_in_source` (cancela la actividad como la manual). */
export type ImportActivityAction = 'create' | 'skip' | 'replace' | 'cancel'

/**
 * F3: `ics` = fecha y hora tomadas tal cual del calendario. F4: `gsheet` = filas de cancelación de
 * una hoja de Google (fecha y hora de la actividad existente).
 */
export type ImportActivityDateSource =
  | 'text'
  | 'year_assumed'
  | 'day_number'
  | 'user'
  | 'ics'
  | 'gsheet'
  // F5a: fecha tomada de la celda de fecha de la hoja (issue `date_from_cell`).
  | 'cell'
  // F5b-1: la fila no traía fecha y se toma la de la fila anterior del mismo grupo.
  | 'previous_row'
  // Propuestas (fase 1): fecha y hora calculadas por la regla a partir de su ancla.
  | 'proposal'

/** Campos que cambiaron en el calendario respecto a la actividad importada (F3). */
export type ImportActivityChangedField = 'scheduled_at' | 'end_at' | 'title' | 'location_name'

/** Coincidencia con una actividad existente de la gira (§3.5.6). */
export interface ImportActivityMatch {
  status: ImportActivityMatchStatus
  /**
   * F3: `uid` (mismo evento ya importado de un `.ics`) o `uid_google` (ya sincronizado por Google).
   * F4: `sheet_row` (la misma fila de la hoja ya importada).
   */
  by:
    | 'flight'
    | 'hotel'
    | 'type_time_title'
    | 'type_day'
    | 'uid'
    | 'uid_google'
    | 'sheet_row'
    | null
  activity_uuid: string | null
  activity_title: string | null
  /** ISO UTC. */
  activity_scheduled_at: string | null
  activity_type_code: string | null
  activity_external_source: string | null
  /** F3, solo con `updated_in_source`. */
  changed_fields?: ImportActivityChangedField[]
  /** F3: la actividad se editó en Giras después de importarla (pide decisión). */
  conflict?: boolean
  /** F4: duplicado de un import manual que, al confirmar, se vinculará a la hoja. */
  link?: boolean
  /**
   * F4, solo con `updated_in_source` de una hoja: la fila heredó la clave solo por posición (se
   * reescribió en su sitio con otro contenido). Llega con `skip` y `needs_action` hasta que el TM
   * elige "Sustituir" o "Mantener la actual" (§3.5.2 bis).
   */
  weak?: boolean
  /**
   * F4, solo con `cancelled_in_source` de una hoja: la fila ya no está (`row_removed`) o la fila
   * sigue pero ya no da esta actividad (`slot_gone`).
   */
  reason?: 'row_removed' | 'slot_gone'
}

export interface ImportAirport {
  code: string
  name: string
  city: string
}

/**
 * `metadata` de la fila (la que irá a `Activity.metadata`). Claves según el tipo: vuelos
 * (`flight_number`, `airline`, `booking_reference`, aeropuertos) y hoteles (`hotel_name`,
 * `confirmation_number`, `check_in_time`, `check_out_time`).
 */
export interface ImportActivityMetadata {
  flight_number?: string
  airline?: string
  booking_reference?: string
  departure_airport?: ImportAirport
  arrival_airport?: ImportAirport
  hotel_name?: string
  confirmation_number?: string
  check_in_time?: string
  check_out_time?: string
  /**
   * F5b-1 (§3.4): recinto del show (sigue a `location_name`) y su ciudad; también en prueba,
   * montaje y desmontaje que lo heredan (issue `venue_from_show`).
   */
  venue_name?: string
  venue_city?: string
  [key: string]: unknown
}

// ─── Propuestas de actividades (fase 1, spec 2026-11-29 §4.1) ────────────────

export type ImportRuleProposalKey =
  | 'flight_arrival_transfer'
  | 'flight_arrival_checkin'
  | 'flight_departure_transfer'
  | 'venue_inbound_transfer'
  | 'venue_return_transfer'

export type ImportProposalReason =
  | 'flight_arrival'
  | 'no_hotel_after_arrival'
  | 'flight_departure'
  | 'before_event'
  | 'after_event'

/** `draft.activities[].proposal` de GET /api/integrations/import-jobs/{uuid}/. */
export interface ImportRuleProposal {
  rule_key: ImportRuleProposalKey
  version: number
  /** `client_id` de la fila que la origina. */
  anchor: string
  reason_code: ImportProposalReason
  /** `time` HH:MM local del ancla; `airport` IATA o ''; `title` del ancla (≤ 80). */
  reason_params: { time: string; airport?: string; title?: string }
}

/** Fila de `draft.activities[]` (§3.5.8). Orden del servidor: por `scheduled_at`, sin fecha al final. */
export interface ImportActivityRow {
  /** `a…`; el check-out emparejado de un hotel lleva sufijo `o` (`a7o`). */
  client_id: string
  source_ref: ImportActivitySourceRef
  activity_type_code: string
  type_name: string
  /** `false` si la gira no tiene ese tipo vivo: `confirm` lo crea para el owner. */
  type_available: boolean
  title: string
  /** `YYYY-MM-DD` local o null (fila roja). */
  date: string | null
  /** Texto de fecha tal como venía ("Wed 3 Dec"). */
  date_text: string | null
  date_source: ImportActivityDateSource | null
  /** `HH:MM` local o null. */
  start_time: string | null
  end_time: string | null
  end_date: string | null
  all_day: boolean
  /** IANA. */
  timezone: string
  timezone_source: ImportTimezoneSource
  destination_timezone: string | null
  /** ISO UTC; null sin fecha u hora (salvo `all_day`). */
  scheduled_at: string | null
  end_at: string | null
  city: string | null
  city_key: string | null
  country: string | null
  location_name: string
  location_address: string
  destination_name: string
  destination_address: string
  metadata: ImportActivityMetadata
  notes: string
  priority: 'low' | 'normal' | 'high'
  /** Mismo valor en el check-in y el check-out de un hotel. */
  pair_id: string | null
  match: ImportActivityMatch
  /** `client_id` de la fila anterior repetida (`duplicate_in_draft`). */
  duplicate_of: string | null
  action: ImportActivityAction
  ai_confidence: number
  confidence: number
  issues: ImportActivityIssue[]
  needs_action: boolean
  reviewed: boolean
  edited: boolean
  /** Fecha local anterior a hoy: no tendrá recordatorios (informativo). */
  in_past: boolean
  /**
   * Propuestas (fase 1): solo en filas deducidas por las reglas (`client_id` `p:…`); `null` en el
   * resto. Ausente en jobs anteriores al despliegue: tratar `undefined` como `null`.
   */
  proposal?: ImportRuleProposal | null
  /**
   * Sincronización F3 (spec 2026-12-19, §6.1): cambio de hora o lugar de una actividad vinculada
   * que el backend aplicó solo (la fila queda `skip`). Ausentes en jobs anteriores: tratar
   * `undefined` como `false`/`null`.
   */
  auto_applied?: boolean
  /** ISO UTC de la aplicación automática; `null` o ausente si no se aplicó sola. */
  auto_applied_at?: string | null
}

export interface ImportDraft {
  team: ImportTeamRow[]
  /** F2. Ausente o vacío en jobs de F1. */
  activities: ImportActivityRow[]
  warnings: ImportWarning[]
  assumptions: ImportAssumptions
}

/** `summary.activities` (F2 §3.11). */
export interface ImportActivitySummary {
  total: number
  to_create: number
  to_replace: number
  to_skip: number
  needs_action: number
  duplicates: number
  possible_duplicates: number
  outside_tour: number
  in_past: number
  by_type: Record<string, number>
  days: number
  // F3. Opcionales: ausentes en jobs anteriores.
  to_cancel?: number
  /** F4: duplicados que se vincularán a la hoja al confirmar. */
  to_link?: number
  updated_in_source?: number
  cancelled_in_source?: number
  conflicts?: number
  // Propuestas (fase 1). Opcionales: ausentes en jobs anteriores al despliegue.
  proposals?: number
  /** Propuestas con `action='create'`. */
  proposals_to_create?: number
  /** Propuestas con `needs_action`. */
  proposals_pending?: number
  /** Propuestas sin `skip` con `hotel_name_missing`. */
  proposals_undefined_checkins?: number
}

/** Resumen calculado por el serializer (§3.5.4). */
export interface ImportSummary {
  total: number
  to_create: number
  to_link: number
  to_skip: number
  in_group: number
  needs_action: number
  without_phone: number
  not_mobile: number
  /** F2. Ausente en jobs de F1. */
  activities?: ImportActivitySummary
}

/** Equipo de la gira (§3.5.4): el front avisa si el grupo por defecto de la gira es otro. */
export interface ImportTeamGroup {
  uuid: string | null
  name: string
  exists: boolean
  is_default: boolean
  default_group_name: string | null
}

/** Recuentos de `confirm` (§3.6). `{}` hasta `done`. */
export interface ImportResult {
  contacts_created: number
  /** Incluye `linked_late`. */
  contacts_linked: number
  linked_late: number
  already_in_tour: number
  added_to_group: number
  skipped: number
  team_group_uuid: string
  team_group_is_default: boolean
  contact_uuids: string[]
  /**
   * D10: quien confirma está (o ha entrado) en el Equipo de la gira. `false` si no tiene contacto
   * en la gira. Ausente en jobs confirmados antes de D10.
   */
  confirmer_in_team?: boolean
  // F2 (§3.7.1). Opcionales: los jobs confirmados con F1 no los traen.
  activities_created?: number
  activities_replaced?: number
  activities_skipped?: number
  /** Ya creadas por un `confirm` anterior del mismo job (idempotencia). */
  already_created?: number
  /** Códigos de tipo creados para el owner al confirmar. */
  types_created?: string[]
  types_fallback?: number
  metadata_fixed?: number
  flights_to_enrich?: number
  activity_uuids?: string[]
  /** ISO UTC. */
  first_activity_at?: string | null
  tour_activated?: boolean
  notifications_paused?: boolean
  post_import?: ImportPostImport
  // F3 (§3.7). Opcionales: ausentes en jobs sin cancelaciones o anteriores a F3.
  activities_cancelled?: number
  /** Filas `cancel` cuya actividad ya no se podía cancelar (borrada o ya cancelada). */
  cancel_skipped?: number
  cancelled_uuids?: string[]
  // F4 (§3.6.4). Opcionales: solo en jobs de una hoja que vinculan actividades existentes.
  activities_linked?: number
  linked_uuids?: string[]
  /** Propuestas (fase 1): actividades creadas en este `confirm` desde filas de propuesta. */
  proposals_created?: number
  /**
   * Sincronización F3 (spec 2026-12-19, §6.1): filas aplicadas solas, en `ready` y en `done`.
   * Ausente en jobs anteriores.
   */
  auto_applied?: ImportAutoApplied
  /**
   * F3: `auto_apply` si el job se cerró solo por la aplicación automática (trae la forma completa de
   * un `confirm` con los recuentos a 0 salvo `activities_replaced`). Ausente tras un `confirm`
   * y en jobs anteriores.
   */
  closed_by?: 'auto_apply'
}

/** `result.auto_applied` (sincronización F3). */
export interface ImportAutoApplied {
  count: number
  activity_uuids?: string[]
  /** ISO UTC. */
  applied_at?: string | null
}

/** Lo escribe `task_post_import` al terminar; el front sondea mientras sea `pending` (máx. 60 s). */
export interface ImportPostImport {
  status: 'pending' | 'done' | 'failed'
  /** Pasos (filas `Notification` de recordatorio), no mensajes por persona. */
  reminders_created: number | null
  /** ISO UTC. */
  first_send_at: string | null
  /**
   * Mensajes por persona programados y futuros por canal (`import_hooks.after_bulk_import`): misma
   * unidad que la vista previa y el cupo. Falta en jobs confirmados antes de añadirse.
   */
  messages_by_channel?: Record<ImportNotificationChannel, number>
  /** F3: actividades canceladas por el calendario (`after_bulk_import(cancelled_ids=…)`). */
  cancelled?: number
}

/**
 * D11: estimación de WhatsApp de la gira con las personas que entran al grupo (solo lectura, en el
 * detalle del job en `ready`). `remaining`/`plan_limit` son `null` sin cupo de suscripción.
 */
export interface ImportWhatsappEstimate {
  /** Pasos de WhatsApp futuros de la gira por persona (F2: también los de las actividades del borrador). */
  per_person: number
  /** F1: altas y vínculos nuevos con móvil válido. F2: personas del grupo por defecto con móvil + altas. */
  people: number
  total: number
  remaining: number | null
  plan_limit: number | null
  exceeds: boolean
  /**
   * Propuestas (fase 1): propuestas `create` con fecha futura y sus mensajes de WhatsApp (ya
   * incluidos en `total`). Ausente en jobs anteriores al despliegue.
   */
  proposals?: { activities: number; total: number }
}

export interface ImportProgress {
  calls_done: number
  calls_total: number
}

export interface ImportJobDocument {
  uuid: string
  filename: string
  /** Absoluta (la de F0b). */
  download_url: string
}

/** Job creado por una suscripción iCal (F3 §4.1): calendario y recuentos de la sincronización. */
export interface ImportJobCalendar {
  subscription_uuid: string
  /** F5b-1: `google` en los jobs de un Google Calendar vinculado. Opcional hasta el deploy. */
  provider?: 'ical' | 'google'
  name: string
  new: number
  changed: number
  cancelled: number
}

/**
 * Job creado por una hoja de Google vinculada (F4 §3.6.4): nombre y recuentos de la lectura.
 * `open_url` solo para quien lee la hoja (el ID da acceso en hojas compartidas por enlace).
 */
export interface ImportJobSheet {
  subscription_uuid: string
  name: string
  new: number
  changed: number
  /** Filas que ya no están en la hoja (propuestas de cancelación). */
  removed: number
  open_url: string | null
}

/** Elemento de GET /api/integrations/import-jobs/?tour= (ImportJobListSerializer). */
export interface ImportJobListItem {
  uuid: string
  /** uuid de la gira. */
  tour: string
  tour_name: string
  status: ImportJobStatus
  entry_point: ImportEntryPoint
  source_kind: ImportSourceKind
  filenames: string[]
  people_found: number
  /** F2. Filas de `draft.activities` o, mientras procesa, suma de `detected.sources[]`. */
  activities_found?: number
  /** F2. Ausente en jobs de F1. */
  expected?: ImportExpected
  /** Solo con status `ready`/`done`. */
  summary: ImportSummary | null
  /** `""` si no hay error. */
  error_code: ImportJobErrorCode | ''
  created_at: string
  finished_at: string | null
  confirmed_at: string | null
  created_by_name: string | null
  /**
   * F3: solo en jobs de `source_kind="ical_sync"`; `null` en el resto. Opcional hasta que lo
   * despliegue el backend (el contrato lo pone en el listado y en el detalle).
   */
  calendar?: ImportJobCalendar | null
  /**
   * F4: solo en jobs de `source_kind="sheet_sync"`; `null` en el resto. Opcional hasta que lo
   * despliegue el backend.
   */
  sheet?: ImportJobSheet | null
}

/** Detalle de GET /api/integrations/import-jobs/{uuid}/ (ImportJobDetailSerializer). */
export interface ImportJob extends ImportJobListItem {
  progress: ImportProgress | Record<string, never>
  detected: ImportDetected | Record<string, never>
  /** `team`/`activities`/`warnings`/`assumptions` pueden faltar mientras procesa o tras la purga. */
  draft: Partial<ImportDraft>
  team_group: ImportTeamGroup | null
  /** D11. `null` fuera de `ready` o si no aplica. Opcional hasta que lo despliegue el backend. */
  whatsapp_estimate?: ImportWhatsappEstimate | null
  result: ImportResult | Record<string, never>
  error_message: string
  purged_at: string | null
  documents: ImportJobDocument[]
  /**
   * F5b-1 (D-F5b-10): orden de fechas guardado ahora mismo en la gira o en la hoja vinculada, leído
   * al servir (no el copiado al crear el job). `null` si la hoja ya no existe. Opcional hasta el
   * deploy.
   */
  date_order_live?: ImportDateOrderLive | null
  /** F5b-2 (§3.7): segunda pasada con un modelo mayor. Opcional hasta el deploy. */
  second_pass?: ImportSecondPass
  /** F5b-2 (§3.8): relecturas del job. Opcional hasta el deploy. */
  reextract?: ImportJobReextract
}

// ─── Relectura y segunda pasada (F5b-2 §3.6-§3.8) ────────────────────────────

/** `source_kind` en los que se puede volver a leer (D-F5b-14): en calendarios, no. */
export const IMPORT_REEXTRACT_SOURCE_KINDS: readonly ImportSourceKind[] = ['file', 'text', 'sheet_sync']

export type ImportReextractScope = 'rows' | 'all'

/** Pista "Es un…" (`hints.doc_kind`). */
export type ImportReextractDocKind = 'itinerary' | 'team' | 'flights_hotels' | 'day_sheet'

export const IMPORT_REEXTRACT_DOC_KINDS: readonly ImportReextractDocKind[] = [
  'itinerary',
  'team',
  'flights_hotels',
  'day_sheet',
]

/** Pistas de la relectura (§3.6.2). Todas opcionales; al menos una o `second_pass`. */
export interface ImportReextractHints {
  /** En [año de inicio − 1, año de fin + 1] de la gira. */
  year?: number
  date_order?: 'dmy' | 'mdy'
  doc_kind?: ImportReextractDocKind
  /** Máx. 80 caracteres. */
  place?: string
  /** Máx. `IMPORT_HINT_MAX_CHARS` (200 en el front). */
  text?: string
}

/** Cuerpo de POST `{uuid}/reextract/` (§3.6.1). `client_ids` solo con `scope=rows`. */
export interface ImportReextractPayload {
  scope: ImportReextractScope
  client_ids?: string[]
  hints?: ImportReextractHints
  second_pass?: boolean
}

/** Entrada de `reextract.history` (solo superuser): una relectura con su coste. */
export interface ImportReextractHistoryEntry {
  id: string
  /** ISO UTC. */
  at: string
  scope: ImportReextractScope
  rows_requested: number
  calls: number
  /** `usd()` pinta «—» si falta. */
  cost_usd?: number
  model: string
  outcome: 'ok' | 'truncated' | 'failed'
  /** Código interno del motivo; no se pinta en crudo. */
  reason?: string
}

/**
 * `reextract` del detalle (§3.8). `running` = `extracting` con la relectura sin terminar.
 * Topes de gasto (pedido de Oscar, 2026-11-29): `attempts`/`max_attempts` (intentos, también los
 * fallidos) y `budget_exhausted` para todos; los importes y el historial solo llegan a superusers
 * (el backend omite las claves). Opcionales hasta el deploy.
 */
export interface ImportJobReextract {
  count: number
  max: number
  running: boolean
  last_at: string | null
  failed: boolean
  attempts?: number
  max_attempts?: number
  budget_exhausted?: boolean
  // Solo superuser.
  last_cost_usd?: number | null
  total_cost_usd?: number
  budget_usd?: number
  budget_left_usd?: number
  /** Máx. 10 entradas. */
  history?: ImportReextractHistoryEntry[]
}

/** Por qué se ofrece la segunda pasada (§3.7). */
export type ImportSecondPassReason = 'many_unresolved' | 'truncated' | 'scanned'

/** `second_pass` del detalle (§3.7): se ofrece, nunca se lanza sola, una por job. */
export interface ImportSecondPass {
  available: boolean
  reason: ImportSecondPassReason | null
  used: boolean
}

/** Campos editables de una fila de equipo (`PATCH draft/`, §3.4.6). */
export interface ImportRowFields {
  first_name: string
  last_name: string
  company: string
  entity_type: 'person' | 'company'
  phone: string
  email: string
  role_uuid: string
  in_group: boolean
}

/** `PATCH draft/` de una fila de equipo (`client_id` `t…`). */
export interface ImportTeamRowPatch {
  client_id: string
  action?: ImportRowAction
  link_contact_uuid?: string | null
  reviewed?: boolean
  fields?: Partial<ImportRowFields>
  /**
   * F1c (spec 2026-12-06 §4.3): uno de `extra_phones` pasa a ser el teléfono principal (el
   * anterior queda en `extra_phones`). 400 `phone_not_in_row` si no está en la fila.
   */
  primary_phone?: string
}

/** Campos editables de una fila de actividad (F2 §3.6). Horas `HH:MM`, fecha `YYYY-MM-DD`. */
export interface ImportActivityFields {
  activity_type_code: string
  title: string
  date: string
  start_time: string | null
  end_time: string | null
  all_day: boolean
  timezone: string
  location_name: string
  location_address: string
  destination_name: string
  destination_address: string
  flight_number: string
  booking_reference: string
  hotel_name: string
  confirmation_number: string
  notes: string
}

/**
 * `PATCH draft/` de una fila de actividad (`client_id` `a…`, o `p:…` en una propuesta de Giras).
 * `replace` exige `match.activity_uuid`; una propuesta solo admite `create` y `skip`.
 */
export interface ImportActivityRowPatch {
  client_id: string
  action?: ImportActivityAction
  /** No aplica con `date=null` (400 `date_required`). */
  reviewed?: boolean
  fields?: Partial<ImportActivityFields>
}

export type ImportRowPatch = ImportTeamRowPatch | ImportActivityRowPatch

/** Supuestos editables (F2 §3.6). Cualquier cambio recalcula todas las filas sin IA ni red. */
export interface ImportAssumptionsPatch {
  default_region?: string
  year?: number
  /** Todas las fuentes pasan a `user`. */
  date_order?: ImportDateOrder
  /** F5a: solo esas fuentes a `user` (400 `unknown_source` si no están en `date_orders`). */
  date_orders?: Record<string, ImportDateOrder>
  /**
   * F5a: `true` guarda el orden (`dmy`/`mdy`) en la gira o, en jobs `sheet_sync`, en la hoja;
   * `false` lo vuelve a `auto`. 400 `date_order_mixed` o `invalid_value` (con `ymd`).
   */
  remember_date_order?: boolean
  default_timezone?: string
  day_one_date?: string | null
  hotel_checkin_time?: string
  hotel_checkout_time?: string
  /** Solo claves existentes en `assumptions.cities` (si no, 400 `unknown_city`). */
  cities?: Record<string, string>
}

export interface ImportDraftPatch {
  rows?: ImportRowPatch[]
  assumptions?: ImportAssumptionsPatch
}

export interface CreateImportJobPayload {
  tourUuid: string
  files: File[]
  text?: string
  entryPoint: ImportSendableEntryPoint
  /** Se manda solo si no es `any` (F2 §4.1). */
  expected?: ImportExpected
}

/** Cuerpo de `preview-notifications/` y de `confirm/` (F2 §3.7, §3.8). */
export interface ImportConfirmOptions {
  pause_notifications?: boolean
  activate_tour?: boolean
}

// ─── Vista previa de avisos (F2 §5) ──────────────────────────────────────────

export type ImportNotificationChannel = 'whatsapp' | 'email' | 'in_app'

export interface ImportPreviewGroup {
  uuid: string | null
  name: string
  is_tour_team: boolean
  is_default: boolean
}

export interface ImportPreviewRecipients {
  group: ImportPreviewGroup | null
  people: number
  people_from_import: number
  with_mobile: number
  with_email: number
  with_account: number
  /** Nombres de las personas sin móvil válido. */
  without_phone: string[]
  type_groups: { code: string; group_names: string[] }[]
}

export interface ImportPreviewStep {
  minutes: number
  channel: ImportNotificationChannel
  /** Canal real: un paso de WhatsApp sin plantilla con SID sale por email (contrato real de gnotif). */
  sends_as?: ImportNotificationChannel
}

export interface ImportPreviewReminderType {
  code: string
  name: string
  /** Actividades futuras del borrador (no sustituidas) de este tipo. */
  activities: number
  steps: ImportPreviewStep[]
  messages: Record<ImportNotificationChannel, number>
}

export type ImportPreviewRuleEffect = 'skipped_on_import' | 'scheduled'

export interface ImportPreviewRule {
  uuid: string
  name: string
  /** `activity_created`, `activity_updated` o `activity_upcoming`. */
  trigger: string
  channel: ImportNotificationChannel
  /** `skipped_on_import` para `activity_created`/`activity_updated`; `scheduled` para `upcoming`. */
  effect: ImportPreviewRuleEffect
  /** Altas (o sustituciones) que no avisarán, o avisos que programará. */
  count: number
  /**
   * Solo en `scheduled`: la regla no enviará nada (`template_unavailable`, `template_not_approved`,
   * `recipients_type_not_supported`, `group_unavailable`, `default_group_missing`).
   */
  skip_reason?: string
}

export type ImportPreviewWarning =
  | 'default_group_empty'
  | 'team_group_not_default'
  | 'people_without_phone'
  | 'whatsapp_template_missing'
  | 'past_activities'
  | 'subscription_cancelled'
  | 'imported_outside_type_groups'
  | 'day_sheet_will_run'

/** Tipo con destinos propios (R3) a cuyos grupos no llegan las personas del borrador. */
export interface ImportPreviewOutsideType {
  code: string
  name: string
  /** Personas del borrador que no recibirán sus recordatorios. */
  people: number
}

/** Day sheet nocturno (`task_generate_day_sheets`) si la gira pasa a activa al confirmar. */
export interface ImportPreviewDaySheet {
  will_run: boolean
  /**
   * Vacío si no correrá; `whatsapp` solo si `whatsapp_day_sheet` tiene SID **y** la gira tiene
   * `day_sheet_whatsapp_enabled`.
   */
  channels: ('email' | 'whatsapp')[]
  /** `whatsapp_day_sheet` tiene SID */
  whatsapp_ready: boolean
  /** `tour.day_sheet_whatsapp_enabled` */
  whatsapp_enabled: boolean
  /**
   * Lo que sale cada noche con actividades (como el selector de destinatarios); los días de
   * descanso solo el email. `null` si `will_run` es `false`.
   */
  per_night: { email: number; whatsapp: number } | null
  /**
   * Noches que quedan con day sheet y actividades: las únicas con WhatsApp (total = `per_night.
   * whatsapp × nights_with_activities`). `null` si `will_run` es `false`. Backend 89b9ca4.
   */
  nights_with_activities: number | null
}

export interface ImportPreviewShowDayAlert {
  enabled: boolean
  will_activate: boolean
  /** Días locales con show (0 si la gira no queda activa). */
  days: number
  channel: ImportNotificationChannel
  /** Plantilla de la alerta con SID (sin ella `enabled` es `false`). */
  template_ready?: boolean
  /** Personas con móvil que la recibirán; solo si se enviará algo. */
  recipients?: number
}

/**
 * Respuesta de POST `{uuid}/preview-notifications/` (F2 §5 + contrato real de gnotif,
 * `apps/notifications/services/import_preview.py`).
 */
export interface ImportNotificationsPreview {
  recipients: ImportPreviewRecipients
  reminders_by_type: ImportPreviewReminderType[]
  /** Recordatorios de actividades ya guardadas que empiezan a recibir las personas del borrador. */
  existing_activities?: {
    activities: number
    messages: Record<ImportNotificationChannel, number>
  }
  rules: ImportPreviewRule[]
  show_day_alert: ImportPreviewShowDayAlert
  /** Incluye recordatorios, reglas `upcoming`, actividades existentes y alerta del día de show. */
  totals: Record<ImportNotificationChannel, number>
  /** ISO UTC o null si no hay nada que enviar. */
  first_send_at: string | null
  quota: {
    /** `null` sin cupo de suscripción. */
    remaining: number | null
    plan_limit: number | null
    /** WhatsApp ya programados y futuros de la gira, por persona; reservan cupo antes. */
    pending_whatsapp: number
    /** `overflow = max(pending_whatsapp + totals.whatsapp - remaining, 0)`. */
    exceeds: boolean
    overflow: number
  }
  paused: { current: boolean; after_confirm: boolean }
  tour_will_activate: boolean
  /** Filas que sustituyen actividades existentes (sin aviso por fila, D-P2). */
  replaced?: number
  /** Filas a crear que ya han pasado (sin recordatorios). */
  past_activities?: number
  /** Personas del borrador fuera de los destinos propios de algún tipo (unión de personas). */
  outside_type_groups?: { types: ImportPreviewOutsideType[]; people: number }
  day_sheet?: ImportPreviewDaySheet
  warnings: ImportPreviewWarning[]
}

// ─── Funciones (sin estado) ──────────────────────────────────────────────────

const BASE = '/integrations/import-jobs/'

/**
 * POST multipart: `tour`, un `files` por archivo, `text`, `entry_point` y `expected` (solo si no es
 * `any`). Responde 202.
 */
export function createImportJob(p: CreateImportJobPayload): Promise<ImportJob> {
  const form = new FormData()
  form.append('tour', p.tourUuid)
  for (const f of p.files) form.append('files', f, f.name)
  const text = p.text?.trim()
  if (text) form.append('text', text)
  form.append('entry_point', p.entryPoint)
  if (p.expected && p.expected !== 'any') form.append('expected', p.expected)
  return apiClient.post<ImportJob>(BASE, form)
}

export function getImportJob(uuid: string): Promise<ImportJob> {
  return apiClient.get<ImportJob>(`${BASE}${uuid}/`)
}

/** Jobs de la gira (paginado DRF), opcionalmente filtrados por estado. */
export function listImportJobs(
  tourUuid: string,
  status?: ImportJobStatus
): Promise<ImportJobListItem[]> {
  return apiClient.getAll<ImportJobListItem>(`${BASE}?${buildQuery({ tour: tourUuid, status })}`)
}

export function patchImportDraft(uuid: string, body: ImportDraftPatch): Promise<ImportJob> {
  return apiClient.patch<ImportJob>(`${BASE}${uuid}/draft/`, body)
}

/** Confirma el borrador. F2: `{pause_notifications, activate_tour}` (por defecto `{}`: el backend usa `false`/`true`). */
export function confirmImportJob(uuid: string, body: ImportConfirmOptions = {}): Promise<ImportJob> {
  return apiClient.post<ImportJob>(`${BASE}${uuid}/confirm/`, body)
}

/** Qué se va a enviar y a quién si se confirma (F2 §3.8). Sin escrituras. 409 `job_not_ready`. */
export function previewImportNotifications(
  uuid: string,
  body: ImportConfirmOptions = {}
): Promise<ImportNotificationsPreview> {
  return apiClient.post<ImportNotificationsPreview>(`${BASE}${uuid}/preview-notifications/`, body)
}

/**
 * Vuelve a leer filas, un día o todo el documento con pistas, o lanza la segunda pasada (F5b-2).
 * Responde 202 con el detalle en `extracting` (`reextract.running`); el front sondea hasta `ready`.
 * 400 `invalid_value`, `reextract_not_supported`, `unknown_row`, `hints_required`, `reextract_limit`,
 * `second_pass_unavailable`, `reextract_budget_exhausted`, `reextract_attempts_limit` (`details.max`);
 * 409 `job_not_ready`, `sources_gone`; 429 (throttle).
 */
export function reextractImportJob(uuid: string, body: ImportReextractPayload): Promise<ImportJob> {
  return apiClient.post<ImportJob>(`${BASE}${uuid}/reextract/`, body)
}

export function discardImportJob(
  uuid: string,
  opts: { deleteDocuments?: boolean } = {}
): Promise<ImportJob> {
  return apiClient.post<ImportJob>(`${BASE}${uuid}/discard/`, {
    delete_documents: !!opts.deleteDocuments,
  })
}

// ─── Composable ───────────────────────────────────────────────────────────────

/**
 * Envoltorio con `loading`/`error` para las vistas. Las funciones relanzan el `ApiError`: el
 * llamador traduce el `details.code` con `importErrorKey` (`utils/importReview.ts`).
 */
export function useImportJobs() {
  const loading = ref(false)
  const error = ref<unknown>(null)

  async function track<T>(fn: () => Promise<T>): Promise<T> {
    loading.value = true
    error.value = null
    try {
      return await fn()
    } catch (e) {
      error.value = e
      throw e
    } finally {
      loading.value = false
    }
  }

  return {
    loading,
    error,
    createImportJob: (p: CreateImportJobPayload) => track(() => createImportJob(p)),
    getImportJob: (uuid: string) => track(() => getImportJob(uuid)),
    listImportJobs: (tourUuid: string, status?: ImportJobStatus) =>
      track(() => listImportJobs(tourUuid, status)),
    patchImportDraft: (uuid: string, body: ImportDraftPatch) =>
      track(() => patchImportDraft(uuid, body)),
    confirmImportJob: (uuid: string, body?: ImportConfirmOptions) =>
      track(() => confirmImportJob(uuid, body)),
    previewImportNotifications: (uuid: string, body?: ImportConfirmOptions) =>
      track(() => previewImportNotifications(uuid, body)),
    discardImportJob: (uuid: string, opts?: { deleteDocuments?: boolean }) =>
      track(() => discardImportJob(uuid, opts)),
    reextractImportJob: (uuid: string, body: ImportReextractPayload) =>
      track(() => reextractImportJob(uuid, body)),
  }
}
