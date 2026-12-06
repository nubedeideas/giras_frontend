import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { adminTourDetail } from '@/test/adminTours'
import type { AdminTourDetail as Detail } from '@/composables/useAdminTours'
import { useAuthStore, type AuthUser } from '@/stores/auth'
import AdminTourDetail from './AdminTourDetail.vue'

type Handler = (url: string, method: string, body: unknown) => Response | Promise<Response>

function stub(routes: Record<string, Handler>) {
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(init.body as string) : undefined
    const key = Object.keys(routes).find((k) => url.endsWith(k))
    if (!key) throw new Error(`fetch no mockeado: ${method} ${url}`)
    return routes[key](url, method, body)
  })
  vi.stubGlobal('fetch', fn)
  const calls = (suffix: string, method = 'GET') =>
    fn.mock.calls.filter(([u, i]) => String(u).endsWith(suffix) && (i?.method ?? 'GET') === method)
  return { fn, calls }
}

function mountDetail(uuid = 'T1') {
  return mount(AdminTourDetail, {
    props: { uuid },
    global: { plugins: [i18n], stubs: { ChangeSubscriptionPlanModal: true } },
  })
}

const paused = (over: Partial<Detail['notifications']> = {}): Partial<Detail> => ({
  admin_state: 'paused',
  notifications: {
    enabled: false,
    paused_at: '2026-12-04T10:00:00Z',
    paused_by_admin: true,
    pause_reason: 'Impago',
    ...over,
  },
})

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => vi.unstubAllGlobals())

