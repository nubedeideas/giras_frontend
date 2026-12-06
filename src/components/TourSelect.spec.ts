import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useToursStore } from '@/stores/tours'
import { useAuthStore, type AuthUser } from '@/stores/auth'
import type { Tour } from '@/types'
import TourSelect from './TourSelect.vue'

const TOUR: Tour = {
  id: 1,
  uuid: 'T1',
  name: 'Gira de invierno',
  artist_name: 'Rosalía',
  start_date: '2026-12-01',
  end_date: '2026-12-31',
  status: 'active',
  currency: 'EUR',
  color: 'rgb(255, 0, 0)',
  owner_email: 'a@b.es',
  timezone: 'Europe/Madrid',
  enable_notifications: true,
  notifications_paused_at: null,
}

function mountSelect(open = false) {
  return mount(TourSelect, { props: { open }, global: { plugins: [i18n] } })
}

beforeEach(() => {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

describe('TourSelect', () => {
  it('con gira: punto de color, nombre móvil y escritorio, estado solo en sm+', () => {
    const tours = useToursStore()
    tours.tours = [TOUR]
    tours.setActiveTour(1)
    const w = mountSelect()

    const dot = w.find('[data-test="tour-select-dot"]')
    expect((dot.element as HTMLElement).style.background).toBe('rgb(255, 0, 0)')

    const mobile = w.find('[data-test="tour-select-mobile"]')
    expect(mobile.text()).toBe('Rosalía')
    expect(mobile.classes()).toEqual(expect.arrayContaining(['sm:hidden', 'max-w-[120px]', 'truncate']))

    const desktop = w.find('[data-test="tour-select-desktop"]')
    expect(desktop.text()).toBe('Rosalía · Gira de invierno')
    expect(desktop.classes()).toEqual(expect.arrayContaining(['hidden', 'sm:inline']))

    const badge = w.find('[data-status]')
    expect(badge.attributes('data-status')).toBe('sent')
    expect(badge.text()).toBe('Activa')
    expect(badge.classes()).toEqual(expect.arrayContaining(['hidden', 'sm:inline-flex']))

    const btn = w.find('[data-test="tour-select"]')
    expect(btn.attributes('aria-label')).toBe(
      'Gira: Rosalía · Gira de invierno, Activa. Cambiar gira'
    )
    expect(btn.attributes('title')).toContain('2026')
  })

  it('aria-expanded refleja open', () => {
    expect(mountSelect(false).find('button').attributes('aria-expanded')).toBe('false')
    expect(mountSelect(true).find('button').attributes('aria-expanded')).toBe('true')
  })

  it('sin gira: "Todas las Giras" sin punto ni estado', () => {
    useToursStore().tours = [TOUR]
    const w = mountSelect()
    expect(w.text()).toContain('Todas las Giras')
    expect(w.find('[data-test="tour-select-dot"]').exists()).toBe(false)
    expect(w.find('[data-status]').exists()).toBe(false)
  })

  it('clic emite toggle con el rect del botón', async () => {
    const w = mountSelect()
    await w.find('button').trigger('click')
    const ev = w.emitted('toggle')
    expect(ev).toHaveLength(1)
    expect(ev![0][0]).toHaveProperty('width')
  })
})

describe('TourSelect: gira de soporte (F5-f)', () => {
  it('marca «Soporte» en sm+ solo si la gira activa es de soporte', async () => {
    useAuthStore().user = { email: 'staff@giras.pro', is_staff: true } as AuthUser
    const tours = useToursStore()
    tours.tours = [TOUR, { ...TOUR, id: 2, uuid: 'T2', viaStaff: true }]
    tours.setActiveTour(2)
    const w = mountSelect()
    const badge = w.get('[data-test="tour-select-support"]')
    expect(badge.text()).toBe('Soporte')
    expect(badge.classes()).toContain('hidden')
    expect(badge.classes()).toContain('sm:inline-flex')
    expect(w.get('[data-test="tour-select"]').attributes('aria-label')).toContain('(Soporte)')

    tours.setActiveTour(1)
    await w.vm.$nextTick()
    expect(w.find('[data-test="tour-select-support"]').exists()).toBe(false)
  })

  it('sin ser staff no marca «Soporte» aunque la gira venga marcada', () => {
    useAuthStore().user = { email: 'otra@giras.pro', is_staff: false } as AuthUser
    const tours = useToursStore()
    tours.tours = [{ ...TOUR, viaStaff: true }]
    tours.setActiveTour(1)
    const w = mountSelect()
    expect(w.find('[data-test="tour-select-support"]').exists()).toBe(false)
    expect(w.get('[data-test="tour-select"]').attributes('aria-label')).not.toContain('Soporte')
  })
})
