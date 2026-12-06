/**
 * Bloque enriquecido por tipo de una actividad (`Activity.enrichment` en
 * `GET/PATCH/PUT /api/events/activities/{uuid}/` y `CrewActivity.enrichment` en el portal del crew).
 * Lo arma `apps/events/services/activity_enrichment.py::build_activity_enrichment`; contrato en
 * la spec 2026-12-04-actividades-detalle-enriquecido §6. Solo la clave de su `kind` viene rellena;
 * el resto, `null`. En tipos sin enriquecimiento, `enrichment` es `null` (o falta si el backend
 * aún no lo expone).
 */

export type EnrichmentKind = 'flight' | 'transfer' | 'venue' | 'hotel'

export type FlightStatus = 'scheduled' | 'active' | 'landed' | 'cancelled' | 'diverted' | 'unknown'

export interface FlightAirport {
  /** IATA; '' si no hay */
  code: string
  city: string
  name: string
  terminal: string
}

export interface FlightDeparture extends FlightAirport {
  gate: string
  /** ISO con el offset de `timezone` */
  local: string
  /** IANA */
  timezone: string
}

export interface FlightArrival extends FlightAirport {
  baggage: string
  /** ISO con offset; `null` sin `end_at` */
  local: string | null
  /** IANA; `null` sin `end_at` */
  timezone: string | null
}

export interface FlightEnrichment {
  source: 'cirium' | 'manual'
  /** '' si no hay */
  flight_number: string
  airline: string
  /** Estado de Cirium; `unknown` si no lo reconoce, `null` si no hay */
  status: FlightStatus | null
  departure: FlightDeparture
  arrival: FlightArrival
  /** Entero > 0 o `null` */
  delay_departure_minutes: number | null
  delay_arrival_minutes: number | null
  /** Salida + retraso, ISO con el offset de salida; `null` sin retraso */
  estimated_departure_local: string | null
  aircraft_type: string
  /** ISO UTC con `Z` de la última consulta a Cirium */
  updated_at: string | null
}

export interface TransferPoint {
  name: string
  address: string
  /**
   * `maps?q=lat,lng` con coordenadas; sin ellas, búsqueda por texto (`maps/search/?api=1&query=…`,
   * spec day sheet ajustes AJ9); `null` sin texto o con un placeholder («TBC»)
   */
  maps_url: string | null
  /** Coordenada estimada desde la actividad vecina */
  estimated: boolean
}

export type TransferVehicle = 'van' | 'bus' | 'car' | 'train' | 'other'

export interface TransferEnrichment {
  origin: TransferPoint
  destination: TransferPoint
  /** 1 decimal */
  distance_km: number | null
  duration_minutes: number | null
  transport_type: TransferVehicle | null
  vehicle_plate: string
  driver_name: string
  driver_phone: string
  /**
   * Ruta origen → destino en Google Maps; `null` sin origen o sin destino (AJ7: nunca calcula
   * desde la ubicación del teléfono). Backends anteriores la mandan sin `origin`: se pinta igual
   */
  route_url: string | null
  // Campos de la spec day sheet ajustes (AJ6). Opcionales: el backend anterior no los manda y,
  // sin `start_local`, el bloque no pinta horas y la card conserva su fila de horas.
  /** `scheduled_at` en la zona efectiva, ISO con offset */
  start_local?: string | null
  /** `end_at` en `destination_timezone` válida (o en la de inicio); `null` sin `end_at` */
  end_local?: string | null
  /** Inicio + `duration_minutes`, solo sin `end_at`; `null` si no */
  estimated_arrival_local?: string | null
  /** IANA de la zona de inicio */
  timezone?: string
}

export interface VenueHotelDistance {
  name: string
  distance_km: number | null
  duration_minutes: number
}

export interface VenueEnrichment {
  name: string
  address: string
  phone: string
  website: string
  capacity: number | null
  maps_url: string | null
  directions_url: string | null
  /** En la app siempre que exista; en el day sheet sigue la regla D14 */
  hotel: VenueHotelDistance | null
}

export interface HotelEnrichment {
  name: string
  address: string
  /** «15:00» normalmente; texto libre si no */
  check_in_time: string
  confirmation_number: string
  maps_url: string | null
  directions_url: string | null
}

export interface ActivityEnrichment {
  kind: EnrichmentKind
  flight: FlightEnrichment | null
  transfer: TransferEnrichment | null
  venue: VenueEnrichment | null
  hotel: HotelEnrichment | null
}
