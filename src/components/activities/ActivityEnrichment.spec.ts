import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { Settings } from 'luxon'
import i18n from '@/i18n'
import type { ActivityEnrichment as Enrichment } from '@/types/enrichment'
import {
  flightEnrichment,
  hotelEnrichment,
  transferEnrichment,
  venueEnrichment,
} from '@/test/enrichment'
import ActivityEnrichment from './ActivityEnrichment.vue'

const originalZone = Settings.defaultZone

beforeEach(() => {
  i18n.global.locale.value = 'es'
  // Zona del «navegador» distinta de la de la actividad: las horas salen del offset del ISO.
  Settings.defaultZone = 'Asia/Tokyo'
})

afterEach(() => {
  Settings.defaultZone = originalZone
})

function mountWith(
  enrichment: Enrichment,
  variant: 'full' | 'compact' = 'full',
  zone = 'Europe/Madrid'
) {
  return mount(ActivityEnrichment, {
    props: { enrichment, variant, zone },
    global: { plugins: [i18n] },
  })
}

function text(w: VueWrapper, sel: string): string {
  return w.get(`[data-test="${sel}"]`).text()
}

function expectExternalLinks(w: VueWrapper) {
  const links = w.findAll('a[href^="http"]')
  expect(links.length).toBeGreaterThan(0)
  for (const a of links) {
    expect(a.attributes('target')).toBe('_blank')
    expect(a.attributes('rel')).toBe('noopener noreferrer')
  }
}

describe('ActivityEnrichment › vuelo', () => {
  it('full: número, aerolínea, estado, salida y llegada con «H», terminal, puerta, cinta y Cirium', () => {
    const w = mountWith(flightEnrichment())
    expect(w.get('[data-test="activity-enrichment"]').attributes('data-kind')).toBe('flight')
    expect(text(w, 'flight-heading')).toBe('IB3456 · Iberia')
    expect(text(w, 'flight-status')).toBe('Programado')
    expect(text(w, 'flight-departure')).toContain('MAD')
    expect(text(w, 'flight-departure')).toContain('Madrid')
    expect(text(w, 'flight-departure-time')).toBe('09:30H')
    expect(text(w, 'flight-departure-gate')).toBe('Terminal 4 · Puerta K82')
    expect(text(w, 'flight-arrival')).toContain('LIS')
    expect(text(w, 'flight-arrival-time')).toBe('10:45H')
    expect(text(w, 'flight-arrival-belt')).toBe('Terminal 1 · Cinta 7')
    // Llegada en otra zona que la de referencia: lleva su abreviatura; mismo día, sin fecha.
    expect(w.find('[data-test="flight-arrival-zone"]').exists()).toBe(true)
    expect(w.find('[data-test="flight-arrival-day"]').exists()).toBe(false)
    expect(text(w, 'flight-aircraft')).toBe('Avión A321')
    expect(text(w, 'flight-source')).toMatch(/^Datos de Cirium · actualizado /)
  })

  it('manual: sin atribución a Cirium y sin badge con estado null; campos vacíos no se pintan', () => {
    const w = mountWith(
      flightEnrichment({
        source: 'manual',
        status: null,
        airline: '',
        aircraft_type: '',
        updated_at: null,
        departure: {
          code: 'MAD',
          city: '',
          name: '',
          terminal: '',
          gate: '',
          local: '2026-12-04T09:30:00+01:00',
          timezone: 'Europe/Madrid',
        },
        arrival: {
          code: 'LIS',
          city: '',
          name: '',
          terminal: '',
          baggage: '',
          local: null,
          timezone: null,
        },
      })
    )
    expect(text(w, 'flight-heading')).toBe('IB3456')
    expect(w.find('[data-test="flight-status"]').exists()).toBe(false)
    expect(w.find('[data-test="flight-source"]').exists()).toBe(false)
    expect(w.find('[data-test="flight-aircraft"]').exists()).toBe(false)
    expect(w.find('[data-test="flight-departure-gate"]').exists()).toBe(false)
    expect(w.find('[data-test="flight-arrival-time"]').exists()).toBe(false)
    expect(w.find('[data-test="flight-arrival-belt"]').exists()).toBe(false)
  })

  it('estado unknown → sin badge', () => {
    const w = mountWith(flightEnrichment({ status: 'unknown' }))
    expect(w.find('[data-test="flight-status"]').exists()).toBe(false)
  })

  it('con retraso: badge de retraso, programada tachada y la estimada al lado', () => {
    const w = mountWith(
      flightEnrichment({
        delay_departure_minutes: 25,
        estimated_departure_local: '2026-12-04T09:55:00+01:00',
      })
    )
    expect(text(w, 'flight-status')).toBe('Retraso +25 min')
    expect(w.get('[data-test="flight-status"]').attributes('data-status')).toBe('pending')
    const scheduled = w.get('[data-test="flight-departure-time"]')
    expect(scheduled.classes()).toContain('line-through')
    expect(scheduled.classes()).toContain('text-ink-2')
    expect(text(w, 'flight-estimated')).toBe('Estimada 09:55H')
  })

  it('llegada otro día: fecha corta', () => {
    const w = mountWith(
      flightEnrichment({
        departure: {
          code: 'MAD',
          city: 'Madrid',
          name: '',
          terminal: '',
          gate: '',
          local: '2026-12-04T23:30:00+01:00',
          timezone: 'Europe/Madrid',
        },
        arrival: {
          code: 'JFK',
          city: 'Nueva York',
          name: '',
          terminal: '',
          baggage: '',
          local: '2026-12-05T08:10:00-05:00',
          timezone: 'America/New_York',
        },
      })
    )
    expect(text(w, 'flight-arrival-time')).toBe('08:10H')
    expect(text(w, 'flight-arrival-day')).toBe('sáb 5 dic')
  })

  it('compacto: una línea con ruta, horas, terminal y puerta, más el badge', () => {
    const w = mountWith(flightEnrichment(), 'compact')
    expect(text(w, 'flight-compact-line')).toBe('MAD 09:30H → LIS 10:45H · T4 · Puerta K82')
    expect(text(w, 'flight-status')).toBe('Programado')
    expect(w.find('[data-test="flight-departure"]').exists()).toBe(false)
  })
})

