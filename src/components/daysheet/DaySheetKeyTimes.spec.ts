import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { keyTime } from '@/test/daySheet'
import DaySheetKeyTimes from './DaySheetKeyTimes.vue'

beforeAll(() => {
  vi.stubEnv('TZ', 'Pacific/Auckland')
})
afterAll(() => {
  vi.unstubAllEnvs()
})
beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('DaySheetKeyTimes', () => {
  it('tres tarjetas en una fila; la clave null pinta — y su texto', () => {
    const w = mount(DaySheetKeyTimes, {
      props: {
        zone: 'Europe/Madrid',
        keyTimes: {
          departure: keyTime({
            start_local: '2026-12-04T08:15:00+01:00',
            subtitle: 'Hotel → Sala',
          }),
          flight: null,
          show: keyTime({ start_local: '2026-12-04T23:30:00+01:00' }),
        },
      },
      global: { plugins: [i18n] },
    })
    expect(w.get('[data-testid="day-key-times"]').classes()).toEqual(
      expect.arrayContaining(['grid', 'grid-cols-3'])
    )
    const cards = w.findAll('[data-testid="day-key-time"]')
    expect(cards.map((c) => c.attributes('data-key'))).toEqual(['departure', 'flight', 'show'])
    // Hora del offset del ISO, no la del navegador (Auckland).
    expect(cards[0].get('[data-testid="day-key-time-value"]').text()).toBe('08:15H')
    expect(cards[0].text()).toContain('Hotel → Sala')
    expect(cards[1].get('[data-testid="day-key-time-value"]').text()).toBe('—')
    expect(cards[1].text()).toContain('Sin vuelo')
    // "23:30H" no se parte: una sola línea, monoespaciada con cifras tabulares.
    const show = cards[2].get('[data-testid="day-key-time-value"]')
    expect(show.text()).toBe('23:30H')
    expect(show.classes()).toEqual(
      expect.arrayContaining(['font-time', 'tnum', 'whitespace-nowrap', 'text-[20px]'])
    )
  })

  it('una hora clave en otra zona lleva su abreviatura', () => {
    const w = mount(DaySheetKeyTimes, {
      props: {
        zone: 'Europe/Madrid',
        keyTimes: {
          departure: null,
          flight: keyTime({ start_local: '2026-12-04T10:00:00+00:00', timezone: 'Europe/Lisbon' }),
          show: null,
        },
      },
      global: { plugins: [i18n] },
    })
    const flight = w.findAll('[data-testid="day-key-time"]')[1]
    expect(flight.text()).toMatch(/10:00H\s*(WET|GMT)/)
  })
})

describe('DaySheetKeyTimes › ruta (spec 2026-12-07 R)', () => {
  function captions(keyTimes: Parameters<typeof keyTime>[0][]) {
    const [departure, flight] = keyTimes
    const w = mount(DaySheetKeyTimes, {
      props: {
        zone: 'Europe/Madrid',
        keyTimes: { departure: keyTime(departure), flight: keyTime(flight), show: null },
      },
      global: { plugins: [i18n] },
    })
    return w.findAll('[data-testid="day-key-time-caption"]').map((c) => ({
      text: c.text(),
      title: c.attributes('title'),
    }))
  }

  it('con `route` pinta la ruta traducida y el prefijo del vuelo; el title lleva lo mismo', () => {
    const [dep, fl] = captions([
      { subtitle: 'Desde Hotel', route: { origin: 'Hotel', destination: '' }, subtitle_prefix: '' },
      {
        subtitle: 'IB3456 · Desde MAD',
        route: { origin: 'MAD', destination: '' },
        subtitle_prefix: 'IB3456',
      },
    ])
    expect(dep).toEqual({ text: 'Desde Hotel', title: 'Desde Hotel' })
    expect(fl).toEqual({ text: 'IB3456 · Desde MAD', title: 'IB3456 · Desde MAD' })
  })

  it('solo destino → «Hasta Y»; en inglés «From X» / «To Y»', () => {
    i18n.global.locale.value = 'en'
    const [dep, fl] = captions([
      { subtitle: 'Hasta Aeropuerto', route: { origin: '', destination: 'Airport' } },
      { subtitle: 'IB1 · MAD → LIS', route: { origin: 'MAD', destination: '' }, subtitle_prefix: 'IB1' },
    ])
    expect(dep.text).toBe('To Airport')
    expect(fl.text).toBe('IB1 · From MAD')
  })

  it('sin `route` (backend anterior o no es traslado) cae a subtitle y luego al título', () => {
    const [dep, fl] = captions([
      { subtitle: 'Hotel → Sala', route: null },
      { subtitle: '', title: 'Vuelo a Lisboa' },
    ])
    expect(dep.text).toBe('Hotel → Sala')
    expect(fl.text).toBe('Vuelo a Lisboa')
  })
})
