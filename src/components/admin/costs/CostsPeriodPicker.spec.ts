import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import type { CostsPeriod } from '@/utils/adminPeriod'
import CostsPeriodPicker from './CostsPeriodPicker.vue'

const TODAY = '2026-12-15'

function mountPicker(props: { modelValue: CostsPeriod; today: string | null }) {
  return mount(CostsPeriodPicker, {
    props: {
      ...props,
      maxMonth: props.today ? props.today.slice(0, 7) : null,
      'onUpdate:modelValue': () => {},
    },
    global: { plugins: [i18n] },
  })
}

function enabledOptions(w: ReturnType<typeof mountPicker>): string[] {
  return w
    .findAll('[data-testid="period-preset"] option')
    .filter((o) => !(o.element as HTMLOptionElement).disabled)
    .map((o) => (o.element as HTMLOptionElement).value)
}

/** Último elemento (sin `Array.prototype.at`: el `lib` de TS es anterior a ES2022). */
const last = <T>(xs: T[] | undefined): T | undefined => xs?.[xs.length - 1]

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('CostsPeriodPicker', () => {
  it('sin today del servidor solo está activo «Mes»', () => {
    const w = mountPicker({ modelValue: { kind: 'month', month: '2026-12' }, today: null })
    expect(enabledOptions(w)).toEqual(['month'])
    expect(w.findAll('[data-testid="period-preset"] option').map((o) => o.text())).toEqual([
      'Mes',
      'Últimos 30 días',
      'Últimos 90 días',
      'Este año',
      'Personalizado',
    ])
    expect(w.find('[data-testid="month-picker"]').exists()).toBe(true)
  })

  it('el MonthPicker está deshabilitado hasta tener el día del servidor', async () => {
    const w = mountPicker({ modelValue: { kind: 'month', month: '2026-12' }, today: null })
    const prev = w.get('[data-testid="month-prev"]')
    const next = w.get('[data-testid="month-next"]')
    expect(prev.attributes('disabled')).toBeDefined()
    expect(next.attributes('disabled')).toBeDefined()
    await prev.trigger('click')
    expect(w.emitted('update:modelValue')).toBeUndefined()

    await w.setProps({ today: TODAY, maxMonth: '2026-12' })
    expect(w.get('[data-testid="month-prev"]').attributes('disabled')).toBeUndefined()
    await w.get('[data-testid="month-prev"]').trigger('click')
    expect(last(w.emitted('update:modelValue'))).toEqual([{ kind: 'month', month: '2026-11' }])
  })

  it('al elegir un atajo emite el rango calculado con el día del servidor', async () => {
    const w = mountPicker({ modelValue: { kind: 'month', month: '2026-12' }, today: TODAY })
    expect(enabledOptions(w)).toEqual(['month', 'last30', 'last90', 'ytd', 'custom'])
    await w.get('[data-testid="period-preset"]').setValue('last30')
    expect(last(w.emitted('update:modelValue'))).toEqual([
      { kind: 'range', from: '2026-11-16', to: TODAY },
    ])
    await w.get('[data-testid="period-preset"]').setValue('ytd')
    expect(last(w.emitted('update:modelValue'))).toEqual([
      { kind: 'range', from: '2026-01-01', to: TODAY },
    ])
  })

  it('un rango que coincide con un atajo se muestra como tal', () => {
    const w = mountPicker({
      modelValue: { kind: 'range', from: '2026-09-17', to: TODAY },
      today: TODAY,
    })
    expect((w.get('[data-testid="period-preset"]').element as HTMLSelectElement).value).toBe(
      'last90'
    )
    expect(w.find('[data-testid="month-picker"]').exists()).toBe(false)
  })

  it('«Personalizado»: from > to muestra el error y no emite; más de un año, tampoco', async () => {
    const w = mountPicker({ modelValue: { kind: 'month', month: '2026-12' }, today: TODAY })
    await w.get('[data-testid="period-preset"]').setValue('custom')
    expect(w.emitted('update:modelValue')).toBeUndefined()

    const from = w.get('[data-testid="period-from"]')
    const to = w.get('[data-testid="period-to"]')
    expect(from.attributes('aria-label')).toBe('Desde')
    expect(to.attributes('aria-label')).toBe('Hasta')
    expect(from.classes()).toContain('font-time')

    await from.setValue('2026-12-14')
    // 14..15 dic es válido: emite.
    expect(w.emitted('update:modelValue')).toHaveLength(1)
    await to.setValue('2026-12-10')
    expect(w.get('[data-testid="period-error"]').text()).toBe(
      'La fecha de inicio es posterior a la de fin'
    )
    expect(w.emitted('update:modelValue')).toHaveLength(1)

    await from.setValue('2025-12-01')
    expect(w.get('[data-testid="period-error"]').text()).toBe('El periodo máximo es de un año')
    expect(w.emitted('update:modelValue')).toHaveLength(1)

    await from.setValue('2026-12-01')
    expect(w.find('[data-testid="period-error"]').exists()).toBe(false)
    expect(last(w.emitted('update:modelValue'))).toEqual([
      { kind: 'range', from: '2026-12-01', to: '2026-12-10' },
    ])
  })

  it('volver a «Mes» desde un rango emite el mes del final del rango', async () => {
    const w = mountPicker({
      modelValue: { kind: 'range', from: '2026-10-01', to: '2026-11-20' },
      today: TODAY,
    })
    await w.get('[data-testid="period-preset"]').setValue('month')
    expect(last(w.emitted('update:modelValue'))).toEqual([{ kind: 'month', month: '2026-11' }])
  })
})