describe('ActivityEnrichment › traslado', () => {
  it('full: origen y destino, «aproximado» solo con estimated, chip, matrícula, conductor y ruta', () => {
    const w = mountWith(transferEnrichment())
    const origin = w.get('[data-test="transfer-origin"]')
    expect(origin.text()).toContain('Hotel Arts')
    expect(origin.text()).toContain('Carrer de la Marina 19, Barcelona')
    expect(origin.find('[data-test="transfer-estimated"]').text()).toBe('aproximado')
    const destination = w.get('[data-test="transfer-destination"]')
    expect(destination.text()).toContain('Palau Sant Jordi')
    expect(destination.find('[data-test="transfer-estimated"]').exists()).toBe(false)
    expect(text(w, 'transfer-chip')).toBe('6,4 km · 15 min · Furgoneta')
    expect(text(w, 'transfer-plate')).toBe('Matrícula: 1234ABC')
    expect(text(w, 'transfer-driver')).toContain('Jordi')
    expect(w.get('[data-test="transfer-driver"] a').attributes('href')).toBe('tel:+34600000000')
    const route = w.get('[data-test="transfer-route"]')
    expect(route.text()).toBe('Ver ruta en Maps')
    expect(route.attributes('href')).toContain('maps/dir/?api=1')
    expect(route.classes()).toContain('min-h-[44px]')
    expect(route.classes()).toContain('lg:min-h-0')
    expectExternalLinks(w)
  })

  it('campos vacíos no se pintan', () => {
    const w = mountWith(
      transferEnrichment({
        distance_km: null,
        duration_minutes: null,
        transport_type: null,
        vehicle_plate: '',
        driver_name: '',
        driver_phone: '',
        route_url: null,
      })
    )
    expect(w.find('[data-test="transfer-chip"]').exists()).toBe(false)
    expect(w.find('[data-test="transfer-plate"]').exists()).toBe(false)
    expect(w.find('[data-test="transfer-driver"]').exists()).toBe(false)
    expect(w.find('[data-test="transfer-route"]').exists()).toBe(false)
  })

  it('sin nombre de conductor y con un teléfono sin dígitos no hay fila «Conductor»', () => {
    const w = mountWith(transferEnrichment({ driver_name: '', driver_phone: 'pendiente' }))
    expect(w.find('[data-test="transfer-driver"]').exists()).toBe(false)
  })

  it('enlaces en línea (origen, teléfono) con objetivo táctil de 44 px en móvil', () => {
    const w = mountWith(transferEnrichment())
    const links = [
      w.get('[data-test="transfer-origin"] a'),
      w.get('[data-test="transfer-driver"] a'),
    ]
    for (const a of links) {
      expect(a.classes()).toContain('min-h-[44px]')
      expect(a.classes()).toContain('lg:min-h-0')
    }
  })

  it('compacto: origen → destino, chip y enlace a la ruta', () => {
    const w = mountWith(transferEnrichment(), 'compact')
    expect(w.text()).toContain('Hotel Arts → Palau Sant Jordi')
    expect(text(w, 'transfer-chip')).toBe('6,4 km · 15 min · Furgoneta')
    expectExternalLinks(w)
  })
})

