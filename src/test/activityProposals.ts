import { DateTime } from 'luxon'
import type { ActivityProposal } from '@/composables/useActivityProposals'
import type { Activity } from '@/composables/useActivities'

/** Fixtures del contrato de propuestas de la fase 2b (spec 2026-11-29 §5). */

export const TOUR = 'T1'

/** Instante futuro fijo en el tiempo de la suite (los listados solo traen futuras). */
export const FUTURE = DateTime.utc(2030, 12, 3, 13, 40).toISO()!
export const FUTURE_END = DateTime.utc(2030, 12, 3, 14, 25).toISO()!

export function proposal(overrides: Partial<ActivityProposal> = {}): ActivityProposal {
  return {
    uuid: 'P1',
    status: 'suggested',
    rule_key: 'flight_arrival_transfer',
    rule_version: 1,
    stale_reason: '',
    activity_type_code: 'transport',
    title: 'Traslado BCN → Hotel Arts',
    scheduled_at: FUTURE,
    end_at: FUTURE_END,
    timezone: 'Europe/Madrid',
    location_name: 'Barcelona International Airport (BCN)',
    destination_name: 'Hotel Arts',
    hotel_name: '',
    needs_hotel_name: false,
    reason_code: 'flight_arrival',
    reason_params: { time: '13:10', airport: 'BCN' },
    anchor: {
      uuid: 'A9',
      title: 'Vuelo VY1234',
      activity_type_code: 'flight',
      scheduled_at: FUTURE,
      timezone: 'Europe/Madrid',
    },
    created_activity: null,
    reviewed_at: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    ...overrides,
  }
}

/** Check-in por definir (sin hotel). */
export function checkinProposal(overrides: Partial<ActivityProposal> = {}): ActivityProposal {
  return proposal({
    uuid: 'P2',
    rule_key: 'flight_arrival_checkin',
    activity_type_code: 'hotel_checkin',
    title: 'Check-in (hotel por definir)',
    end_at: null,
    location_name: '',
    destination_name: '',
    hotel_name: '',
    needs_hotel_name: true,
    reason_code: 'no_hotel_after_arrival',
    ...overrides,
  })
}

export function createdActivity(overrides: Partial<Activity> = {}): Activity {
  return {
    uuid: 'NEW1',
    title: 'Traslado BCN → Hotel Arts',
    description: '',
    scheduled_at: FUTURE,
    end_at: FUTURE_END,
    timezone: 'Europe/Madrid',
    all_day: false,
    status: 'scheduled',
    priority: 'normal',
    location_name: 'Barcelona International Airport (BCN)',
    location_address: '',
    destination_name: 'Hotel Arts',
    destination_address: '',
    destination_timezone: '',
    notes: '',
    cost: null,
    currency: 'EUR',
    external_id: '',
    external_source: '',
    activity_type: {
      uuid: 'TT',
      code: 'transport',
      name: 'Transporte',
      category: 'logistics',
      icon: 'car',
      color: '#123456',
      has_destination: true,
      has_duration: true,
    },
    metadata: {},
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    ...overrides,
  } as Activity
}

export const page = <T>(results: T[]) => ({
  count: results.length,
  next: null,
  previous: null,
  results,
})
