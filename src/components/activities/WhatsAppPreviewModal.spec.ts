import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import type { WhatsAppPreview } from '@/composables/useWhatsAppPreview'
import WhatsAppPreviewModal from './WhatsAppPreviewModal.vue'

function preview(overrides: Partial<WhatsAppPreview> = {}): WhatsAppPreview {
  return {
    channel: 'whatsapp',
    fallback_reason: null,
    template: { slug: 'whatsapp_flight_reminder', name: 'Recordatorio de vuelo' },
    body: 'Hola [Nombre], tu vuelo *IB3166* sale mañana.\nRuta: _MAD → LIS_\n<b>no es HTML</b>',
    buttons: [
      { type: 'quick_reply', title: 'Confirmar' },
      { type: 'url', title: 'Ver detalles' },
    ],
    variables: [
      { position: 1, key: 'recipient_name', value: '[Nombre]', source: 'per_recipient' },
      { position: 2, key: 'activity_flight_number', value: 'IB3166', source: 'activity' },
      { position: 3, key: 'activity_airline', value: 'Aerolínea por confirmar', source: 'fallback' },
      { position: 4, key: 'clave_nueva', value: 'x', source: 'activity' },
    ],
    recipient_name: null,
    generated_at: '2026-12-05T10:00:00Z',
    ...overrides,
  }
}