describe('ActivityEnrichment › recinto', () => {
  it('full: nombre, dirección, distancia al hotel y botones de mapa y ruta', () => {
    const w = mountWith(venueEnrichment())
    expect(text(w, 'venue-name')).toBe('Palau Sant Jordi')
    expect(text(w, 'venue-address')).toBe('Passeig Olímpic 5-7, Barcelona')
    expect(text(w, 'venue-hotel')).toBe('A 15 min (6,4 km) de Hotel Arts')
    expect(text(w, 'venue-map')).toBe('Ver en el mapa')
    expect(text(w, 'venue-directions')).toBe('Cómo llegar')
    expect(w.find('[data-test="venue-phone"]').exists()).toBe(false)
    expect(w.find('[data-test="venue-website"]').exists()).toBe(false)
    expect(w.find('[data-test="venue-capacity"]').exists()).toBe(false)
    expectExternalLinks(w)
  })

  it('con teléfono, web y aforo (venue FK); sin km en el hotel', () => {
    const w = mountWith(
      venueEnrichment({
        phone: '+34 932 00 00 00',
        website: 'https://www.palausantjordi.cat/',
        capacity: 17000,
        hotel: { name: 'Hotel Arts', distance_km: null, duration_minutes: 15 },
      })
    )
    expect(w.get('[data-test="venue-phone"]').attributes('href')).toBe('tel:+34932000000')
    expect(text(w, 'venue-website')).toBe('palausantjordi.cat')
    expect(text(w, 'venue-capacity')).toBe('Aforo: 17.000')
    expect(text(w, 'venue-hotel')).toBe('A 15 min de Hotel Arts')
    expectExternalLinks(w)
  })

  it('no enlaza URLs que no sean http(s)', () => {
    const w = mountWith(
      venueEnrichment({ website: 'javascript:alert(1)', maps_url: 'javascript:alert(1)' })
    )
    expect(w.find('[data-test="venue-website"]').exists()).toBe(false)
    expect(w.find('[data-test="venue-map"]').exists()).toBe(false)
    expect(w.html()).not.toContain('javascript:')
  })

  it('compacto: «nombre · distancia al hotel» y enlaces externos', () => {
    const w = mountWith(venueEnrichment(), 'compact')
    expect(text(w, 'enrichment-venue')).toContain(
      'Palau Sant Jordi · A 15 min (6,4 km) de Hotel Arts'
    )
    expect(text(w, 'venue-map')).toBe('Ver en el mapa')
    expect(text(w, 'venue-directions')).toBe('Cómo llegar')
    expectExternalLinks(w)
  })

  it('teléfono sin dígitos: texto sin enlace; aforo con separador de miles', () => {
    const w = mountWith(venueEnrichment({ phone: 'en taquilla', capacity: 17000 }))
    const phone = w.get('[data-test="venue-phone"]')
    expect(phone.element.tagName).toBe('SPAN')
    expect(phone.text()).toBe('en taquilla')
    expect(text(w, 'venue-capacity')).toBe('Aforo: 17.000')
  })

  it('enlaces en línea con objetivo táctil de 44 px en móvil', () => {
    const w = mountWith(
      venueEnrichment({ phone: '+34 932 00 00 00', website: 'https://www.palausantjordi.cat/' })
    )
    for (const sel of ['venue-phone', 'venue-website']) {
      const classes = w.get(`[data-test="${sel}"]`).classes()
      expect(classes).toContain('min-h-[44px]')
      expect(classes).toContain('lg:min-h-0')
    }
  })

  it('sin hotel no hay línea de distancia', () => {
    const w = mountWith(venueEnrichment({ hotel: null }))
    expect(w.find('[data-test="venue-hotel"]').exists()).toBe(false)
  })
})

describe('ActivityEnrichment › hotel', () => {
  it('full: nombre, dirección, check-in con «H», localizador y botones', () => {
    const w = mountWith(hotelEnrichment())
    expect(text(w, 'hotel-name')).toBe('Hotel Arts')
    expect(text(w, 'hotel-checkin')).toBe('Check-in desde 15:00H')
    expect(text(w, 'hotel-confirmation')).toBe('Localizador: ABC123')
    expect(text(w, 'hotel-map')).toBe('Ver en el mapa')
    expect(text(w, 'hotel-directions')).toBe('Cómo llegar')
    expectExternalLinks(w)
  })

  it('check-in que no es HH:MM se pinta tal cual', () => {
    const w = mountWith(hotelEnrichment({ check_in_time: 'a partir de mediodía' }))
    expect(text(w, 'hotel-checkin')).toBe('Check-in desde a partir de mediodía')
  })

  it('compacto: nombre · check-in y enlaces', () => {
    const w = mountWith(hotelEnrichment(), 'compact')
    expect(text(w, 'hotel-compact-line').replace(/\s+/g, ' ')).toBe(
      'Hotel Arts · Check-in desde 15:00H'
    )
    expect(w.get('[data-test="hotel-compact-line"] .font-time').text()).toBe('15:00H')
    expectExternalLinks(w)
  })
})

describe('ActivityEnrichment › sin nada que pintar', () => {
  it('no renderiza el bloque', () => {
    const w = mountWith(
      hotelEnrichment({
        name: '',
        address: '',
        check_in_time: '',
        confirmation_number: '',
        maps_url: null,
        directions_url: null,
      })
    )
    expect(w.find('[data-test="activity-enrichment"]').exists()).toBe(false)
  })

  it('kind sin su clave rellena no renderiza el bloque', () => {
    const w = mountWith({ kind: 'venue', flight: null, transfer: null, venue: null, hotel: null })
    expect(w.find('[data-test="activity-enrichment"]').exists()).toBe(false)
  })
})
