import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { DateTime } from 'luxon'
import i18n from '@/i18n'
import MonthPicker from './MonthPicker.vue'

function mountPicker(modelValue: string, max?: string) {
  const w = mount(MonthPicker, {
    props: {
      modelValue,
      max,
      'onUpdate:modelValue': (v: string) => w.setProps({ modelValue: v }),
    },
    global: { plugins: [i18n] },
  })
  return w
}

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.useRealTimers()
})

describe('MonthPicker', () => {
  it('pinta el mes en el idioma activo con font-time tnum', () => {
    const w = mountPicker('2026-11', '2026-12')
    const label = w.get('[data-testid="month-label"]')
    expect(label.text()).toBe('noviembre 2026')
    expect(label.classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))
    expect(w.get('[data-testid="month-picker"]').attributes('aria-label')).toBe('Mes')
    expect(w.get('[data-testid="month-prev"]').attributes('aria-label')).toBe('Mes anterior')
  })

  it('‹ y › emiten AAAA-MM, también al cruzar de año', async () => {
    const w = mountPicker('2026-01', '2026-12')
    await w.get('[data-testid="month-prev"]').trigger('click')
    expect(w.emitted('update:modelValue')?.[0]).toEqual(['2025-12'])
    await w.get('[data-testid="month-next"]').trigger('click')
    expect(w.emitted('update:modelValue')?.[1]).toEqual(['2026-01'])
  })

  it('no deja pasar de max', async () => {
    const w = mountPicker('2026-12', '2026-12')
    const next = w.get('[data-testid="month-next"]')
    expect(next.attributes('disabled')).toBeDefined()
    await next.trigger('click')
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('sin max, el límite es el mes UTC en curso', () => {
    const now = DateTime.utc().toFormat('yyyy-MM')
    const w = mountPicker(now)
    expect(w.get('[data-testid="month-next"]').attributes('disabled')).toBeDefined()
    const prev = DateTime.utc().minus({ months: 1 }).toFormat('yyyy-MM')
    expect(mountPicker(prev).get('[data-testid="month-next"]').attributes('disabled')).toBeUndefined()
  })

  it('en inglés usa el nombre del mes en inglés', () => {
    i18n.global.locale.value = 'en'
    const w = mountPicker('2026-03', '2026-12')
    expect(w.get('[data-testid="month-label"]').text()).toBe('March 2026')
    expect(w.get('[data-testid="month-next"]').attributes('aria-label')).toBe('Next month')
  })

  it('sin max, el mes en curso no se congela: al cambiar de mes «›» se habilita', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-30T23:59:30Z'))
    const w = mountPicker('2026-11')
    expect(w.get('[data-testid="month-next"]').attributes('disabled')).toBeDefined()

    vi.setSystemTime(new Date('2026-12-01T00:00:30Z'))
    vi.advanceTimersByTime(60_000)
    await w.vm.$nextTick()
    expect(w.get('[data-testid="month-next"]').attributes('disabled')).toBeUndefined()
    await w.get('[data-testid="month-next"]').trigger('click')
    expect(w.emitted('update:modelValue')?.[0]).toEqual(['2026-12'])
  })

  it('el foco en el selector refresca el mes en curso sin esperar', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-30T23:59:59Z'))
    const w = mountPicker('2026-11')
    vi.setSystemTime(new Date('2026-12-01T00:00:01Z'))
    await w.get('[data-testid="month-picker"]').trigger('focusin')
    expect(w.get('[data-testid="month-next"]').attributes('disabled')).toBeUndefined()
  })
})
