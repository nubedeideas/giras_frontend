import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import DaySheetCancelled from './DaySheetCancelled.vue'

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

function mountCancelled(date?: string) {
  return mount(DaySheetCancelled, {
    props: {
      items: [
        { activity_uuid: 'a', title: 'Entrevista', before_time: '12:30', before_date: '2026-12-19' },
        { activity_uuid: 'b', title: 'Concierto', before_time: '15:00', before_date: '2026-12-18' },
        { activity_uuid: 'c', title: 'Prueba', before_time: '17:00' },
        { activity_uuid: 'd', title: 'Comida', before_time: null, before_date: null },
      ],
      zone: 'Europe/Madrid',
      date,
    },
    global: { plugins: [i18n] },
  })
}

function times(w: ReturnType<typeof mountCancelled>): string[] {
  return w.findAll('[data-testid="day-cancelled-item"]').map((li) => {
    const time = li.find('[data-testid="day-cancelled-time"]')
    return time.exists() ? time.text() : ''
  })
}

describe('DaySheetCancelled', () => {
  it('la hora de otro día lleva el día corto; la del mismo día o sin fecha, solo la hora', () => {
    const w = mountCancelled('2026-12-19')
    expect(times(w)).toEqual(['12:30H', 'vie 18/12 15:00H', '17:00H', ''])
    const time = w.get('[data-testid="day-cancelled-time"]')
    expect(time.classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))
  })

  it('sin la fecha del Day Sheet, solo la hora', () => {
    expect(times(mountCancelled())).toEqual(['12:30H', '15:00H', '17:00H', ''])
  })

  it('en inglés, el día en su formato', () => {
    i18n.global.locale.value = 'en'
    expect(times(mountCancelled('2026-12-19'))[1]).toBe('Fri 12/18 15:00H')
  })
})
