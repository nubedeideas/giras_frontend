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
import type { ActivityProposal } from '@/composables/useActivityProposals'
import { useActivityProposalsStore } from '@/stores/activityProposals'
import ActivityProposalEditModal from './ActivityProposalEditModal.vue'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

type AcceptHandler = () => Response

const created: AcceptHandler = () =>
  jsonResponse({ proposal: proposal({ status: 'accepted' }), activity: createdActivity() }, 201)

function setup(p: ActivityProposal, onAccept: AcceptHandler = created) {
  const bodies: unknown[] = []
  const fn = stubFetch((url, init) => {
    if (url.pathname.endsWith('/accept/')) {
      bodies.push(init?.body === undefined ? undefined : JSON.parse(String(init.body)))
      return onAccept()
    }
    return jsonResponse(page([p]))
  })
  const w = mount(ActivityProposalEditModal, {
    props: { show: true, proposal: p },
    global: { plugins: [i18n] },
  })
  return { w, fn, bodies }
}

const accepts = (fn: ReturnType<typeof stubFetch>) =>
  fn.mock.calls.filter(([u]) => String(u).includes('/accept/'))

describe('ActivityProposalEditModal', () => {
  it('rellena los campos en la zona de la propuesta', () => {
    const { w } = setup(proposal())
    expect(w.text()).toContain('Revisar propuesta')
    expect(w.text()).toContain('Hora de Madrid')
    expect((w.get('[data-test="proposal-edit-date"]').element as HTMLInputElement).value).toBe(
      '2030-12-03'
    )
    expect((w.get('[data-test="proposal-edit-start"]').element as HTMLInputElement).value).toBe(
      '14:40'
    )
    expect((w.get('[data-test="proposal-edit-end"]').element as HTMLInputElement).value).toBe(
      '15:25'
    )
    expect(w.find('[data-test="proposal-edit-hotel"]').exists()).toBe(false)
  })

  it('sin cambios manda solo las horas que mostró la lista', async () => {
    const { w, bodies } = setup(proposal())
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(bodies).toEqual([{ expected_scheduled_at: FUTURE, expected_end_at: FUTURE_END }])
    expect(w.emitted('created')).toHaveLength(1)
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('manda solo lo que cambió y las horas originales como expected_*', async () => {
    const { w, bodies } = setup(proposal())
    await w.get('[data-test="proposal-edit-start"]').setValue('15:00')
    await w.get('[data-test="proposal-edit-title"]').setValue('Traslado al hotel')
    await w.get('[data-test="proposal-edit-destination"]').setValue('  Hotel W  ')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(bodies).toEqual([
      {
        scheduled_at: '2030-12-03T14:00:00.000Z',
        title: 'Traslado al hotel',
        destination_name: 'Hotel W',
        expected_scheduled_at: FUTURE,
        expected_end_at: FUTURE_END,
      },
    ])
  })

  it('valida en cliente que el fin sea posterior al inicio', async () => {
    const { w, fn } = setup(proposal())
    await w.get('[data-test="proposal-edit-end"]').setValue('14:00')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(accepts(fn)).toHaveLength(0)
    expect(w.get('[data-test="proposal-error-end_at"]').text()).toBe(
      'El fin tiene que ser posterior al inicio.'
    )
  })

  it('check-in: el hotel es obligatorio y se manda recortado', async () => {
    const { w, fn, bodies } = setup(checkinProposal())
    expect(w.find('[data-test="proposal-edit-end"]').exists()).toBe(false)
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(accepts(fn)).toHaveLength(0)
    expect(w.get('[data-test="proposal-error-hotel_name"]').text()).toBe('Escribe el hotel.')

    await w.get('[data-test="proposal-edit-hotel"]').setValue(' Hotel Arts ')
    await w.get('form').trigger('submit')
    await flushPromises()
    // Check-in sin fin: `expected_end_at: null`.
    expect(bodies).toEqual([
      { hotel_name: 'Hotel Arts', expected_scheduled_at: FUTURE, expected_end_at: null },
    ])
  })

  it.each([
    [
      'scheduled_in_past',
      'scheduled_at',
      'proposal-error-scheduled_at',
      'Esa hora ya ha pasado: elige otra.',
    ],
    [
      'invalid_end',
      'end_at',
      'proposal-error-end_at',
      'El fin tiene que ser posterior al inicio.',
    ],
    [
      'activity_type_unavailable',
      'activity_type',
      'proposal-error-general',
      'Este tipo de actividad ya no está activo en la gira.',
    ],
    [
      'invalid_metadata',
      'metadata',
      'proposal-error-general',
      'Faltan datos o no son válidos para este tipo de actividad. Revisa la propuesta.',
    ],
  ])('400 %s se pinta bajo su campo', async (code, field, testId, text) => {
    const { w } = setup(proposal(), () => wrappedError(400, code, field))
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.get(`[data-test="${testId}"]`).text()).toBe(text)
    expect(w.text()).not.toContain(code)
    expect(w.emitted('close')).toBeUndefined()
    expect(useActivityProposalsStore().actionError).toBe('')
  })

  it('400 hotel_name_required bajo el hotel', async () => {
    const { w } = setup(checkinProposal({ hotel_name: 'X', needs_hotel_name: false }), () =>
      wrappedError(400, 'hotel_name_required', 'hotel_name')
    )
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.get('[data-test="proposal-error-hotel_name"]').text()).toBe('Escribe el hotel.')
  })

  it('409 cierra el modal y deja el aviso en el store', async () => {
    const { w } = setup(proposal(), () => wrappedError(409, 'proposal_stale', 'detail'))
    const store = useActivityProposalsStore()
    store.tourUuid = 'T1'
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.emitted('close')).toHaveLength(1)
    expect(store.actionError).toContain('había cambiado')
  })

  it('un 500 se pinta solo en el modal, no en el aviso del store', async () => {
    const { w } = setup(proposal(), () => jsonResponse({}, 500))
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.get('[data-test="proposal-error-general"]').text()).toBe(
      'No hemos podido guardar el cambio. Inténtalo de nuevo.'
    )
    expect(w.emitted('close')).toBeUndefined()
    expect(useActivityProposalsStore().actionError).toBe('')
  })
})
