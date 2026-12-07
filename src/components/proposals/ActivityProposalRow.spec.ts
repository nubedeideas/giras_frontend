import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { checkinProposal, proposal } from '@/test/activityProposals'
import type { ActivityProposal } from '@/composables/useActivityProposals'
import ActivityProposalRow from './ActivityProposalRow.vue'

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

function mountRow(p: ActivityProposal, busy = false) {
  return mount(ActivityProposalRow, {
    props: { proposal: p, busy },
    global: { plugins: [i18n] },
  })
}

describe('ActivityProposalRow', () => {
  it('insignia, motivo, ruta y hora en la zona de la propuesta', () => {
    const w = mountRow(proposal())
    expect(w.get('[data-test="activity-proposal-badge"]').text()).toBe('Propuesta')
    expect(w.get('[data-test="activity-proposal-badge"]').attributes('data-status')).toBe(
      'scheduled'
    )
    expect(w.text()).toContain('Traslado BCN → Hotel Arts')
    // 13:40Z en Madrid (diciembre, UTC+1) → 14:40–15:25.
    expect(w.get('[data-test="activity-proposal-when"]').text()).toContain('14:40–15:25')
    expect(w.get('[data-test="activity-proposal-reason"]').text()).toBe(
      'Llegas a BCN a las 13:10'
    )
    expect(w.get('[data-test="activity-proposal-route"]').text()).toBe(
      'Barcelona International Airport (BCN) → Hotel Arts'
    )
    expect(w.find('[data-test="activity-proposal-accept"]').exists()).toBe(true)
    expect(w.find('[data-test="activity-proposal-needs-hotel"]').exists()).toBe(false)
  })

  it('otra zona cambia la hora; sin aeropuerto usa el motivo sin aeropuerto', () => {
    const w = mountRow(
      proposal({
        timezone: 'America/New_York',
        reason_code: 'flight_departure',
        reason_params: { time: '09:00', airport: '' },
      })
    )
    expect(w.get('[data-test="activity-proposal-when"]').text()).toContain('08:40–09:25')
    expect(w.get('[data-test="activity-proposal-reason"]').text()).toBe(
      'Tu vuelo sale a las 09:00'
    )
  })

  it('check-in sin hotel: sin «Aceptar», con la línea del hotel y «Editar» principal', async () => {
    const w = mountRow(checkinProposal())
    expect(w.find('[data-test="activity-proposal-accept"]').exists()).toBe(false)
    expect(w.get('[data-test="activity-proposal-needs-hotel"]').text()).toBe(
      'Escribe el hotel para crear el check-in.'
    )
    expect(w.find('[data-test="activity-proposal-route"]').exists()).toBe(false)
    await w.get('[data-test="activity-proposal-edit"]').trigger('click')
    expect(w.emitted('edit')).toHaveLength(1)
  })

  it('emite accept, edit y reject', async () => {
    const w = mountRow(proposal())
    await w.get('[data-test="activity-proposal-accept"]').trigger('click')
    await w.get('[data-test="activity-proposal-edit"]').trigger('click')
    await w.get('[data-test="activity-proposal-reject"]').trigger('click')
    expect(w.emitted('accept')).toHaveLength(1)
    expect(w.emitted('edit')).toHaveLength(1)
    expect(w.emitted('reject')).toHaveLength(1)
  })

  it('con busy: acciones desactivadas y spinner', () => {
    const w = mountRow(proposal(), true)
    for (const id of ['accept', 'edit', 'reject']) {
      expect(
        w.get(`[data-test="activity-proposal-${id}"]`).attributes('disabled')
      ).toBeDefined()
    }
    expect(w.find('[data-test="activity-proposal-busy"]').exists()).toBe(true)
  })

  it('traslado con un solo extremo: «Desde X» / «Hasta Y», nunca «X →» ni «→ Y»', () => {
    const from = mountRow(proposal({ destination_name: '' }))
    expect(from.get('[data-test="activity-proposal-route"]').text()).toBe(
      'Desde Barcelona International Airport (BCN)'
    )
    const to = mountRow(proposal({ location_name: '' }))
    const text = to.get('[data-test="activity-proposal-route"]').text()
    expect(text).toBe('Hasta Hotel Arts')
    expect(text).not.toContain('→')
  })
})
