import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { teamRow } from '@/test/importJobs'
import type { ContactRole } from '@/composables/useContactRoles'
import ImportTeamRowEditor from './ImportTeamRowEditor.vue'

const roles = [
  { uuid: 'R1', name: 'Sound Engineer' },
  { uuid: 'R2', name: 'Driver' },
] as ContactRole[]

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('ImportTeamRowEditor', () => {
  it('manda solo los campos cambiados', async () => {
    const w = mount(ImportTeamRowEditor, { props: { row: teamRow(), roles }, global: { plugins: [i18n] } })
    expect(w.get('[data-test="editor-save"]').attributes('disabled')).toBeDefined()
    await w.get('[data-test="editor-phone"]').setValue('+52 55 1234 5678')
    await w.get('[data-test="editor-role"]').setValue('R2')
    await w.get('form').trigger('submit')
    expect(w.emitted('patch')).toEqual([
      [{ client_id: 't1', fields: { phone: '+52 55 1234 5678', role_uuid: 'R2' } }],
    ])
  })

  it('"Dar por buena" en una fila por resolver; en el grupo bloqueado si ya está', async () => {
    const row = teamRow({ needs_action: true, already_in_group: true, phone_raw: '611', phone: null })
    const w = mount(ImportTeamRowEditor, { props: { row, roles }, global: { plugins: [i18n] } })
    expect(w.get('[data-test="editor-in-group"]').attributes('disabled')).toBeDefined()
    await w.get('[data-test="editor-save-reviewed"]').trigger('click')
    expect(w.emitted('patch')).toEqual([[{ client_id: 't1', reviewed: true }]])
  })
})

describe('ImportTeamRowEditor · hoja de Google (F4)', () => {
  it('origen "Hoja de Google · pestaña · fila"', () => {
    const row = teamRow({
      source_ref: {
        source: 'd1:Crew',
        document_uuid: 'D1',
        filename: 'Gira 2027.xlsx',
        sheet: 'Crew',
        row: 'Hoja2!7',
        kind: 'gsheet',
        gid: 456,
        row_number: 7,
      },
    })
    const w = mount(ImportTeamRowEditor, { props: { row, roles }, global: { plugins: [i18n] } })
    expect(w.text()).toContain('Origen: Hoja de Google · Crew · fila 7')
    expect(w.text()).not.toContain('Hoja2!7')
  })
})

describe('ImportTeamRowEditor · teléfono para WhatsApp (F1c)', () => {
  const multi = (overrides = {}) =>
    teamRow({
      phone: '+34611223344',
      phone_raw: '611 22 33 44',
      phone_status: 'valid',
      extra_phones: ['+34622334455', '+34915556677'],
      ...overrides,
    })
  const mountEditor = (row = multi(), extra = {}) =>
    mount(ImportTeamRowEditor, { props: { row, roles, ...extra }, global: { plugins: [i18n] } })
  const radios = (w: ReturnType<typeof mountEditor>) =>
    w.findAll<HTMLInputElement>('[data-test="editor-phone-option"] input[type="radio"]')

  it('sin teléfonos extra no hay radios', () => {
    const w = mountEditor(teamRow())
    expect(w.find('[data-test="editor-whatsapp-phone"]').exists()).toBe(false)
  })

  it('el actual y los extra como radios; elegir otro manda {client_id, primary_phone}', async () => {
    const w = mountEditor()
    expect(w.get('[data-test="editor-whatsapp-phone"] legend').text()).toBe('Teléfono para WhatsApp')
    const options = w.findAll('[data-test="editor-phone-option"]')
    expect(radios(w).map((r) => r.element.value)).toEqual([
      '+34611223344',
      '+34622334455',
      '+34915556677',
    ])
    expect(radios(w)[0].element.checked).toBe(true)
    expect(options[0].get('[data-test="editor-phone-status"]').text()).toBe('Móvil')
    expect(options[1].find('[data-test="editor-phone-status"]').exists()).toBe(false)
    await radios(w)[1].setValue(true)
    expect(w.emitted('patch')).toEqual([[{ client_id: 't1', primary_phone: '+34622334455' }]])
  })

  it('elegir el actual no manda nada', async () => {
    const w = mountEditor()
    await radios(w)[0].trigger('change')
    expect(w.emitted('patch')).toBeUndefined()
  })

  it('un fijo elegido queda marcado con su estado', async () => {
    const w = mountEditor()
    await radios(w)[2].setValue(true)
    await w.setProps({
      row: multi({
        phone: '+34915556677',
        phone_raw: '915556677',
        phone_status: 'not_mobile',
        extra_phones: ['+34611223344', '+34622334455'],
      }),
    })
    expect(radios(w)[0].element.value).toBe('+34915556677')
    expect(radios(w)[0].element.checked).toBe(true)
    expect(w.get('[data-test="editor-phone-status"]').text()).toBe('Fijo: WhatsApp no llegará')
    expect((w.get('[data-test="editor-phone"]').element as HTMLInputElement).value).toBe(
      '+34915556677'
    )
  })

  it('si el PATCH falla vuelve a marcar el teléfono de la fila', async () => {
    const w = mountEditor()
    await radios(w)[1].setValue(true)
    await w.setProps({ saving: true })
    expect(radios(w)[1].element.checked).toBe(true)
    expect(radios(w)[0].element.disabled).toBe(true)
    await w.setProps({ saving: false, error: 'Ese teléfono no está en la fila.' })
    expect(radios(w)[0].element.checked).toBe(true)
    expect(radios(w)[1].element.checked).toBe(false)
  })

  it('cambiar el teléfono principal no borra lo que se está escribiendo en otros campos', async () => {
    const w = mountEditor()
    await w.get('[data-test="editor-first-name"]').setValue('Lucía')
    await w.setProps({
      row: multi({ phone: '+34622334455', extra_phones: ['+34611223344', '+34915556677'] }),
    })
    expect((w.get('[data-test="editor-first-name"]').element as HTMLInputElement).value).toBe(
      'Lucía'
    )
    expect((w.get('[data-test="editor-phone"]').element as HTMLInputElement).value).toBe(
      '+34622334455'
    )
  })
})
