import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import DaySheetBottomBar from './DaySheetBottomBar.vue'

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

function mountBar(active: 'horario' | 'contactos' = 'horario') {
  return mount(DaySheetBottomBar, { props: { active }, global: { plugins: [i18n] } })
}

describe('DaySheetBottomBar', () => {
  it('pinta Horario y Contactos con objetivos de 44 px o más', () => {
    const w = mountBar()
    const schedule = w.get('[data-testid="day-nav-horario"]')
    const contacts = w.get('[data-testid="day-nav-contactos"]')
    expect(schedule.text()).toBe('Horario')
    expect(contacts.text()).toBe('Contactos')
    expect(schedule.classes()).toContain('min-h-[52px]')
    expect(w.get('nav').classes()).toEqual(
      expect.arrayContaining(['fixed', 'bottom-0', 'inset-x-0', 'pb-[env(safe-area-inset-bottom)]'])
    )
  })

  it('emite go con la sección', async () => {
    const w = mountBar()
    await w.get('[data-testid="day-nav-contactos"]').trigger('click')
    expect(w.emitted('go')).toEqual([['contactos']])
  })

  it('la pestaña activa lleva sus clases y la otra las suyas (ramas condicionales)', async () => {
    const w = mountBar('contactos')
    const active = w.get('[data-testid="day-nav-contactos"]')
    const idle = w.get('[data-testid="day-nav-horario"]')
    expect(active.classes()).toEqual(
      expect.arrayContaining(['text-ink', 'font-semibold', 'border-olive'])
    )
    expect(active.classes()).not.toContain('text-ink-2')
    expect(active.attributes('aria-current')).toBe('true')
    expect(idle.classes()).toEqual(expect.arrayContaining(['text-ink-2', 'border-transparent']))
    expect(idle.classes()).not.toContain('text-ink')
    expect(idle.classes()).not.toContain('border-olive')
    expect(idle.attributes('aria-current')).toBeUndefined()
  })
})