function mountModal(props: Partial<{ show: boolean; activityUuid: string; contactUuid: string }> = {}) {
  return mount(WhatsAppPreviewModal, {
    props: { show: true, activityUuid: 'A1', ...props },
    global: { plugins: [i18n] },
    attachTo: document.body,
  })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('WhatsAppPreviewModal', () => {
  it('pide la simulación de la actividad y pinta la burbuja formateada por nodos', async () => {
    const fetchMock = mockFetch(jsonResponse(preview()))
    const w = mountModal()
    expect(w.find('[data-test="wa-preview-loading"]').exists()).toBe(true)
    await flushPromises()

    expect(callAt(fetchMock, 0).url).toMatch(/\/events\/activities\/A1\/whatsapp-preview\/$/)
    const bubble = w.get('[data-test="wa-preview-bubble"]')
    expect(bubble.find('span.font-bold').text()).toBe('IB3166')
    expect(bubble.find('span.italic').text()).toBe('MAD → LIS')
    expect(bubble.findAll('br')).toHaveLength(2)
    // El HTML del body se queda como texto: no hay nodos <b>.
    expect(bubble.find('b').exists()).toBe(false)
    expect(bubble.text()).toContain('<b>no es HTML</b>')
    expect(w.get('[role="dialog"]').attributes('aria-labelledby')).toBeTruthy()
    w.unmount()
  })

  it('botones bajo la burbuja y «Datos usados» con badge solo en los respaldos', async () => {
    mockFetch(jsonResponse(preview()))
    const w = mountModal()
    await flushPromises()

    expect(w.findAll('[data-test="wa-preview-button"]').map((b) => b.text())).toEqual([
      'Confirmar',
      'Ver detalles',
    ])
    const vars = w.findAll('[data-test="wa-preview-var"]')
    expect(vars.map((v) => v.find('dt').text())).toEqual([
      'Destinatario',
      'Vuelo',
      'Aerolínea',
      'clave_nueva',
    ])
    const fallback = vars[2]
    expect(fallback.find('[data-status="pending"]').text()).toBe('Por confirmar')
    expect(vars[1].find('[data-status]').exists()).toBe(false)
    expect(vars[0].find('[data-status]').exists()).toBe(false)
    expect(w.get('[data-test="wa-preview-per-recipient"]').text()).toContain(
      'se sustituye por el nombre de cada persona'
    )
    w.unmount()
  })

  it('con contacto manda ?contact= y no explica [Nombre]', async () => {
    const fetchMock = mockFetch(
      jsonResponse(
        preview({
          recipient_name: 'Ana',
          variables: [{ position: 1, key: 'recipient_name', value: 'Ana', source: 'activity' }],
        })
      )
    )
    const w = mountModal({ contactUuid: 'C1' })
    await flushPromises()
    expect(callAt(fetchMock, 0).url).toMatch(/whatsapp-preview\/\?contact=C1$/)
    expect(w.find('[data-test="wa-preview-per-recipient"]').exists()).toBe(false)
    w.unmount()
  })

  it('channel email → aviso y sin burbuja', async () => {
    mockFetch(
      jsonResponse(
        preview({
          channel: 'email',
          fallback_reason: 'no_approved_template',
          template: null,
          body: '',
          buttons: [],
          variables: [],
        })
      )
    )
    const w = mountModal()
    await flushPromises()
    expect(w.get('[data-test="wa-preview-email"]').text()).toContain('saldría por email')
    expect(w.find('[data-test="wa-preview-bubble"]').exists()).toBe(false)
    w.unmount()
  })

  it('403 → texto propio, sin reintento', async () => {
    mockFetch(
      jsonResponse(
        { success: false, error: { message: 'No tienes permiso', status_code: 403 } },
        403
      )
    )
    const w = mountModal()
    await flushPromises()
    expect(w.get('[data-test="wa-preview-forbidden"]').text()).toBe(
      'Solo los administradores de la gira pueden simular avisos.'
    )
    expect(w.find('[data-test="wa-preview-retry"]').exists()).toBe(false)
    w.unmount()
  })

  it('contact_not_in_tour se traduce, nunca se pinta el código crudo', async () => {
    mockFetch(
      jsonResponse(
        {
          success: false,
          error: {
            message: 'Error en la solicitud',
            status_code: 400,
            details: { code: ['contact_not_in_tour'] },
          },
        },
        400
      )
    )
    const w = mountModal({ contactUuid: 'C9' })
    await flushPromises()
    const err = w.get('[data-test="wa-preview-error"]')
    expect(err.text()).toContain('Esa persona no forma parte de la gira.')
    expect(w.text()).not.toContain('contact_not_in_tour')
    w.unmount()
  })

  it('error genérico con ApiError.message y reintento que vuelve a cargar', async () => {
    const fetchMock = mockFetch(
      jsonResponse({ success: false, error: { message: 'boom', status_code: 500 } }, 500),
      jsonResponse(preview())
    )
    const w = mountModal()
    await flushPromises()
    expect(w.get('[data-test="wa-preview-error"]').text()).toContain('Error del servidor')
    await w.get('[data-test="wa-preview-retry"]').trigger('click')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(w.find('[data-test="wa-preview-bubble"]').exists()).toBe(true)
    w.unmount()
  })

  it('pie fijo en todos los estados', async () => {
    mockFetch(jsonResponse(preview()))
    const w = mountModal()
    expect(w.get('[data-test="wa-preview-footer"]').text()).toBe(
      'Simulación. No se envía nada ni se gasta cupo.'
    )
    await flushPromises()
    expect(w.get('[data-test="wa-preview-footer"]').text()).toContain('No se envía nada')
    w.unmount()
  })

  it('cambiar de actividad con el modal abierto descarta la respuesta anterior', async () => {
    let resolveFirst: (r: Response) => void = () => {}
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url = String(input)
      if (url.includes('/A1/')) return new Promise<Response>((r) => (resolveFirst = r))
      return Promise.resolve(jsonResponse(preview({ body: 'Actividad *dos*' })))
    })
    vi.stubGlobal('fetch', fetchMock)
    const w = mountModal()
    await flushPromises()
    await w.setProps({ activityUuid: 'A2' })
    await flushPromises()
    resolveFirst(jsonResponse(preview({ body: 'Actividad *uno*' })))
    await flushPromises()
    expect(w.get('[data-test="wa-preview-bubble"]').text()).toContain('Actividad dos')
    expect(w.text()).not.toContain('Actividad uno')
    w.unmount()
  })

  it('cerrar emite close', async () => {
    mockFetch(jsonResponse(preview()))
    const w = mountModal()
    await flushPromises()
    await w.get('[data-test="wa-preview-close"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(1)
    w.unmount()
  })

  it('no usa v-html: el código del componente no lo contiene', async () => {
    const src = await import('./WhatsAppPreviewModal.vue?raw')
    expect(src.default).not.toMatch(/v-html\s*=/)
  })

  it('400 sin código conocido (uuid mal formado) → texto propio, nunca el de DRF en inglés', async () => {
    mockFetch(
      jsonResponse(
        {
          success: false,
          error: {
            message: 'Error en la solicitud',
            status_code: 400,
            details: { contact: ['Must be a valid UUID.'] },
          },
        },
        400
      )
    )
    const w = mountModal({ contactUuid: 'no-uuid' })
    await flushPromises()
    const err = w.get('[data-test="wa-preview-error"]')
    expect(err.text()).toContain('No se ha podido cargar la simulación. Inténtalo de nuevo.')
    expect(w.text()).not.toContain('Must be a valid UUID')
    w.unmount()
  })

  it('hora de la burbuja con la «H» de la app y aclaración de datos actuales', async () => {
    mockFetch(jsonResponse(preview()))
    const w = mountModal()
    await flushPromises()
    expect(w.get('[data-test="wa-preview-bubble"]').text()).toMatch(/\d{2}:\d{2}H$/)
    expect(w.get('[data-test="wa-preview-current-data"]').text()).toBe(
      'Muestra cómo saldría hoy con los datos actuales de la actividad.'
    )
    w.unmount()
  })

  it('Escape en el documento cierra solo mientras está abierto; el foco vuelve al botón que lo abrió', async () => {
    mockFetch(jsonResponse(preview()))
    const Parent = defineComponent({
      components: { WhatsAppPreviewModal },
      setup() {
        const open = ref(false)
        const closes = ref(0)
        return { open, closes }
      },
      template: `
        <div>
          <button data-test="opener" @click="open = true">Simular</button>
          <WhatsAppPreviewModal
            :show="open"
            activity-uuid="A1"
            @close="open = false; closes++"
          />
        </div>
      `,
    })
    const w = mount(Parent, { global: { plugins: [i18n] }, attachTo: document.body })
    const opener = w.get('[data-test="opener"]').element as HTMLButtonElement
    opener.focus()
    await w.get('[data-test="opener"]').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(w.get('[data-test="wa-preview-close"]').element)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(w.find('[data-test="wa-preview"]').exists()).toBe(false)
    expect((w.vm as unknown as { closes: number }).closes).toBe(1)
    expect(document.activeElement).toBe(opener)

    // Cerrado: Escape ya no emite.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect((w.vm as unknown as { closes: number }).closes).toBe(1)
    w.unmount()
  })

  it('al desmontar quita el listener de Escape', async () => {
    mockFetch(jsonResponse(preview()))
    const remove = vi.spyOn(document, 'removeEventListener')
    const w = mountModal()
    await flushPromises()
    w.unmount()
    expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function))
    remove.mockRestore()
  })

  it('plantilla v2: pie bajo el cuerpo en gris y botones con su título real', async () => {
    mockFetch(
      jsonResponse(
        preview({
          footer: 'Giras Pro',
          buttons: [
            { type: 'quick_reply', title: 'Confirmar' },
            { type: 'url', title: 'Ver Day Sheet' },
          ],
        })
      )
    )
    const w = mountModal()
    await flushPromises()
    const footer = w.get('[data-test="wa-preview-template-footer"]')
    expect(footer.text()).toBe('Giras Pro')
    expect(footer.classes()).toEqual(expect.arrayContaining(['text-ink-2', 'text-[13px]']))
    expect(w.findAll('[data-test="wa-preview-button"]').map((b) => b.text())).toEqual([
      'Confirmar',
      'Ver Day Sheet',
    ])
    w.unmount()
  })

  it('sin pie (v1 o backend viejo) no pinta la línea', async () => {
    mockFetch(jsonResponse(preview({ footer: null })))
    const w = mountModal()
    await flushPromises()
    expect(w.find('[data-test="wa-preview-template-footer"]').exists()).toBe(false)
    w.unmount()
  })
})
