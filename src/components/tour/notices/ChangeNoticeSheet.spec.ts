import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch, stubMatchMedia } from '@/test/reminders'
import { changeDetail, page, person, wrappedError } from '@/test/changeNotices'
import type { ChangeNoticeDetail } from '@/composables/useChangeNotices'
import ChangeNoticeSheet from './ChangeNoticeSheet.vue'

// Hoja de detalle y edición de destinatarios de un aviso de cambio (spec 2026-12-19, §5.15).

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
})

enableAutoUnmount(afterEach)

function setup(detail: ChangeNoticeDetail, recipients?: (body: unknown) => Response) {
  const fn = stubFetch((url, init) => {
    if (url.pathname.endsWith('/recipients/')) {
      return recipients
        ? recipients(JSON.parse(String(init?.body)))
        : jsonResponse(detail)
    }
    if (url.pathname === '/api/contacts/') {
      return jsonResponse(
        page([
          { uuid: 'K1', full_name: 'Ana Pérez', first_name: 'Ana', last_name: 'Pérez' },
          { uuid: 'K2', full_name: 'Marta Ruiz', first_name: 'Marta', last_name: 'Ruiz' },
        ])
      )
    }
    if (url.pathname.startsWith('/api/notifications/change-notices/')) {
      return jsonResponse(detail)
    }
    return jsonResponse({}, 404)
  })
  return fn
}

async function mountSheet() {
  const w = mount(ChangeNoticeSheet, {
    props: { show: true, changeUuid: 'C1', tourUuid: 'T1' },
    global: { plugins: [i18n] },
    attachTo: document.body,
  })
  await flushPromises()
  return w
}

function lastBody(fn: ReturnType<typeof stubFetch>) {
  const call = fn.mock.calls.filter(([u]) => String(u).includes('/recipients/')).pop()
  return call ? JSON.parse(String(call[1]?.body)) : undefined
}

