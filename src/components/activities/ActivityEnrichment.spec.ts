import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
import { zoneAbbr } from '@/utils/crewPortal'
import ActivityEnrichment from './ActivityEnrichment.vue'

// Espía sobre `zoneAbbr` (implementación real): el vuelo compacto no debe pedir abreviaturas.
vi.mock('@/utils/crewPortal', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/crewPortal')>()
  return { ...actual, zoneAbbr: vi.fn(actual.zoneAbbr) }
})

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

  describe('compacto (dos bloques con raíl)', () => {
    const transatlantic = {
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
    }

    it('cabecera, salida antes que llegada, horas con H, IATA + ciudad, terminal y cinta', () => {
      vi.mocked(zoneAbbr).mockClear()
      const w = mountWith(flightEnrichment(), 'compact')
      expect(text(w, 'flight-heading')).toBe('IB3456 · Iberia')
      expect(text(w, 'flight-status')).toBe('Programado')
      const html = w.html()
      expect(html.indexOf('data-test="flight-departure"')).toBeLessThan(
        html.indexOf('data-test="flight-arrival"')
      )
      const dep = w.get('[data-test="flight-departure"]')
      expect(dep.text()).toContain('Salida')
      expect(dep.text()).toContain('MAD · Madrid')
      expect(text(w, 'flight-departure-time')).toBe('09:30H')
      expect(w.get('[data-test="flight-departure-time"]').classes()).toEqual(
        expect.arrayContaining(['font-time', 'tnum', 'text-[20px]'])
      )
      expect(text(w, 'flight-departure-gate')).toBe('Terminal 4 · Puerta K82')
      const arr = w.get('[data-test="flight-arrival"]')
      expect(arr.text()).toContain('Llegada')
      expect(arr.text()).toContain('LIS · Lisboa')
      expect(text(w, 'flight-arrival-time')).toBe('10:45H')
      expect(text(w, 'flight-arrival-belt')).toBe('Terminal 1 · Cinta 7')
      expect(w.find('[data-test="flight-arrival-day"]').exists()).toBe(false)
      // Duración entre +01:00 y +00:00: 09:30 CET → 10:45 WET son 2 h 15 min.
      expect(text(w, 'route-rail-label')).toBe('2 h 15 min')
      expect(w.get('[data-test="route-rail-label"]').attributes('aria-hidden')).toBe('true')
      expect(w.get('[data-test="route-rail-label"]').attributes('aria-label')).toBeUndefined()
      expect(text(w, 'route-rail-label-sr')).toBe('Duración del vuelo: 2 h 15 min')
      // Sin abreviaturas de zona: ni se piden ni salen en el texto.
      expect(zoneAbbr).not.toHaveBeenCalled()
      expect(w.text()).not.toMatch(/\b(CET|WET|GMT|UTC)\b|hora de/)
      expect(w.find('[data-test="flight-compact-line"]').exists()).toBe(false)
    })

    it('llegada otro día: «sáb 5 dic» junto a la hora', () => {
      const w = mountWith(flightEnrichment(transatlantic), 'compact')
      expect(text(w, 'flight-arrival-time')).toBe('08:10H')
      expect(text(w, 'flight-arrival-day')).toBe('sáb 5 dic')
      expect(text(w, 'route-rail-label')).toBe('14 h 40 min')
    })

    it('retraso: programada tachada y la estimada al lado', () => {
      const w = mountWith(
        flightEnrichment({
          delay_departure_minutes: 35,
          estimated_departure_local: '2026-12-04T10:05:00+01:00',
        }),
        'compact'
      )
      const scheduled = w.get('[data-test="flight-departure-time"]')
      expect(scheduled.text()).toBe('09:30H')
      expect(scheduled.classes()).toEqual(expect.arrayContaining(['line-through', 'text-ink-2']))
      expect(text(w, 'flight-estimated')).toBe('Estimada 10:05H')
      expect(text(w, 'flight-status')).toBe('Retraso +35 min')
    })

    it('sin hora de llegada: sin hora ni duración', () => {
      const w = mountWith(
        flightEnrichment({
          arrival: {
            code: 'LIS',
            city: '',
            name: '',
            terminal: '',
            baggage: '',
            local: null,
            timezone: null,
          },
        }),
        'compact'
      )
      expect(w.find('[data-test="flight-arrival-time"]').exists()).toBe(false)
      expect(w.find('[data-test="route-rail-label"]').exists()).toBe(false)
      expect(w.get('[data-test="flight-arrival"]').text()).toContain('LIS')
    })

    it('nota «Horas locales de cada aeropuerto» solo si alguna zona difiere', () => {
      // Lisboa ≠ Madrid (cabecera en Madrid).
      const differs = mountWith(flightEnrichment(), 'compact', 'Europe/Madrid')
      expect(text(differs, 'flight-local-note')).toBe('Horas locales de cada aeropuerto')
      expect(differs.findAll('[data-test="flight-local-note"]')).toHaveLength(1)

      const sameZone = {
        departure: { ...transatlantic.departure, local: '2026-12-04T09:30:00+01:00' },
        arrival: {
          ...transatlantic.arrival,
          code: 'BCN',
          city: 'Barcelona',
          local: '2026-12-04T10:45:00+01:00',
          timezone: 'Europe/Madrid',
        },
      }
      const same = mountWith(flightEnrichment(sameZone), 'compact', 'Europe/Madrid')
      expect(same.find('[data-test="flight-local-note"]').exists()).toBe(false)
      // Mismas zonas entre sí, pero la salida en otra zona que la de la cabecera.
      const header = mountWith(flightEnrichment(sameZone), 'compact', 'Europe/Lisbon')
      expect(header.find('[data-test="flight-local-note"]').exists()).toBe(true)
    })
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

  it('full sin route_url (sin origen): «Ver destino en el mapa» y sin botón de ruta', () => {
    const w = mountWith(
      transferEnrichment({
        origin: { name: '', address: '', maps_url: null, estimated: false },
        destination: {
          name: 'Palau Sant Jordi',
          address: '',
          maps_url: 'https://www.google.com/maps/search/?api=1&query=Palau%20Sant%20Jordi',
          estimated: false,
        },
        route_url: null,
      })
    )
    expect(w.find('[data-test="transfer-route"]').exists()).toBe(false)
    const map = w.get('[data-test="transfer-destination-map"]')
    expect(map.text()).toBe('Ver destino en el mapa')
    expect(map.attributes('href')).toContain('maps/search/?api=1')
    expectExternalLinks(w)
  })

  describe('compacto (dos bloques con raíl)', () => {
    const timed = {
      start_local: '2026-12-04T07:00:00+01:00',
      end_local: null,
      estimated_arrival_local: '2026-12-04T07:19:00+01:00',
      timezone: 'Europe/Madrid',
      distance_km: 8.5,
      duration_minutes: 19,
    }

    it('horas de origen y destino, lugares, raíl con distancia y duración, pie y ruta', () => {
      const w = mountWith(
        transferEnrichment({ ...timed, end_local: '2026-12-04T07:30:00+01:00' }),
        'compact'
      )
      const html = w.html()
      expect(html.indexOf('data-test="transfer-origin"')).toBeLessThan(
        html.indexOf('data-test="transfer-destination"')
      )
      const origin = w.get('[data-test="transfer-origin"]')
      expect(origin.text()).toContain('Origen')
      expect(origin.text()).toContain('Hotel Arts')
      expect(origin.text()).toContain('Carrer de la Marina 19, Barcelona')
      expect(origin.find('[data-test="transfer-estimated"]').text()).toBe('aproximado')
      expect(text(w, 'transfer-start-time')).toBe('07:00H')
      expect(w.get('[data-test="transfer-start-time"]').classes()).toEqual(
        expect.arrayContaining(['font-time', 'tnum'])
      )
      const destination = w.get('[data-test="transfer-destination"]')
      expect(destination.text()).toContain('Palau Sant Jordi')
      expect(destination.find('[data-test="transfer-estimated"]').exists()).toBe(false)
      // Con hora de fin del TM, la estimada no se pinta.
      expect(text(w, 'transfer-end-time')).toBe('07:30H')
      expect(w.find('[data-test="transfer-eta"]').exists()).toBe(false)
      expect(text(w, 'route-rail-label')).toBe('8,5 km · 19 min')
      expect(text(w, 'transfer-vehicle')).toBe('Furgoneta')
      expect(text(w, 'transfer-plate')).toBe('Matrícula: 1234ABC')
      expect(w.get('[data-test="transfer-driver"] a').attributes('href')).toBe('tel:+34600000000')
      const route = w.get('[data-test="transfer-route"]')
      expect(route.text()).toBe('Ver ruta en Maps')
      expect(route.attributes('target')).toBe('_blank')
      expect(route.attributes('rel')).toBe('noopener noreferrer')
      expect(w.find('[data-test="transfer-destination-map"]').exists()).toBe(false)
      expectExternalLinks(w)
    })

    it('sin hora de fin: «≈ 07:19H» con su texto accesible', () => {
      const w = mountWith(transferEnrichment(timed), 'compact')
      const eta = w.get('[data-test="transfer-eta"]')
      expect(eta.text()).toBe('≈ 07:19H')
      expect(eta.attributes('aria-hidden')).toBe('true')
      expect(eta.attributes('aria-label')).toBeUndefined()
      expect(eta.attributes('title')).toBe('Llegada estimada: 07:19H')
      const sr = w.get('[data-test="transfer-eta-sr"]')
      expect(sr.text()).toBe('Llegada estimada: 07:19H')
      expect(sr.classes()).toContain('sr-only')
      expect(w.find('[data-test="transfer-end-time"]').exists()).toBe(false)
    })

    it('sin origen ni route_url: «Origen por confirmar» y «Ver destino en el mapa»', () => {
      const w = mountWith(
        transferEnrichment({
          ...timed,
          origin: { name: '', address: '', maps_url: null, estimated: false },
          destination: {
            name: 'Miami International Airport',
            address: '',
            maps_url: 'https://www.google.com/maps/search/?api=1&query=Miami',
            estimated: true,
          },
          route_url: null,
        }),
        'compact'
      )
      expect(text(w, 'transfer-origin-unknown')).toBe('Origen por confirmar')
      expect(w.get('[data-test="transfer-origin-unknown"]').classes()).toContain('text-ink-2')
      expect(w.find('[data-test="transfer-route"]').exists()).toBe(false)
      const map = w.get('[data-test="transfer-destination-map"]')
      expect(map.text()).toBe('Ver destino en el mapa')
      expect(map.attributes('href')).toBe('https://www.google.com/maps/search/?api=1&query=Miami')
      expect(
        w.get('[data-test="transfer-destination"] [data-test="transfer-estimated"]').text()
      ).toBe('aproximado')
      expectExternalLinks(w)
    })

    it('sin destino ni hora: «Destino por confirmar» bajo la etiqueta', () => {
      const w = mountWith(
        transferEnrichment({
          ...timed,
          estimated_arrival_local: null,
          destination: { name: '', address: '', maps_url: null, estimated: false },
          route_url: null,
        }),
        'compact'
      )
      const destination = w.get('[data-test="transfer-destination"]')
      expect(destination.text()).toContain('Destino')
      expect(text(w, 'transfer-destination-unknown')).toBe('Destino por confirmar')
      expect(w.get('[data-test="transfer-destination-unknown"]').classes()).toContain('text-ink-2')
      expect(w.find('[data-test="transfer-eta"]').exists()).toBe(false)
      expect(w.find('[data-test="transfer-end-time"]').exists()).toBe(false)
    })

    it('null en las horas (backend): sin horas ni estimada, sin romper', () => {
      const w = mountWith(
        transferEnrichment({ start_local: null, end_local: null, estimated_arrival_local: null }),
        'compact'
      )
      expect(w.find('[data-test="transfer-start-time"]').exists()).toBe(false)
      expect(w.find('[data-test="transfer-end-time"]').exists()).toBe(false)
      expect(w.find('[data-test="transfer-eta"]').exists()).toBe(false)
      expect(text(w, 'transfer-destination')).toContain('Palau Sant Jordi')
      expect(w.find('[data-test="transfer-destination-unknown"]').exists()).toBe(false)
    })

    it('backend anterior (sin start_local): sin horas en el bloque; solo la distancia', () => {
      const w = mountWith(transferEnrichment({ duration_minutes: null }), 'compact')
      expect(w.find('[data-test="transfer-start-time"]').exists()).toBe(false)
      expect(w.find('[data-test="transfer-end-time"]').exists()).toBe(false)
      expect(w.find('[data-test="transfer-eta"]').exists()).toBe(false)
      expect(text(w, 'route-rail-label')).toBe('6,4 km')
    })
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
