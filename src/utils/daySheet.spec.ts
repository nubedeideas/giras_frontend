import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import {
  dayKindLabel,
  distanceLabel,
  durationLabel,
  fullDayLabel,
  hotelDistanceLabel,
  noonIso,
  transferChip,
  zoneLabel,
} from './daySheet'

const t = (key: string, named?: Record<string, unknown>) =>
  named ? i18n.global.t(key, named) : i18n.global.t(key)

describe('distanceLabel', () => {
  it('un decimal por debajo de 10, con la coma del idioma', () => {
    expect(distanceLabel(6.4, 'es')).toBe('6,4 km')
    expect(distanceLabel(6.4, 'en')).toBe('6.4 km')
    expect(distanceLabel(6, 'es')).toBe('6 km')
  })

  it('entero desde 10', () => {
    expect(distanceLabel(120.4, 'es')).toBe('120 km')
    expect(distanceLabel(10, 'es')).toBe('10 km')
  })

  it('vacío sin valor', () => {
    expect(distanceLabel(null, 'es')).toBe('')
    expect(distanceLabel(undefined, 'es')).toBe('')
  })
})

describe('durationLabel', () => {
  it('minutos, horas y minutos, y horas justas', () => {
    expect(durationLabel(15)).toBe('15 min')
    expect(durationLabel(80)).toBe('1 h 20 min')
    expect(durationLabel(60)).toBe('1 h')
    expect(durationLabel(null)).toBe('')
  })
})

describe('transferChip', () => {
  it('une distancia, duración y vehículo traducido', () => {
    i18n.global.locale.value = 'es'
    expect(
      transferChip({ distance_km: 11, duration_minutes: 20, transport_type: 'bus' }, t, 'es')
    ).toBe('11 km · 20 min · autobús')
  })

  it('omite las partes vacías y los tipos other o desconocidos', () => {
    i18n.global.locale.value = 'es'
    expect(
      transferChip({ distance_km: null, duration_minutes: 15, transport_type: null }, t, 'es')
    ).toBe('15 min')
    expect(
      transferChip({ distance_km: 6.4, duration_minutes: null, transport_type: 'other' }, t, 'es')
    ).toBe('6,4 km')
    expect(transferChip(null, t, 'es')).toBe('')
  })
})

describe('hotelDistanceLabel', () => {
  it('con y sin nombre de hotel', () => {
    i18n.global.locale.value = 'es'
    expect(
      hotelDistanceLabel({ distance_km: 4, duration_minutes: 15, hotel_name: 'Hotel Arts' }, t)
    ).toBe('A 15 min de Hotel Arts')
    expect(hotelDistanceLabel({ distance_km: null, duration_minutes: 15, hotel_name: '' }, t)).toBe(
      'A 15 min del hotel'
    )
    expect(hotelDistanceLabel(null, t)).toBe('')
  })
})

describe('zoneLabel', () => {
  it('ciudad de la IANA con espacios y abreviatura', () => {
    expect(zoneLabel('America/Mexico_City', noonIso('2026-12-04', 'America/Mexico_City'))).toMatch(
      /^Mexico City \((CST|GMT-6)\)$/
    )
    expect(zoneLabel('Europe/Madrid', noonIso('2026-12-04', 'Europe/Madrid'))).toMatch(
      /^Madrid \((CET|GMT\+1)\)$/
    )
  })

  it('UTC no se repite', () => {
    expect(zoneLabel('UTC', noonIso('2026-12-04', 'UTC'))).toBe('UTC')
  })
})

describe('fullDayLabel y dayKindLabel', () => {
  it('fecha larga en el idioma', () => {
    expect(fullDayLabel('2026-12-04', 'es')).toBe('viernes, 4 de diciembre')
    expect(fullDayLabel('2026-12-04', 'en')).toBe('Friday, December 4')
  })

  it('tipo de día traducido', () => {
    i18n.global.locale.value = 'es'
    expect(dayKindLabel('travel_rehearsal', t)).toBe('Viaje y prueba')
  })
})
