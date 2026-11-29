import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { useToursStore } from '@/stores/tours'
import { defaultTourZone } from '@/utils/timezones'
import CreateTourModal from './CreateTourModal.vue'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function mountModal(show = true) {
  return mount(CreateTourModal, { props: { show }, global: { plugins: [i18n] } })
}

describe('CreateTourModal', () => {
  it('cerrado no pinta el formulario', () => {
    expect(mountModal(false).find('[data-testid="tour-form"]').exists()).toBe(false)
  })

  it('crea la gira con la zona elegida, la activa y cierra', async () => {
    const posted: Record<string, unknown>[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (_input, init) => {
        if (init?.method === 'POST') {
          const body = JSON.parse(String(init.body))
          posted.push(body)
          return jsonResponse({ ...body, uuid: 'C', owner_email: 'x', status: 'draft' }, 201)
        }
        return jsonResponse({ count: 0, next: null, previous: null, results: [] })
      })
    )
    const w = mountModal()
    expect(w.text()).toContain('Crear Gira')
    expect(w.get('[data-testid="tour-form"]').attributes('data-layout')).toBe('modal')
    const select = w.get<HTMLSelectElement>('[data-testid="tour-form-timezone"]')
    expect(select.element.value).toBe(defaultTourZone())
    await select.setValue('Europe/Lisbon')
    await w.get('#tour-form-name').setValue('Gira C')
    await w.get('#tour-form-artist').setValue('Abc')
    await w.get('[data-testid="tour-form-start-city"]').setValue('Lisboa')
    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
    expect(posted).toHaveLength(1)
    expect(posted[0].timezone).toBe('Europe/Lisbon')
    expect(posted[0].start_city).toBe('Lisboa')
    const store = useToursStore()
    expect(store.tours.map((t) => t.uuid)).toEqual(['C'])
    expect(store.activeTour?.uuid).toBe('C')
    expect(w.emitted('created')).toHaveLength(1)
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('«Cancelar» y la X emiten close sin crear nada', async () => {
    const fn = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fn)
    const w = mountModal()
    await w.findAll('button').find((b) => b.text() === 'Cancelar')!.trigger('click')
    await w.get('[data-testid="create-tour-close"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(2)
    expect(fn).not.toHaveBeenCalled()
  })

  it('error del alta: mensaje visible y el modal sigue abierto', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse({}, 500))
    )
    const w = mountModal()
    await w.get('#tour-form-name').setValue('Gira C')
    await w.get('#tour-form-artist').setValue('Abc')
    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="tour-form-error"]').exists()).toBe(true)
    expect(w.emitted('close')).toBeUndefined()
  })
})

describe('CreateTourModal: cartel opcional', () => {
  function routeFetch(patchStatus: number) {
    const calls: { method: string; body: unknown }[] = []
    const fn = vi.fn<typeof fetch>(async (_input, init) => {
      const method = init?.method ?? 'GET'
      if (method === 'POST') {
        const body = JSON.parse(String(init!.body))
        calls.push({ method, body })
        return jsonResponse({ ...body, uuid: 'C', owner_email: 'x', status: 'draft' }, 201)
      }
      if (method === 'PATCH') {
        calls.push({ method, body: init!.body })
        return patchStatus === 200
          ? jsonResponse({ uuid: 'C', name: 'Gira C', poster_image: 'http://api.test/media/c.png' })
          : jsonResponse({}, patchStatus)
      }
      return jsonResponse({ count: 0, next: null, previous: null, results: [] })
    })
    vi.stubGlobal('fetch', fn)
    return calls
  }

  async function fillAndPickPoster(w: ReturnType<typeof mountModal>, file?: File) {
    await w.get('#tour-form-name').setValue('Gira C')
    await w.get('#tour-form-artist').setValue('Abc')
    if (file) {
      const input = w.get<HTMLInputElement>('[data-testid="tour-poster-input"]')
      Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
      await input.trigger('change')
    }
    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
  }

  it('alta sin cartel: un POST, sin PATCH', async () => {
    const calls = routeFetch(200)
    const w = mountModal()
    expect(w.find('[data-testid="tour-poster-recommended"]').exists()).toBe(true)
    await fillAndPickPoster(w)
    expect(calls.map((c) => c.method)).toEqual(['POST'])
    expect(w.emitted('created')![0][1]).toBe(false)
  })

  it('alta con cartel: POST y luego PATCH multipart con el archivo', async () => {
    const calls = routeFetch(200)
    const w = mountModal()
    await fillAndPickPoster(w, new File(['x'], 'c.png', { type: 'image/png' }))
    expect(calls.map((c) => c.method)).toEqual(['POST', 'PATCH'])
    const form = calls[1].body as FormData
    expect(form).toBeInstanceOf(FormData)
    expect((form.get('poster_image') as File).name).toBe('c.png')
    expect(w.emitted('created')![0][1]).toBe(false)
    expect(w.emitted('close')).toHaveLength(1)
    expect(useToursStore().activeTour?.uuid).toBe('C')
  })

  it('cartel no válido: error en el navegador y sin PATCH', async () => {
    const calls = routeFetch(200)
    const w = mountModal()
    await fillAndPickPoster(w, new File(['x'], 'c.webp', { type: 'image/webp' }))
    expect(calls.map((c) => c.method)).toEqual(['POST'])
  })

  it('la subida falla tras crear: gira creada y activa, modal cerrado, aviso y sin duplicar', async () => {
    const calls = routeFetch(500)
    const w = mountModal()
    await fillAndPickPoster(w, new File(['x'], 'c.jpg', { type: 'image/jpeg' }))
    expect(calls.map((c) => c.method)).toEqual(['POST', 'PATCH'])
    const store = useToursStore()
    expect(store.tours.map((t) => t.uuid)).toEqual(['C'])
    expect(store.activeTour?.uuid).toBe('C')
    expect(w.emitted('created')![0][1]).toBe(true)
    expect(w.emitted('close')).toHaveLength(1)
  })
})
