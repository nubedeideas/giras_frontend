import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { useToursStore } from '@/stores/tours'
import { useAuthStore, type AuthUser } from '@/stores/auth'
import type { Tour } from '@/types'
import AdminOpenInAppButton from './AdminOpenInAppButton.vue'

const push = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

const OWN: Tour = {
  id: 1,
  uuid: 'OWN',
  name: 'Mi gira',
  artist_name: 'Yo',
  start_date: '2026-12-01',
  end_date: '2026-12-31',
  status: 'active',
  currency: 'EUR',
  color: '#a8d800',
  owner_email: 'staff@giras.pro',
  timezone: 'Europe/Madrid',
  enable_notifications: true,
  notifications_paused_at: null,
}

function detail(uuid: string) {
  return {
    uuid,
    name: 'Gira del cliente',
    artist_name: 'Cliente',
    start_date: '2026-12-01',
    end_date: '2026-12-31',
    status: 'active',
    owner_email: 'cliente@x.es',
    current_user_is_admin: true,
    settings: {},
    owner: {
      uuid: 'U9',
      email: 'cliente@x.es',
      first_name: 'Ana',
      last_name: 'López',
      full_name: 'Ana López',
      avatar: null,
    },
  }
}

function stubFetch(res: () => Response) {
  const fn = vi.fn<typeof fetch>(async () => res())
  vi.stubGlobal('fetch', fn)
  return fn
}

function mountBtn(uuid = 'X') {
  return mount(AdminOpenInAppButton, { props: { uuid }, global: { plugins: [i18n] } })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  useAuthStore().user = { email: 'staff@giras.pro', is_staff: true } as AuthUser
  useToursStore().tours = [{ ...OWN }]
  useToursStore().setActiveTour(1)
  push.mockReset()
})

afterEach(() => vi.unstubAllGlobals())

describe('AdminOpenInAppButton (F5-f)', () => {
  it('abre la gira como soporte y lleva a /home', async () => {
    const fn = stubFetch(() => jsonResponse(detail('X')))
    const w = mountBtn()
    const btn = w.get('[data-testid="admin-tour-open-in-app"]')
    expect(btn.text()).toBe('Abrir en la app')
    await btn.trigger('click')
    await flushPromises()
    expect(String(fn.mock.calls[0][0])).toMatch(/\/tours\/X\/$/)
    const store = useToursStore()
    expect(store.activeTour?.uuid).toBe('X')
    expect(store.activeTour?.viaStaff).toBe(true)
    expect(push).toHaveBeenCalledWith('/home')
    expect(w.find('[data-testid="admin-tour-open-in-app-error"]').exists()).toBe(false)
  })

  it('con 404: aviso i18n, sin navegar y sin cambiar la gira activa', async () => {
    stubFetch(() => jsonResponse({ detail: 'No encontrado.' }, 404))
    const w = mountBtn()
    await w.get('[data-testid="admin-tour-open-in-app"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="admin-tour-open-in-app-error"]').text()).toBe(
      'Esa gira ya no existe o se ha eliminado.'
    )
    expect(push).not.toHaveBeenCalled()
    expect(useToursStore().activeTour?.uuid).toBe('OWN')
    expect(useToursStore().tours).toHaveLength(1)
  })

  it('con 403: aviso propio, nunca el texto crudo del backend', async () => {
    stubFetch(() =>
      jsonResponse({ detail: 'You do not have permission to perform this action.' }, 403)
    )
    const w = mountBtn()
    await w.get('[data-testid="admin-tour-open-in-app"]').trigger('click')
    await flushPromises()
    const err = w.get('[data-testid="admin-tour-open-in-app-error"]').text()
    expect(err).toBe('No tienes acceso a esa gira desde la app.')
    expect(useToursStore().activeTour?.uuid).toBe('OWN')
  })
})
