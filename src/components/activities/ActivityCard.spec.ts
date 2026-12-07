import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import type { ActivityListItem } from '@/composables/useActivities'
import ActivityCard from './ActivityCard.vue'

function item(over: Partial<ActivityListItem> = {}): ActivityListItem {
  return {
    uuid: 'A1',
    title: 'Traslado',
    scheduled_at: '2026-12-10T09:00:00Z',
    end_at: null,
    timezone: 'Europe/Madrid',
    local_start_time: null,
    status: 'scheduled',
    priority: 'normal',
    all_day: false,
    location_name: '',
    destination_name: '',
    activity_type_name: 'Traslado',
    activity_type_code: 'transport',
    activity_type_icon: '',
    activity_type_color: '#000',
    activity_type_has_destination: true,
    category: 'logistics',
    ...over,
  }
}

function subtitle(a: ActivityListItem): string {
  const w = mount(ActivityCard, {
    props: { activity: a, selected: false },
    global: { plugins: [i18n] },
  })
  return w.get('[data-test="activity-card-subtitle"]').text().replace(/\s+/g, ' ')
}

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('ActivityCard › ruta (spec 2026-12-07 R)', () => {
  it('solo origen → «Desde X»', () => {
    expect(subtitle(item({ location_name: 'Hotel Arts' }))).toBe('Traslado · Desde Hotel Arts')
  })

  it('solo destino → «Hasta Y», nunca «→ Y»', () => {
    const text = subtitle(item({ destination_name: 'Palau' }))
    expect(text).toBe('Traslado · Hasta Palau')
    expect(text).not.toContain('→')
  })

  it('los dos extremos → «A → B»', () => {
    expect(subtitle(item({ location_name: 'Hotel', destination_name: 'Palau' }))).toBe(
      'Traslado · Hotel → Palau'
    )
  })

  it('tipo sin destino → solo el lugar; sin lugar, sin separador', () => {
    const show = item({
      activity_type_name: 'Concierto',
      activity_type_code: 'show',
      activity_type_has_destination: false,
      location_name: 'WiZink',
    })
    expect(subtitle(show)).toBe('Concierto · WiZink')
    expect(subtitle({ ...show, location_name: '' })).toBe('Concierto')
  })

  it('sin flag del backend (versión anterior) lo deduce del destino', () => {
    const legacy = item({ destination_name: 'Palau' })
    delete legacy.activity_type_has_destination
    expect(subtitle(legacy)).toBe('Traslado · Hasta Palau')
  })

  it('en inglés «From X» / «To Y»', () => {
    i18n.global.locale.value = 'en'
    expect(subtitle(item({ location_name: 'Hotel' }))).toBe('Traslado · From Hotel')
    expect(subtitle(item({ destination_name: 'Arena' }))).toBe('Traslado · To Arena')
  })
})
