import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useToursStore } from '@/stores/tours'
import { useAuthStore, type AuthUser } from '@/stores/auth'
import type { Tour } from '@/types'
import StaffTourBanner from './StaffTourBanner.vue'

function tour(uuid: string, id: number, extra: Partial<Tour> = {}): Tour {
  return {
    id,
    uuid,
    name: `Gira ${uuid}`,
    artist_name: 'Artista',
    start_date: '2026-12-01',
    end_date: '2026-12-31',
    status: 'active',
    currency: 'EUR',
    color: '#a8d800',
    owner_email: 'cliente@x.es',
    timezone: 'Europe/Madrid',
    enable_notifications: true,
    notifications_paused_at: null,
    ...extra,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  useAuthStore().user = { email: 'staff@giras.pro', is_staff: true } as AuthUser
  i18n.global.locale.value = 'es'
})

describe('StaffTourBanner (F5-f)', () => {
  it('aparece con la gira de soporte activa y desaparece al cambiar a una propia', async () => {
    const store = useToursStore()
    store.tours = [tour('OWN', 1), tour('X', 2, { viaStaff: true, owner_name: 'Ana López' })]
    store.setActiveTour(2)
    const w = mount(StaffTourBanner, { global: { plugins: [i18n] } })
    const banner = w.get('[data-test="staff-tour-banner"]')
    expect(banner.text()).toBe(
      'Estás viendo la gira de Ana López como soporte. Lo que cambies afecta a su gira.'
    )
    expect(banner.classes()).toContain('bg-pending-bg')
    expect(banner.classes()).toContain('text-pending-fg')

    store.setActiveTour(1)
    await w.vm.$nextTick()
    expect(w.find('[data-test="staff-tour-banner"]').exists()).toBe(false)
  })

  it('sin nombre usa el email del owner; cerrar quita la gira y el aviso', async () => {
    const store = useToursStore()
    store.tours = [tour('X', 2, { viaStaff: true })]
    store.setActiveTour(2)
    const w = mount(StaffTourBanner, { global: { plugins: [i18n] } })
    expect(w.text()).toContain('la gira de cliente@x.es como soporte')
    await w.get('[data-test="staff-tour-banner-close"]').trigger('click')
    expect(store.tours).toHaveLength(0)
    expect(store.activeTour).toBeNull()
    expect(w.find('[data-test="staff-tour-banner"]').exists()).toBe(false)
  })

  it('no aparece con una gira propia ni sin gira', () => {
    const store = useToursStore()
    store.tours = [tour('OWN', 1)]
    const w = mount(StaffTourBanner, { global: { plugins: [i18n] } })
    expect(w.find('[data-test="staff-tour-banner"]').exists()).toBe(false)
    store.setActiveTour(1)
    expect(w.find('[data-test="staff-tour-banner"]').exists()).toBe(false)
  })

  it('no aparece si el usuario no es staff aunque la gira activa venga marcada', () => {
    useAuthStore().user = { email: 'otra@giras.pro', is_staff: false } as AuthUser
    const store = useToursStore()
    store.tours = [tour('X', 2, { viaStaff: true })]
    store.setActiveTour(2)
    const w = mount(StaffTourBanner, { global: { plugins: [i18n] } })
    expect(w.find('[data-test="staff-tour-banner"]').exists()).toBe(false)
  })
})
