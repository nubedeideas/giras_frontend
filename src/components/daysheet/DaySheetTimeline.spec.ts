import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { dayActivity, daySheet } from '@/test/daySheet'
import DaySheetTimeline from './DaySheetTimeline.vue'

beforeAll(() => {
  vi.stubEnv('TZ', 'Pacific/Auckland')
})
afterAll(() => {
  vi.unstubAllEnvs()
})
beforeEach(() => {
  i18n.global.locale.value = 'es'
})

function mountTimeline(activities = daySheet().activities) {
  return mount(DaySheetTimeline, {
    props: { activities, zone: 'Europe/Madrid' },
    global: { plugins: [i18n] },
  })
}

describe('DaySheetTimeline', () => {
  it('resalta el traslado con su chip, sin repetir el tipo en crudo', () => {
    const w = mountTimeline()
    const rows = w.findAll('[data-testid="day-activity"]')
    expect(rows).toHaveLength(3)
    const transfer = rows[1]
    expect(transfer.attributes('data-transfer')).toBe('true')
    expect(transfer.classes()).toEqual(
      expect.arrayContaining(['bg-lime-soft', 'border-l-2', 'border-l-olive'])
    )
    expect(rows[0].classes()).not.toContain('bg-lime-soft')
    expect(rows[0].classes()).toContain('bg-bg-3')
    const chip = transfer.get('[data-testid="day-transfer-chip"]')
    expect(chip.text()).toBe('11 km · 20 min · furgoneta')
    expect(chip.classes()).toEqual(expect.arrayContaining(['font-time', 'tnum', 'text-[13px]']))
    expect(transfer.text()).toContain('1234 ABC')
    expect(transfer.text()).not.toMatch(/\bvan\b/)
  })

  it('con transport_type other, el texto original del vehículo sigue en los detalles', () => {
    const w = mountTimeline([
      dayActivity({
        uuid: 'ferry',
        title: 'Ferry a Ibiza',
        activity_type: {
          code: 'transport',
          name: 'Traslado',
          category: 'logistics',
          icon: 'van',
          color: '#7a7a7a',
        },
        details: { transport_type: 'Ferry' },
        is_transfer: true,
        transfer: { distance_km: null, duration_minutes: 150, transport_type: 'other' },
      }),
    ])
    expect(w.get('[data-testid="day-transfer-chip"]').text()).toBe('2 h 30 min')
    expect(w.get('[data-testid="day-activity-detail"]').text()).toContain('Ferry')
  })

  it('Cómo llegar solo donde hay directions_url, en pestaña nueva y de 44 px', () => {
    const w = mountTimeline()
    const links = w.findAll('[data-testid="day-directions"]')
    expect(links).toHaveLength(2)
    expect(links[0].attributes('href')).toContain('/maps/dir/?api=1')
    expect(links[0].attributes('target')).toBe('_blank')
    expect(links[0].attributes('rel')).toBe('noopener noreferrer')
    expect(links[0].classes()).toContain('min-h-[44px]')
    const rows = w.findAll('[data-testid="day-activity"]')
    expect(rows[1].find('[data-testid="day-directions"]').exists()).toBe(false)
  })

  it('distancia al hotel, horas del offset y +1 si acaba al día siguiente', () => {
    const w = mountTimeline([
      dayActivity({
        start_local: '2026-12-04T23:30:00+01:00',
        end_local: '2026-12-05T01:00:00+01:00',
        hotel_distance: { distance_km: null, duration_minutes: 15, hotel_name: '' },
      }),
    ])
    const time = w.get('[data-testid="day-activity-time"]')
    expect(time.text()).toContain('23:30')
    expect(time.text()).toContain('01:00')
    expect(time.classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))
    expect(w.get('[data-testid="day-activity-offset"]').text()).toBe('+1')
    expect(w.get('[data-testid="day-hotel-distance"]').text()).toBe('A 15 min del hotel')
  })

  it('cancelada y retrasada con StatusBadge, sin opacity', () => {
    const w = mountTimeline([
      dayActivity({ uuid: 'x1', status: 'cancelled' }),
      dayActivity({ uuid: 'x2', status: 'delayed' }),
      dayActivity({ uuid: 'x3' }),
    ])
    const badges = w.findAll('[data-testid="day-activity-status"]')
    expect(badges.map((b) => b.text())).toEqual(['Cancelada', 'Retrasada'])
    expect(w.html()).not.toMatch(/opacity-/)
  })
})
