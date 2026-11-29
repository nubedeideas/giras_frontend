import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch, wrappedError } from '@/test/reminders'
import {
  checkinProposal,
  createdActivity,
  FUTURE,
  FUTURE_END,
  page,
  proposal,
} from '@/test/activityProposals'
import { useAuthStore } from '@/stores/auth'
import { useToursStore } from '@/stores/tours'
import { useActivitiesStore } from '@/stores/activities'
import { useActivityProposalsStore } from '@/stores/activityProposals'
import DashboardProposalsBlock from './DashboardProposalsBlock.vue'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function setupStores({ admin = true, demo = false } = {}) {
  useAuthStore().isDemoMode = demo
  const tours = useToursStore()
  tours.tours = [
    {
      id: 1,
      uuid: 'T1',
      name: 'Gira',
      timezone: 'Europe/Madrid',
      current_user_is_admin: admin,
    } as never,
  ]
  tours.activeTourId = 1
}

async function mountBlock() {
  const w = mount(DashboardProposalsBlock, { global: { plugins: [i18n] } })
  await flushPromises()
  return w
}

const block = '[data-testid="dashboard-proposals"]'

describe('DashboardProposalsBlock', () => {
  it('pinta las propuestas con título, contador y ayuda', async () => {
    stubFetch(() => jsonResponse(page([proposal(), checkinProposal()])))
    setupStores()
    const w = await mountBlock()
    expect(w.get(block).text()).toContain('Propuestas de Giras')
    expect(w.get('[data-testid="block-count"]').text()).toBe('2')
    expect(w.text()).toContain('Las hemos deducido de los vuelos')
    expect(w.findAll('[data-test="activity-proposal-row"]')).toHaveLength(2)
  })

  it('no se pinta sin propuestas', async () => {
    const fn = stubFetch(() => jsonResponse(page([])))
    setupStores()
    const w = await mountBlock()
    expect(fn).toHaveBeenCalledTimes(1)
    expect(w.find(block).exists()).toBe(false)
  })

  it('no se pinta ni pide nada para un no admin', async () => {
    const fn = stubFetch(() => jsonResponse(page([proposal()])))
    setupStores({ admin: false })
    const w = await mountBlock()
    expect(fn).not.toHaveBeenCalled()
    expect(w.find(block).exists()).toBe(false)
  })

  it('no se pinta ni pide nada en demo', async () => {
    const fn = stubFetch(() => jsonResponse(page([proposal()])))
    setupStores({ demo: true })
    const w = await mountBlock()
    expect(fn).not.toHaveBeenCalled()
    expect(w.find(block).exists()).toBe(false)
  })

  it('un 403 no se pinta', async () => {
    stubFetch(() => jsonResponse({ detail: 'No' }, 403))
    setupStores()
    const w = await mountBlock()
    expect(w.find(block).exists()).toBe(false)
  })

  it('mientras carga enseña un esqueleto de 2 filas', async () => {
    stubFetch(() => new Promise<Response>(() => {}))
    setupStores()
    const w = await mountBlock()
    expect(w.get('[data-testid="block-loading"]').findAll('div')).toHaveLength(2)
  })

  it('error de carga con «Reintentar»', async () => {
    let fail = true
    const fn = stubFetch(() => (fail ? jsonResponse({}, 500) : jsonResponse(page([proposal()]))))
    setupStores()
    const w = await mountBlock()
    expect(w.get('[data-testid="block-error"]').text()).toContain(
      'No hemos podido cargar las propuestas.'
    )
    fail = false
    await w.get('[data-testid="block-retry"]').trigger('click')
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(2)
    expect(w.findAll('[data-test="activity-proposal-row"]')).toHaveLength(1)
  })

  it('Aceptar crea la actividad, la mete en la agenda y avisa', async () => {
    let list = [proposal(), checkinProposal()]
    const bodies: unknown[] = []
    stubFetch((url, init) => {
      if (url.pathname.endsWith('/P1/accept/')) {
        bodies.push(JSON.parse(String(init?.body)))
        list = [checkinProposal()]
        return jsonResponse({ proposal: proposal(), activity: createdActivity() }, 201)
      }
      return jsonResponse(page(list))
    })
    setupStores()
    const activities = useActivitiesStore()
    activities.loadedTourUuid = 'T1'
    const w = await mountBlock()
    await w.get('[data-test="activity-proposal-accept"]').trigger('click')
    await flushPromises()
    expect(activities.activities.map((a) => a.uuid)).toEqual(['NEW1'])
    // El aceptar rápido manda las horas de la fila.
    expect(bodies).toEqual([{ expected_scheduled_at: FUTURE, expected_end_at: FUTURE_END }])
    expect(w.get('[data-test="activity-proposals-created"]').text()).toBe(
      'Hemos creado «Traslado BCN → Hotel Arts».'
    )
    expect(w.findAll('[data-test="activity-proposal-row"]')).toHaveLength(1)
  })

  it('409 al descartar: aviso con role=alert y lista recargada', async () => {
    let list = [proposal()]
    stubFetch((url) => {
      if (url.pathname.endsWith('/reject/')) {
        list = [checkinProposal()]
        return wrappedError(409, 'not_suggested', 'detail')
      }
      return jsonResponse(page(list))
    })
    setupStores()
    const w = await mountBlock()
    await w.get('[data-test="activity-proposal-reject"]').trigger('click')
    await flushPromises()
    const alert = w.get('[data-test="activity-proposals-action-error"]')
    expect(alert.attributes('role')).toBe('alert')
    expect(alert.text()).toBe('Esta propuesta había cambiado o ya estaba revisada. Hemos actualizado la lista: revísala de nuevo.')
    expect(w.text()).not.toContain('not_suggested')
    const rows = w.findAll('[data-test="activity-proposal-row"]')
    expect(rows.map((r) => r.attributes('data-uuid'))).toEqual(['P2'])
  })

  it('500 desde el modal de revisión: el error sale una sola vez', async () => {
    stubFetch((url) =>
      url.pathname.endsWith('/accept/') ? jsonResponse({}, 500) : jsonResponse(page([proposal()]))
    )
    setupStores()
    const w = await mountBlock()
    await w.get('[data-test="activity-proposal-edit"]').trigger('click')
    await w.get('[data-test="activity-proposal-edit-modal"]').trigger('submit')
    await flushPromises()
    expect(w.get('[data-test="proposal-error-general"]').text()).toBe(
      'No hemos podido guardar el cambio. Inténtalo de nuevo.'
    )
    expect(w.find('[data-test="activity-proposals-action-error"]').exists()).toBe(false)
    expect(w.findAll('[role="alert"]')).toHaveLength(1)
  })

  it('409 proposal_stale con horas cambiadas: cierra el modal, avisa y recarga', async () => {
    const later = '2030-12-03T15:10:00Z'
    const laterEnd = '2030-12-03T15:55:00Z'
    let list = [proposal()]
    const bodies: unknown[] = []
    const fn = stubFetch((url, init) => {
      if (url.pathname.endsWith('/accept/')) {
        bodies.push(JSON.parse(String(init?.body)))
        list = [proposal({ scheduled_at: later, end_at: laterEnd })]
        return wrappedError(409, 'proposal_stale', 'status')
      }
      return jsonResponse(page(list))
    })
    setupStores()
    const w = await mountBlock()
    await w.get('[data-test="activity-proposal-edit"]').trigger('click')
    await w.get('[data-test="proposal-edit-start"]').setValue('15:00')
    await w.get('[data-test="activity-proposal-edit-modal"]').trigger('submit')
    await flushPromises()
    // Hora editada en `scheduled_at`; la que mostró la lista en `expected_scheduled_at`.
    expect(bodies).toEqual([
      {
        scheduled_at: '2030-12-03T14:00:00.000Z',
        expected_scheduled_at: FUTURE,
        expected_end_at: FUTURE_END,
      },
    ])
    expect(w.find('[data-test="activity-proposal-edit-modal"]').exists()).toBe(false)
    expect(w.get('[data-test="activity-proposals-action-error"]').text()).toBe(
      'Esta propuesta había cambiado o ya estaba revisada. Hemos actualizado la lista: revísala de nuevo.'
    )
    expect(w.text()).not.toContain('proposal_stale')
    const listCalls = fn.mock.calls.filter(([u]) => !String(u).includes('/accept/'))
    expect(listCalls).toHaveLength(2)
    expect(useActivityProposalsStore().items[0].scheduled_at).toBe(later)
    // La fila ya enseña las horas nuevas (Madrid, UTC+1).
    expect(w.get('[data-test="activity-proposal-when"]').text()).toContain('16:10–16:55')
  })

  it('409 al aceptar rápido tras moverse las horas: avisa y pinta las horas nuevas', async () => {
    let list = [proposal()]
    const bodies: unknown[] = []
    stubFetch((url, init) => {
      if (url.pathname.endsWith('/accept/')) {
        bodies.push(JSON.parse(String(init?.body)))
        // Cirium corrigió el vuelo: el backend ha recalculado la propuesta.
        list = [proposal({ scheduled_at: '2030-12-03T15:10:00Z', end_at: '2030-12-03T15:55:00Z' })]
        return wrappedError(409, 'proposal_stale', 'detail')
      }
      return jsonResponse(page(list))
    })
    setupStores()
    const w = await mountBlock()
    expect(w.get('[data-test="activity-proposal-when"]').text()).toContain('14:40–15:25')
    await w.get('[data-test="activity-proposal-accept"]').trigger('click')
    await flushPromises()
    expect(bodies).toEqual([{ expected_scheduled_at: FUTURE, expected_end_at: FUTURE_END }])
    expect(w.get('[data-test="activity-proposals-action-error"]').text()).toContain(
      'había cambiado'
    )
    expect(w.findAll('[data-test="activity-proposal-row"]')).toHaveLength(1)
    expect(w.get('[data-test="activity-proposal-when"]').text()).toContain('16:10–16:55')
    expect(useActivitiesStore().activities).toEqual([])
  })

  it('Editar abre el modal de revisión', async () => {
    stubFetch(() => jsonResponse(page([checkinProposal()])))
    setupStores()
    const w = await mountBlock()
    expect(w.find('[data-test="activity-proposal-edit-modal"]').exists()).toBe(false)
    await w.get('[data-test="activity-proposal-edit"]').trigger('click')
    expect(w.find('[data-test="activity-proposal-edit-modal"]').exists()).toBe(true)
  })

  it('al cambiar de gira no pinta las de la anterior', async () => {
    let releaseOld: (r: Response) => void = () => {}
    stubFetch((url) =>
      url.searchParams.get('tour') === 'T1'
        ? new Promise<Response>((r) => (releaseOld = r))
        : jsonResponse(page([proposal({ uuid: 'P-T2' })]))
    )
    setupStores()
    const tours = useToursStore()
    tours.tours.push({ ...tours.tours[0], id: 2, uuid: 'T2' } as never)
    const w = await mountBlock()
    tours.activeTourId = 2
    await flushPromises()
    releaseOld(jsonResponse(page([proposal({ uuid: 'P-T1' })])))
    await flushPromises()
    const rows = w.findAll('[data-test="activity-proposal-row"]')
    expect(rows.map((r) => r.attributes('data-uuid'))).toEqual(['P-T2'])
  })
})