describe('ChangeNoticeSheet', () => {
  it('personas con canal, estado y confirmación; sin teléfonos ni importes', async () => {
    setup(
      changeDetail({
        status: 'sent',
        released_via: 'auto',
        people: [
          person({ status: 'sent', confirmation: 'confirmed', editable: false }),
          person({
            item_uuid: 'I2',
            name: 'Luis Gil',
            channel: 'email',
            status: 'sent',
            confirmation: 'pending',
            editable: false,
          }),
        ],
      })
    )
    const w = await mountSheet()
    const rows = w.findAll('[data-test="change-person"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('Ana Pérez')
    expect(rows[0].text()).toContain('WhatsApp')
    expect(rows[0].get('[data-test="change-person-confirmation"]').text()).toBe('Confirmado')
    expect(rows[1].text()).toContain('Email')
    expect(rows[1].get('[data-test="change-person-confirmation"]').text()).toBe('Sin confirmar')
    expect(w.text()).not.toMatch(/\+34|@|USD|€/)
    // Ya salió: ningún botón de edición.
    expect(w.find('[data-test="change-person-remove"]').exists()).toBe(false)
    expect(w.find('[data-test="change-sheet-add"]').exists()).toBe(false)
  })

  it('foco en el título al abrir y Escape cierra', async () => {
    setup(changeDetail())
    const w = await mountSheet()
    expect(document.activeElement?.textContent?.trim()).toBe('Destinatarios de este aviso')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('«Quitar» manda `remove` y el quitado sale al final con «Volver a añadir»', async () => {
    const after = changeDetail({
      people: [
        person({ item_uuid: 'I2', name: 'Luis Gil' }),
        person({
          status: 'excluded',
          excluded_by_name: 'Oscar',
          excluded_at: '2099-12-11T17:05:00Z',
        }),
      ],
    })
    const fn = setup(changeDetail(), () => jsonResponse(after))
    const w = await mountSheet()
    expect(w.get('[data-test="change-sheet-no-wait"]').text()).toBe(
      'Editar no cambia la hora de envío.'
    )
    await w.findAll('[data-test="change-person-remove"]')[0].trigger('click')
    await flushPromises()
    expect(lastBody(fn)).toEqual({ remove: ['I1'] })
    const excluded = w.get('[data-test="change-person-excluded"]')
    expect(excluded.text()).toContain('Quitado')
    expect(excluded.text()).toContain('Quitado por Oscar a las 18:05H')
    await excluded.get('[data-test="change-person-add-back"]').trigger('click')
    await flushPromises()
    expect(lastBody(fn)).toEqual({ add_back: ['I1'] })
    expect(w.emitted('changed')).toHaveLength(2)
  })

  it('«Añadir persona»: buscador de la gira que excluye a quien ya está, con su texto', async () => {
    const after = changeDetail({
      people: [
        ...changeDetail().people,
        person({
          item_uuid: 'I3',
          name: 'Marta Ruiz',
          reason: 'manual',
          added_by_name: 'Oscar',
          added_at: '2099-12-11T17:04:00Z',
        }),
      ],
    })
    const fn = setup(changeDetail(), () => jsonResponse(after, 200))
    const w = await mountSheet()
    await w.get('[data-test="change-sheet-add"]').trigger('click')
    expect(w.get('[data-test="change-sheet-only-this"]').text()).toContain(
      'Solo recibirá este aviso.'
    )
    await w.get('[data-test="tour-contact-search"]').setValue('a')
    expect(w.get('[data-test="tour-contact-min-chars"]').text()).toBe('Escribe al menos 2 letras.')
    await w.get('[data-test="tour-contact-search"]').setValue('ar')
    await new Promise((r) => setTimeout(r, 350))
    await flushPromises()
    const search = fn.mock.calls
      .map(([u]) => new URL(String(u)))
      .find((u) => u.pathname === '/api/contacts/')
    expect(search?.searchParams.get('tour')).toBe('T1')
    const options = w.findAll('[data-test="tour-contact-option"]')
    // Ana Pérez ya está en el aviso.
    expect(options.map((o) => o.text())).toEqual(['Marta Ruiz'])
    await options[0].trigger('click')
    await flushPromises()
    expect(lastBody(fn)).toEqual({ add: ['K2'] })
    expect(w.text()).toContain('Añadido por Oscar a las 18:04H')
  })

  it.each([
    ['notice_already_sent', 409, 'Este aviso ya ha salido: no se pueden cambiar sus destinatarios'],
    ['contact_not_assignable', 400, 'Este contacto no está en la gira. Añádelo antes a la gira.'],
    ['contact_already_included', 400, 'Esta persona ya está en el aviso'],
    ['contact_unreachable', 400, 'Este contacto no tiene teléfono ni email'],
    ['item_not_in_notice', 400, 'Esta persona ya no está en el aviso'],
  ])('mapea %s', async (code, status, text) => {
    setup(changeDetail(), () => jsonResponse(wrappedError(code, status, 'add'), status))
    const w = await mountSheet()
    await w.findAll('[data-test="change-person-remove"]')[0].trigger('click')
    await flushPromises()
    const err = w.get('[data-test="change-sheet-action-error"]').text()
    expect(err).toBe(text)
    expect(err).not.toContain(code)
  })

  it('aviso de cambio de personas: se puede quitar pero no añadir', async () => {
    setup(changeDetail({ kind: 'audience' }))
    const w = await mountSheet()
    expect(w.find('[data-test="change-person-remove"]').exists()).toBe(true)
    expect(w.find('[data-test="change-sheet-add"]').exists()).toBe(false)
  })

  it('error de carga visible', async () => {
    stubFetch(() => jsonResponse({}, 404))
    const w = await mountSheet()
    expect(w.get('[data-test="change-sheet-error"]').text()).toBe('Este aviso ya no existe.')
  })
})
