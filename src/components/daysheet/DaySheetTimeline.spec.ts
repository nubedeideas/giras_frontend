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

  it('distancia al hotel, horas del offset con H y fin en la misma línea', () => {
    const w = mountTimeline([
      dayActivity({
        start_local: '2026-12-04T21:30:00+01:00',
        end_local: '2026-12-04T23:30:00+01:00',
        hotel_distance: { distance_km: null, duration_minutes: 15, hotel_name: '' },
      }),
    ])
    const time = w.get('[data-testid="day-activity-time"]')
    expect(time.text()).toBe('21:30H – 23:30H')
    expect(time.classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))
    expect(w.find('[data-testid="day-activity-arrives"]').exists()).toBe(false)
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

  it('hora anterior: con el día corto solo si era de otro día que el del Day Sheet', () => {
    const change = (before_date: string | null) => ({
      kind: 'changed',
      before_time: '15:00',
      before_date,
      fields: ['scheduled_at'],
    })
    const w = mount(DaySheetTimeline, {
      props: {
        activities: [
          dayActivity({ uuid: 'same', change: change('2026-12-19') }),
          dayActivity({ uuid: 'other', change: change('2026-12-18') }),
          dayActivity({ uuid: 'legacy', change: change(null) }),
        ],
        zone: 'Europe/Madrid',
        date: '2026-12-19',
      },
      global: { plugins: [i18n] },
    })
    const before = (uuid: string) =>
      w.get(`[data-activity-uuid="${uuid}"] [data-testid="day-activity-before"]`).text()
    expect(before('same')).toBe('antes 15:00H')
    expect(before('other')).toBe('antes vie 18/12 15:00H')
    expect(before('legacy')).toBe('antes 15:00H')
  })
})
