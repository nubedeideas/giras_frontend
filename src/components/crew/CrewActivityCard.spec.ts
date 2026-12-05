import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { dayActivity } from '@/test/daySheet'
import type { ActivityEnrichment } from '@/types/enrichment'
import CrewActivityCard from './CrewActivityCard.vue'

beforeAll(() => {
  vi.stubEnv('TZ', 'Pacific/Auckland')
})
afterAll(() => {
  vi.unstubAllEnvs()
})
beforeEach(() => {
  i18n.global.locale.value = 'es'
})

type Props = InstanceType<typeof CrewActivityCard>['$props']

function mountCard(activity = dayActivity(), over: Partial<Props> = {}) {
  return mount(CrewActivityCard, {
    props: { activity, zone: 'Europe/Madrid', variant: 'portal', ...over } as Props,
    global: { plugins: [i18n] },
  })
}

function transferEnrichment(): ActivityEnrichment {
  return {
    kind: 'transfer',
    flight: null,
    venue: null,
    hotel: null,
    transfer: {
      origin: { name: 'Hotel Arts', address: '', maps_url: null, estimated: false },
      destination: { name: 'Sala Apolo', address: '', maps_url: null, estimated: false },
      distance_km: 6.4,
      duration_minutes: 15,
      transport_type: 'van',
      vehicle_plate: '1234 ABC',
      driver_name: 'Luis',
      driver_phone: '+34 600 111 222',
      route_url: 'https://www.google.com/maps/dir/?api=1&origin=1,2&destination=3,4',
    },
  }
}