describe('AdminTourDetail', () => {
  it('pinta datos, estimación e importes con su moneda; IA sin registro', async () => {
    stub({ '/admin/tours/T1/': () => jsonResponse(adminTourDetail()) })
    const w = mountDetail()
    await flushPromises()
    expect(w.get('[data-testid="admin-tour-owner"]').text()).toBe('Ana López · ana@x.es')
    expect(w.get('[data-testid="admin-tour-estimate-total"]').text()).toBe('152')
    expect(w.get('[data-testid="admin-tour-estimate-cost"]').text()).toMatch(/^3,80\sUS\$$/)
    // «Total pagado» sale del bloque Plan: la cifra está en la card de la cabecera.
    expect(w.find('[data-testid="admin-tour-total-paid"]').exists()).toBe(false)
    expect(w.get('[data-testid="admin-tour-plan-block"]').text()).not.toContain('Total pagado')
    expect(w.get('[data-testid="admin-tour-cost-twilio"]').text()).toMatch(
      /^340 mensajes · 8,50\sUS\$$/
    )
    expect(w.get('[data-testid="admin-tour-cost-ai"]').text()).toBe('Sin registro todavía')
    expect(w.get('[data-testid="admin-tour-notif-state"]').text()).toBe('Avisos activos')
    expect(w.find('[data-testid="admin-tour-resume"]').exists()).toBe(false)
  })

  it('pinta las cards de dinero en la cabecera', async () => {
    stub({ '/admin/tours/T1/': () => jsonResponse(adminTourDetail()) })
    const w = mountDetail()
    await flushPromises()
    const cards = w.get('[data-testid="admin-tour-money-cards"]')
    expect(cards.element.parentElement?.className).toContain('flex-wrap')
    expect(cards.get('[data-testid="admin-tour-money-paid"]').text()).toContain('Plan pagado')
    expect(cards.get('[data-testid="admin-tour-money-costs"]').text()).toContain('Costes')
  })

  it('backend sin billing ni costs: sin cards y sin errores', async () => {
    stub({
      '/admin/tours/T1/': () => {
        const old = adminTourDetail()
        delete old.billing
        delete old.costs
        return jsonResponse(old)
      },
    })
    const w = mountDetail()
    await flushPromises()
    expect(w.find('[data-testid="admin-tour-money-cards"]').exists()).toBe(false)
    expect(w.get('[data-testid="admin-tour-owner"]').text()).toBe('Ana López · ana@x.es')
  })

  it('IA con registro: llamadas e importe en USD', async () => {
    stub({
      '/admin/tours/T1/': () =>
        jsonResponse(adminTourDetail({ ai: { calls_total: 3, cost_usd: '0.004100' } })),
    })
    const w = mountDetail()
    await flushPromises()
    expect(w.get('[data-testid="admin-tour-cost-ai"]').text()).toMatch(
      /^3 llamadas · 0,0041\sUS\$$/
    )
  })

  it('pausar con motivo: POST, recarga el detalle, avisa a la pestaña y dice cuántos quedan retenidos', async () => {
    let state: Partial<Detail> = {}
    const { calls } = stub({
      '/admin/tours/T1/pause/': () => {
        state = paused()
        return jsonResponse({
          enable_notifications: false,
          notifications_paused_at: '2026-12-04T10:00:00Z',
          paused_by_admin: true,
          pause_reason: 'Impago',
          changed: true,
          held: 7,
        })
      },
      '/admin/tours/T1/': () => jsonResponse(adminTourDetail(state)),
    })
    const w = mountDetail()
    await flushPromises()

    await w.get('[data-testid="admin-tour-pause"]').trigger('click')
    const modal = w.get('[data-testid="pause-tour-modal"]')
    expect(modal.text()).toContain('El TM no podrá reanudarla.')
    await w.get('[data-testid="pause-tour-reason"]').setValue('Impago')
    await w.get('[data-testid="pause-tour-confirm"]').trigger('click')
    await flushPromises()

    const post = calls('/admin/tours/T1/pause/', 'POST')
    expect(post).toHaveLength(1)
    expect(JSON.parse(post[0][1]!.body as string)).toEqual({ reason: 'Impago' })
    expect(calls('/admin/tours/T1/')).toHaveLength(2)
    // La recarga de lista y cifras la hace la pestaña con la promesa de `actionStarted`.
    const started = w.emitted('actionStarted')!
    expect(started).toHaveLength(1)
    await expect(started[0][0]).resolves.toMatchObject({ changed: true, held: 7 })
    expect(w.emitted('changed')).toBeUndefined()
    expect(w.find('[data-testid="pause-tour-modal"]').exists()).toBe(false)
    expect(w.findAll('[data-testid="admin-tour-action-info"]').map((p) => p.text())).toEqual([
      'Gira en pausa',
      '7 avisos programados quedan retenidos',
    ])
    // Ya pausada por admin: solo «Reanudar», con el motivo.
    expect(w.find('[data-testid="admin-tour-pause"]').exists()).toBe(false)
    expect(w.find('[data-testid="admin-tour-resume"]').exists()).toBe(true)
    expect(w.get('[data-testid="admin-tour-pause-reason"]').text()).toBe('Motivo: Impago')
    expect(w.get('[data-testid="admin-tour-pause-text"]').text()).toContain(
      'La pausaste desde el panel el'
    )
  })

  it('reanudar pide confirmación con el aviso de los 15 minutos y pinta el resultado', async () => {
    let state: Partial<Detail> = paused()
    const { calls } = stub({
      '/admin/tours/T1/resume/': () => {
        state = {}
        return jsonResponse({
          enable_notifications: true,
          notifications_paused_at: null,
          paused_by_admin: false,
          changed: true,
          cancelled: 2,
          released: 5,
        })
      },
      '/admin/tours/T1/': () => jsonResponse(adminTourDetail(state)),
    })
    const w = mountDetail()
    await flushPromises()
    await w.get('[data-testid="admin-tour-resume"]').trigger('click')
    expect(calls('/admin/tours/T1/resume/', 'POST')).toHaveLength(0)
    expect(w.get('[data-testid="resume-tour-modal"]').text()).toContain(
      'Lo que debía salir hace más de 15 minutos se cancela.'
    )
    await w.get('[data-testid="pause-tour-confirm"]').trigger('click')
    await flushPromises()
    expect(calls('/admin/tours/T1/resume/', 'POST')).toHaveLength(1)
    expect(w.get('[data-testid="admin-tour-action-info"]').text()).toBe(
      'Gira reanudada. Canceladas: 2 · Pendientes: 5'
    )
    expect(w.get('[data-testid="admin-tour-notif-state"]').text()).toBe('Avisos activos')
    expect(w.emitted('actionStarted')).toHaveLength(1)
  })

  it('error de la acción: se queda el modal con ApiError.message y el botón vuelve a estar activo', async () => {
    stub({
      '/admin/tours/T1/pause/': () =>
        jsonResponse(
          {
            success: false,
            error: {
              message: 'Error de validación',
              status_code: 400,
              details: { reason: ['Asegúrate de que no tiene más de 255 caracteres.'] },
            },
          },
          400
        ),
      '/admin/tours/T1/': () => jsonResponse(adminTourDetail()),
    })
    const w = mountDetail()
    await flushPromises()
    await w.get('[data-testid="admin-tour-pause"]').trigger('click')
    await w.get('[data-testid="pause-tour-confirm"]').trigger('click')
    await flushPromises()
    const error = w.get('[data-testid="pause-tour-error"]').text()
    expect(error).toBeTruthy()
    expect(error).not.toContain('paused_by_admin')
    expect(w.get('[data-testid="pause-tour-confirm"]').attributes('disabled')).toBeUndefined()
    expect(w.emitted('changed')).toBeUndefined()
  })

  it('reanudar con changed=false: cierra, recarga y avisa de que ya estaba activa', async () => {
    const { calls } = stub({
      '/admin/tours/T1/resume/': () =>
        jsonResponse({
          enable_notifications: true,
          notifications_paused_at: null,
          paused_by_admin: false,
          changed: false,
          cancelled: 0,
          released: 0,
        }),
      '/admin/tours/T1/': () => jsonResponse(adminTourDetail(paused())),
    })
    const w = mountDetail()
    await flushPromises()
    await w.get('[data-testid="admin-tour-resume"]').trigger('click')
    await w.get('[data-testid="pause-tour-confirm"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="resume-tour-modal"]').exists()).toBe(false)
    expect(calls('/admin/tours/T1/')).toHaveLength(2)
    expect(w.get('[data-testid="admin-tour-action-info"]').text()).toBe(
      'La gira ya tenía los avisos activos'
    )
    expect(w.emitted('changed')).toBeUndefined()
  })

  it('Custom sin cupo (limit 0, remaining 0): agotado, no ilimitado', async () => {
    stub({
      '/admin/tours/T1/': () =>
        jsonResponse(
          adminTourDetail({
            plan: { code: 'custom', name: 'Custom' },
            quota: { used: 0, limit: 0, remaining: 0, blocked: false },
            exceeds_quota: true,
          })
        ),
    })
    const w = mountDetail()
    await flushPromises()
    const values = w
      .get('[data-testid="admin-tour-quota-block"]')
      .findAll('dd')
      .slice(0, 3)
      .map((d) => d.text())
    expect(values).toEqual(['0', '0', '0'])
    expect(w.get('[data-testid="admin-tour-quota-block"]').text()).not.toContain('∞')
    expect(w.text()).toContain('Supera el cupo')
  })

  it('suscripción inactiva (blocked): aviso en el bloque de cupo, sin ∞ y sin «Supera el cupo»', async () => {
    stub({
      '/admin/tours/T1/': () =>
        jsonResponse(
          adminTourDetail({
            quota: { used: 0, limit: 0, remaining: 0, blocked: true },
            exceeds_quota: true,
          })
        ),
    })
    const w = mountDetail()
    await flushPromises()
    const block = w.get('[data-testid="admin-tour-quota-block"]')
    const notice = block.get('[data-testid="admin-tour-quota-blocked"]')
    expect(notice.text()).toContain('Suscripción inactiva')
    expect(notice.text()).toContain('no puede enviar WhatsApp hasta que la actives')
    expect(notice.find('[data-status="failed"]').exists()).toBe(true)
    expect(block.text()).not.toContain('∞')
    expect(w.text()).not.toContain('Supera el cupo')
  })

  it('sin bloqueo no hay aviso de suscripción inactiva', async () => {
    stub({ '/admin/tours/T1/': () => jsonResponse(adminTourDetail()) })
    const w = mountDetail()
    await flushPromises()
    expect(w.find('[data-testid="admin-tour-quota-blocked"]').exists()).toBe(false)
  })

  it('el modal es un diálogo etiquetado y enfoca el motivo al abrir', async () => {
    stub({ '/admin/tours/T1/': () => jsonResponse(adminTourDetail()) })
    const w = mountDetail()
    await flushPromises()
    document.body.appendChild(w.element)
    await w.get('[data-testid="admin-tour-pause"]').trigger('click')
    await flushPromises()
    const dialog = w.get('[data-testid="pause-tour-modal"]')
    expect(dialog.attributes('role')).toBe('dialog')
    expect(dialog.attributes('aria-modal')).toBe('true')
    expect(w.get('#pause-tour-title').text()).toBe('Pausar los avisos de la gira')
    expect(document.activeElement).toBe(w.get('[data-testid="pause-tour-reason"]').element)
    w.element.remove()
  })

  it('pausada por el TM: puede reanudarla o bloquear la pausa', async () => {
    stub({
      '/admin/tours/T1/': () =>
        jsonResponse(adminTourDetail(paused({ paused_by_admin: false, pause_reason: null }))),
    })
    const w = mountDetail()
    await flushPromises()
    expect(w.get('[data-testid="admin-tour-pause-text"]').text()).toContain('La pausó el TM el')
    expect(w.find('[data-testid="admin-tour-resume"]').exists()).toBe(true)
    expect(w.find('[data-testid="admin-tour-pause"]').exists()).toBe(true)
  })

  it('error al cargar con «Reintentar»', async () => {
    let fail = true
    stub({
      '/admin/tours/T1/': () => (fail ? jsonResponse({}, 500) : jsonResponse(adminTourDetail())),
    })
    const w = mountDetail()
    await flushPromises()
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(true)
    fail = false
    await w.get('[data-testid="admin-state-retry"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="admin-tour-estimate-total"]').text()).toBe('152')
  })

  it('cambiar de gira a mitad de carga no pinta la anterior', async () => {
    let releaseFirst: (r: Response) => void = () => undefined
    stub({
      '/admin/tours/T1/': () =>
        new Promise<Response>((resolve) => {
          releaseFirst = resolve
        }),
      '/admin/tours/T2/': () => jsonResponse(adminTourDetail({ uuid: 'T2', name: 'Gira dos' })),
    })
    const w = mountDetail('T1')
    await flushPromises()
    await w.setProps({ uuid: 'T2' })
    await flushPromises()
    releaseFirst(jsonResponse(adminTourDetail({ name: 'Gira uno' })))
    await flushPromises()
    expect(w.text()).toContain('Gira dos')
    expect(w.text()).not.toContain('Gira uno')
  })

  describe('«Abrir en la app» (F5-f)', () => {
    it('solo se ve para staff o superusuario', async () => {
      stub({ '/admin/tours/T1/': () => jsonResponse(adminTourDetail()) })
      const auth = useAuthStore()
      auth.user = { email: 'tm@x.es', is_staff: false, is_superuser: false } as AuthUser
      const w = mount(AdminTourDetail, {
        props: { uuid: 'T1' },
        global: {
          plugins: [i18n],
          stubs: { ChangeSubscriptionPlanModal: true, AdminOpenInAppButton: true },
        },
      })
      await flushPromises()
      expect(w.find('admin-open-in-app-button-stub').exists()).toBe(false)

      auth.user = { email: 'staff@x.es', is_staff: true, is_superuser: false } as AuthUser
      await flushPromises()
      expect(w.get('admin-open-in-app-button-stub').attributes('uuid')).toBe('T1')

      auth.user = { email: 'root@x.es', is_staff: false, is_superuser: true } as AuthUser
      await flushPromises()
      expect(w.find('admin-open-in-app-button-stub').exists()).toBe(true)
    })
  })
})
