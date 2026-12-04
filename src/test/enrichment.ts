import type {
  ActivityEnrichment,
  FlightEnrichment,
  HotelEnrichment,
  TransferEnrichment,
  VenueEnrichment,
} from '@/types/enrichment'

/** Fixtures del bloque enriquecido (contrato de la spec actividades-detalle-enriquecido §6). */

export function flightEnrichment(overrides: Partial<FlightEnrichment> = {}): ActivityEnrichment {
  return {
    kind: 'flight',
    flight: {
      source: 'cirium',
      flight_number: 'IB3456',
      airline: 'Iberia',
      status: 'scheduled',
      departure: {
        code: 'MAD',
        city: 'Madrid',
        name: 'Adolfo Suárez Madrid-Barajas',
        terminal: '4',
        gate: 'K82',
        local: '2026-12-04T09:30:00+01:00',
        timezone: 'Europe/Madrid',
      },
      arrival: {
        code: 'LIS',
        city: 'Lisboa',
        name: 'Humberto Delgado',
        terminal: '1',
        baggage: '7',
        local: '2026-12-04T10:45:00+00:00',
        timezone: 'Europe/Lisbon',
      },
      delay_departure_minutes: null,
      delay_arrival_minutes: null,
      estimated_departure_local: null,
      aircraft_type: 'A321',
      updated_at: '2026-12-04T08:00:00Z',
      ...overrides,
    },
    transfer: null,
    venue: null,
    hotel: null,
  }
}

export function transferEnrichment(
  overrides: Partial<TransferEnrichment> = {}
): ActivityEnrichment {
  return {
    kind: 'transfer',
    flight: null,
    transfer: {
      origin: {
        name: 'Hotel Arts',
        address: 'Carrer de la Marina 19, Barcelona',
        maps_url: 'https://www.google.com/maps?q=41.38,2.19',
        estimated: true,
      },
      destination: {
        name: 'Palau Sant Jordi',
        address: '',
        maps_url: null,
        estimated: false,
      },
      distance_km: 6.4,
      duration_minutes: 15,
      transport_type: 'van',
      vehicle_plate: '1234ABC',
      driver_name: 'Jordi',
      driver_phone: '+34 600 000 000',
      route_url:
        'https://www.google.com/maps/dir/?api=1&origin=41.38,2.19&destination=Palau%20Sant%20Jordi&travelmode=driving',
      ...overrides,
    },
    venue: null,
    hotel: null,
  }
}

export function venueEnrichment(overrides: Partial<VenueEnrichment> = {}): ActivityEnrichment {
  return {
    kind: 'venue',
    flight: null,
    transfer: null,
    venue: {
      name: 'Palau Sant Jordi',
      address: 'Passeig Olímpic 5-7, Barcelona',
      phone: '',
      website: '',
      capacity: null,
      maps_url: 'https://www.google.com/maps?q=41.36,2.15',
      directions_url: 'https://www.google.com/maps/dir/?api=1&destination=41.36,2.15',
      hotel: { name: 'Hotel Arts', distance_km: 6.4, duration_minutes: 15 },
      ...overrides,
    },
    hotel: null,
  }
}

export function hotelEnrichment(overrides: Partial<HotelEnrichment> = {}): ActivityEnrichment {
  return {
    kind: 'hotel',
    flight: null,
    transfer: null,
    venue: null,
    hotel: {
      name: 'Hotel Arts',
      address: 'Carrer de la Marina 19, Barcelona',
      check_in_time: '15:00',
      confirmation_number: 'ABC123',
      maps_url: 'https://www.google.com/maps?q=41.38,2.19',
      directions_url: 'https://www.google.com/maps/dir/?api=1&destination=41.38,2.19',
      ...overrides,
    },
  }
}
