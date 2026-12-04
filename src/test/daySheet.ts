import type {
  CrewDaySheet,
  DayActivity,
  DayContact,
  KeyTime,
} from '@/composables/useDaySheet'

/** Fixtures del day sheet (contrato de la spec 2026-11-30 §5.2). */

export const TOKEN = `${'a'.repeat(32)}-1.${'b'.repeat(43)}`
export const DATE = '2026-12-04'

export function dayActivity(over: Partial<DayActivity> = {}): DayActivity {
  return {
    uuid: 'a-show',
    title: 'Concierto',
    description: '',
    status: 'scheduled',
    all_day: false,
    activity_type: { code: 'show', name: 'Show', category: 'event', icon: 'mic', color: '#e85d00' },
    start_local: '2026-12-04T21:30:00+01:00',
    end_local: '2026-12-04T23:30:00+01:00',
    timezone: 'Europe/Madrid',
    end_timezone: null,
    location_name: 'Sala Apolo',
    location_address: '',
    destination_name: '',
    destination_address: '',
    maps_url: null,
    details: {},
    is_transfer: false,
    transfer: null,
    hotel_distance: null,
    directions_url: null,
    ...over,
  }
}

export function keyTime(over: Partial<KeyTime> = {}): KeyTime {
  return {
    activity_uuid: 'a-show',
    title: 'Concierto',
    start_local: '2026-12-04T21:30:00+01:00',
    timezone: 'Europe/Madrid',
    subtitle: 'Sala Apolo',
    ...over,
  }
}

export function dayContact(over: Partial<DayContact> = {}): DayContact {
  return {
    display_name: 'Marta Ruiz',
    role_label: 'Producción',
    phone_display: '+34 612 34 56 78',
    whatsapp_url: 'https://wa.me/34612345678',
    tel_url: 'tel:+34612345678',
    activity_titles: ['Concierto'],
    ...over,
  }
}

export function daySheet(over: Partial<CrewDaySheet> = {}): CrewDaySheet {
  return {
    viewer: 'crew',
    tour: {
      name: 'Gira Invierno',
      artist_name: 'Artista',
      artist_image_url: 'https://i.scdn.co/image/artist',
    },
    contact: { first_name: 'Ana', display_name: 'Ana López' },
    date: DATE,
    is_today: false,
    timezone: 'Europe/Madrid',
    day_kind: 'travel_show',
    key_times: {
      departure: keyTime({
        activity_uuid: 'a-van',
        title: 'Traslado al aeropuerto',
        start_local: '2026-12-04T08:15:00+01:00',
        subtitle: 'Hotel → Aeropuerto',
      }),
      flight: null,
      show: keyTime(),
    },
    activities: [
      dayActivity({
        uuid: 'a-hotel',
        title: 'Check-in hotel',
        activity_type: {
          code: 'hotel_checkin',
          name: 'Check-in',
          category: 'logistics',
          icon: 'bed',
          color: '#1a8fff',
        },
        start_local: '2026-12-04T12:00:00+01:00',
        end_local: null,
        location_name: 'Hotel Arts',
        directions_url: 'https://www.google.com/maps/dir/?api=1&destination=41.38,2.19',
      }),
      dayActivity({
        uuid: 'a-van',
        title: 'Traslado a la sala',
        activity_type: {
          code: 'transport',
          name: 'Traslado',
          category: 'logistics',
          icon: 'van',
          color: '#7a7a7a',
        },
        start_local: '2026-12-04T18:00:00+01:00',
        end_local: '2026-12-04T18:20:00+01:00',
        location_name: 'Hotel Arts',
        destination_name: 'Sala Apolo',
        details: { transport_type: 'van', vehicle_plate: '1234 ABC' },
        is_transfer: true,
        transfer: { distance_km: 11, duration_minutes: 20, transport_type: 'van' },
      }),
      dayActivity({
        directions_url: 'https://www.google.com/maps/dir/?api=1&destination=41.37,2.17',
        hotel_distance: { distance_km: 4.2, duration_minutes: 15, hotel_name: 'Hotel Arts' },
      }),
    ],
    contacts: [dayContact()],
    portal_range: { from: '2026-12-01', to: '2026-12-07' },
    generated_at: '2026-12-03T22:30:00Z',
    ...over,
  }
}
