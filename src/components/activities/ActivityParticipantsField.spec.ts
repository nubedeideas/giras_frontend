import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import es from '@/i18n/es'
import { jsonResponse } from '@/test/http'
import type { ActivityAttendee } from '@/composables/useActivityAttendees'
import ActivityParticipantsField from './ActivityParticipantsField.vue'

function attendee(
  uuid: string,
  over: Partial<ActivityAttendee> = {},
  contact = {}
): ActivityAttendee {
  return {
    contact: { uuid, display_name: `Persona ${uuid}`, role_label: '', has_phone: true, ...contact },
    in_tour: true,
    show_in_day_sheet: false,
    ...over,
  }
}

function tourContact(uuid: string, name: string, phone = '+34600000000') {
  return {
    uuid,
    contact_type: 'person',
    first_name: name,
    last_name: '',
    full_name: name,
    display_name: name,
    primary_email: '',
    primary_phone: phone,
    is_favorite: false,
    is_emergency: false,
  }
}

function setup(attendees: ActivityAttendee[], contacts = [tourContact('c9', 'Álvaro Gómez')]) {
  const puts: unknown[] = []
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input))
    if (url.pathname === '/api/events/activities/A1/attendees/' && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body)) as { attendees: { contact_uuid: string }[] }
      puts.push(body)
      return jsonResponse({
        attendees: body.attendees.map((e) => attendee(e.contact_uuid)),
      })
    }
    if (url.pathname === '/api/events/activities/A1/attendees/') {
      return jsonResponse({ attendees })
    }
    if (url.pathname === '/api/contacts/' && url.searchParams.get('tour') === 'T1') {
      return jsonResponse({ count: contacts.length, next: null, previous: null, results: contacts })
    }
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return { fn, puts }
}

type FieldApi = {
  hasChanges: () => boolean
  entries: () => unknown[]
  save: () => Promise<void>
}

async function mountField() {
  const w = mount(ActivityParticipantsField, {
    props: { activityUuid: 'A1', tourUuid: 'T1' },
    global: { plugins: [i18n] },
  })
  await flushPromises()
  return { w, api: w.vm as unknown as FieldApi }
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ActivityParticipantsField', () => {
  it('carga en paralelo participantes y contactos de la gira; sin cambios no hay PUT', async () => {
    const { fn } = setup([attendee('c1', { show_in_day_sheet: true })])
    const { w, api } = await mountField()
    const paths = fn.mock.calls.map(([u]) => new URL(String(u)).pathname)
    expect(paths).toEqual(['/api/events/activities/A1/attendees/', '/api/contacts/'])
    expect(w.findAll('[data-testid="participant-row"]')).toHaveLength(1)
    expect(api.hasChanges()).toBe(false)
  })

  it('añadir con el buscador (sin acentos) y quitar', async () => {
    setup([attendee('c1')])
    const { w, api } = await mountField()
    await w.get('[data-testid="participants-search"]').setValue('alvaro')
    const option = w.get('[data-testid="participant-option"]')
    expect(option.attributes('aria-label')).toBe('Añadir a Álvaro Gómez')
    await option.trigger('click')
    expect(w.findAll('[data-testid="participant-row"]')).toHaveLength(2)
    expect(api.hasChanges()).toBe(true)
    expect(api.entries()).toEqual([{ contact_uuid: 'c1' }, { contact_uuid: 'c9' }])

    // Recién añadido: sin casilla hasta guardar (marca y teléfono los sabe el backend).
    const added = w.findAll('[data-testid="participant-row"]')[1]
    expect(added.find('[data-testid="participant-flag"]').exists()).toBe(false)
    expect(added.get('[data-testid="participant-pending"]').text()).toBe(
      es.activityForm.participants.flagAfterSave
    )

    const remove = w.findAll('[data-testid="participant-remove"]')[0]
    expect(remove.attributes('aria-label')).toBe('Quitar a Persona c1')
    await remove.trigger('click')
    expect(api.entries()).toEqual([{ contact_uuid: 'c9' }])
  })

  it('quitar y volver a añadir a alguien marcado conserva su marca y no la manda', async () => {
    const ana = { ...tourContact('c1', 'Ana Ruiz') }
    const { puts } = setup([attendee('c1', { show_in_day_sheet: true }), attendee('c2')], [ana])
    const { w, api } = await mountField()
    await w.findAll('[data-testid="participant-remove"]')[0].trigger('click')
    await w.get('[data-testid="participants-search"]').setValue('ana')
    await w.get('[data-testid="participant-option"]').trigger('click')
    const back = w.findAll('[data-testid="participant-row"]').find(
      (r) => r.attributes('data-uuid') === 'c1'
    )!
    const flag = back.get<HTMLInputElement>('[data-testid="participant-flag"]')
    expect(flag.element.checked).toBe(true)
    // Mismo conjunto y mismas marcas: nada que guardar.
    expect(api.hasChanges()).toBe(false)
    // Si otra cosa obliga a guardar, la fila de Ana tampoco lleva marca.
    await w.findAll('[data-testid="participant-remove"]')[0].trigger('click')
    await api.save()
    expect(puts).toEqual([{ attendees: [{ contact_uuid: 'c1' }] }])
  })

  it('añadir a alguien ya marcado en la gira no manda su marca (no la apaga)', async () => {
    const { puts } = setup([], [tourContact('c7', 'Marta Ya Marcada')])
    const { w, api } = await mountField()
    await w.get('[data-testid="participants-search"]').setValue('marta')
    await w.get('[data-testid="participant-option"]').trigger('click')
    expect(w.find('[data-testid="participant-flag"]').exists()).toBe(false)
    await api.save()
    expect(puts).toEqual([{ attendees: [{ contact_uuid: 'c7' }] }])
  })

  it('la marca solo va en las filas cuya marca cambió', async () => {
    const { puts } = setup([attendee('c1'), attendee('c2', { show_in_day_sheet: true })])
    const { w, api } = await mountField()
    await w.findAll<HTMLInputElement>('[data-testid="participant-flag"]')[0].setValue(true)
    expect(api.hasChanges()).toBe(true)
    await api.save()
    expect(puts).toEqual([
      { attendees: [{ contact_uuid: 'c1', show_in_day_sheet: true }, { contact_uuid: 'c2' }] },
    ])
    expect(w.emitted('attendeesSaved')).toHaveLength(1)
  })

  it('sin teléfono: casilla desactivada y aviso', async () => {
    setup([attendee('c1', {}, { has_phone: false })])
    const { w } = await mountField()
    expect(
      w.get('[data-testid="participant-flag"]').attributes('disabled')
    ).toBeDefined()
    expect(w.get('[data-testid="participant-no-phone"]').text()).toContain(
      es.activityForm.participants.noPhone
    )
  })

  it('error de carga: mensaje y sin cambios que guardar', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse({ detail: 'x' }, 500))
    )
    const { w, api } = await mountField()
    expect(w.get('[data-testid="participants-error"]').text()).toContain(
      es.activityForm.participants.loadError
    )
    expect(api.hasChanges()).toBe(false)
  })
})