describe('CrewActivityCard', () => {
  it('tipo con icono y punto, título, horas con H en la misma línea', () => {
    const w = mountCard()
    expect(w.find('[data-test="activity-type-icon"]').exists()).toBe(true)
    expect(w.get('[data-testid="activity-dot"]').attributes('style')).toContain('background')
    expect(w.text()).toContain('Show')
    expect(w.text()).toContain('Concierto')
    const time = w.get('[data-testid="crew-time"]')
    expect(time.text()).toBe('21:30H – 23:30H')
    expect(time.classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))
    expect(w.find('[data-testid="crew-zone"]').exists()).toBe(false)
  })

  it('fin otro día: «llega vie 4 dic · 06:25H» en vez de +1', () => {
    const w = mountCard(
      dayActivity({
        start_local: '2026-12-03T23:10:00+01:00',
        end_local: '2026-12-04T06:25:00+01:00',
      })
    )
    expect(w.get('[data-testid="crew-time"]').text()).toContain('23:10H')
    expect(w.get('[data-testid="crew-arrives"]').text()).toBe('llega vie 4 dic · 06:25H')
    expect(w.text()).not.toContain('+1')
    expect(w.text()).not.toContain('– 06:25H')
  })

  it('zona solo si difiere de la de la cabecera', () => {
    const lisbon = dayActivity({
      start_local: '2026-12-04T10:00:00+00:00',
      end_local: null,
      timezone: 'Europe/Lisbon',
    })
    const other = mountCard(lisbon)
    expect(other.get('[data-testid="crew-zone"]').text()).toMatch(/^hora de Lisbon \((WET|GMT(\+0)?)\)$/)
    expect(other.get('[data-testid="crew-zone"]').classes()).toEqual(
      expect.arrayContaining(['text-[13px]', 'text-ink-2'])
    )
    const same = mountCard(lisbon, { zone: 'Europe/Lisbon' })
    expect(same.find('[data-testid="crew-zone"]').exists()).toBe(false)
  })

  it('con enrichment=null pinta los detalles de siempre (portal: detalles y mapa)', () => {
    const w = mountCard(
      dayActivity({
        enrichment: null,
        maps_url: 'https://maps.google.com/?q=1,2',
        details: { flight_number: 'IB123', airline: 'Iberia', gate: 'B12' },
      })
    )
    expect(w.find('[data-test="activity-enrichment"]').exists()).toBe(false)
    expect(w.get('[data-testid="crew-detail"]').text()).toContain('IB123')
    expect(w.get('[data-testid="crew-detail"]').text()).toContain('B12')
    expect(w.get('[data-testid="crew-map"]').attributes('href')).toBe(
      'https://maps.google.com/?q=1,2'
    )
  })

  it('sin enrichment (day): chip, distancia al hotel y Cómo llegar; traslado resaltado', () => {
    const w = mountCard(
      dayActivity({
        is_transfer: true,
        transfer: { distance_km: 11, duration_minutes: 20, transport_type: 'van' },
        hotel_distance: { distance_km: null, duration_minutes: 15, hotel_name: '' },
        directions_url: 'https://www.google.com/maps/dir/?api=1&destination=1,2',
      }),
      { variant: 'day' }
    )
    const root = w.get('[data-testid="day-activity"]')
    expect(root.classes()).toEqual(
      expect.arrayContaining(['bg-lime-soft', 'border-l-2', 'border-l-olive'])
    )
    expect(w.get('[data-testid="day-transfer-chip"]').text()).toBe('11 km · 20 min · furgoneta')
    expect(w.get('[data-testid="day-hotel-distance"]').text()).toBe('A 15 min del hotel')
    expect(w.find('[data-testid="day-directions"]').exists()).toBe(true)
  })

  it('con enrichment: bloque compacto en lugar del chip, la distancia y Cómo llegar', () => {
    const w = mountCard(
      dayActivity({
        is_transfer: true,
        transfer: { distance_km: 11, duration_minutes: 20, transport_type: 'van' },
        directions_url: 'https://www.google.com/maps/dir/?api=1&destination=1,2',
        details: { transport_type: 'van', vehicle_plate: '1234 ABC', driver_phone: '+34 600' },
        enrichment: transferEnrichment(),
      }),
      { variant: 'day' }
    )
    const block = w.get('[data-test="activity-enrichment"]')
    expect(block.attributes('data-kind')).toBe('transfer')
    expect(block.text()).toContain('Hotel Arts → Sala Apolo')
    expect(block.get('[data-test="transfer-route"]').attributes('href')).toContain('/maps/dir/')
    expect(w.find('[data-testid="day-transfer-chip"]').exists()).toBe(false)
    expect(w.find('[data-testid="day-directions"]').exists()).toBe(false)
    // Lo que el bloque compacto no pinta (matrícula y conductor) se conserva.
    expect(w.get('[data-testid="day-activity-detail"]').text()).toContain('1234 ABC')
    expect(w.find('a[href="tel:+34600"]').exists()).toBe(true)
  })

  it('cancelada tachada con StatusBadge y sin opacity', () => {
    const w = mountCard(dayActivity({ status: 'cancelled' }))
    expect(w.get('[data-testid="crew-status"]').text()).toBe('Cancelada')
    expect(w.get('p.line-through').text()).toBe('Concierto')
    expect(w.html()).not.toMatch(/opacity-/)
  })

  it('todo el día', () => {
    const w = mountCard(dayActivity({ all_day: true }))
    expect(w.get('[data-testid="crew-time"]').text()).toBe('Todo el día')
  })

  it('vuelo con enrichment: horas y zonas de los aeropuertos, no las de la actividad', () => {
    const w = mountCard(
      dayActivity({
        title: 'Vuelo a Nueva York',
        // La actividad está en la zona de la gira (Malta); los aeropuertos, en Madrid y JFK.
        start_local: '2026-12-04T11:00:00+01:00',
        end_local: '2026-12-04T19:00:00+01:00',
        timezone: 'Europe/Malta',
        enrichment: {
          kind: 'flight',
          transfer: null,
          venue: null,
          hotel: null,
          flight: {
            source: 'cirium',
            flight_number: 'IB6251',
            airline: 'Iberia',
            status: 'scheduled',
            departure: {
              code: 'MAD',
              city: 'Madrid',
              name: '',
              terminal: '4S',
              gate: '',
              local: '2026-12-04T11:00:00+01:00',
              timezone: 'Europe/Madrid',
            },
            arrival: {
              code: 'JFK',
              city: 'New York',
              name: '',
              terminal: '',
              baggage: '',
              local: '2026-12-04T13:00:00-05:00',
              timezone: 'America/New_York',
            },
            delay_departure_minutes: null,
            delay_arrival_minutes: null,
            estimated_departure_local: null,
            aircraft_type: '',
            updated_at: null,
          },
        },
      }),
      { zone: 'Europe/Malta' }
    )
    expect(w.get('[data-testid="crew-time"]').text()).toContain('11:00H – 13:00H')
    expect(w.text()).not.toContain('19:00H')
    expect(w.get('[data-testid="crew-zone"]').text()).toMatch(
      /^hora de Madrid \((CET|GMT\+1)\) → hora de New York \((EST|GMT-5)\)$/
    )
    expect(w.get('[data-test="flight-compact-line"]').text()).toContain('MAD 11:00H')
    expect(w.get('[data-test="flight-compact-line"]').text()).toContain('JFK 13:00H')
  })

  it('enrichment sin contenido: cae en detailLines y maps_url', () => {
    const w = mountCard(
      dayActivity({
        maps_url: 'https://maps.google.com/?q=1,2',
        details: { hotel_name: 'Hotel Arts' },
        enrichment: {
          kind: 'hotel',
          flight: null,
          transfer: null,
          venue: null,
          hotel: {
            name: '',
            address: '',
            check_in_time: '',
            confirmation_number: '',
            maps_url: null,
            directions_url: null,
          },
        },
      })
    )
    expect(w.find('[data-test="activity-enrichment"]').exists()).toBe(false)
    expect(w.get('[data-testid="crew-detail"]').text()).toContain('Hotel Arts')
    expect(w.get('[data-testid="crew-map"]').attributes('href')).toBe(
      'https://maps.google.com/?q=1,2'
    )
    expect(w.text()).toContain('Sala Apolo')
  })

  it('con bloque de traslado no repite el lugar; un maps_url que no es http no se enlaza', () => {
    const withBlock = mountCard(dayActivity({ enrichment: transferEnrichment() }))
    expect(withBlock.text().match(/Sala Apolo/g)).toHaveLength(1)
    const bad = mountCard(dayActivity({ maps_url: 'javascript:alert(1)' }))
    expect(bad.find('[data-testid="crew-map"]').exists()).toBe(false)
  })
})
