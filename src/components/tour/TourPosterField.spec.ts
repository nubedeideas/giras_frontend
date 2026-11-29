import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse, mockFetch } from '@/test/http'
import TourPosterField from './TourPosterField.vue'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function mountField(posterUrl: string | null = null) {
  return mount(TourPosterField, {
    props: { tourUuid: 'T1', posterUrl },
    global: { plugins: [i18n] },
  })
}

async function choose(w: ReturnType<typeof mountField>, file: File) {
  const input = w.get<HTMLInputElement>('[data-testid="tour-poster-input"]')
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
  await input.trigger('change')
  await flushPromises()
}

describe('TourPosterField', () => {
  it('subir manda FormData con poster_image y emite la URL', async () => {
    const fn = mockFetch(jsonResponse({ uuid: 'T1', poster_image: 'http://api.test/media/p.png' }))
    const w = mountField()
    expect(w.text()).toContain('Sin cartel')
    expect(w.get('[data-testid="tour-poster-recommended"]').text()).toBe(
      'Recomendado: JPEG o PNG, 1200 × 628 px como mínimo (proporción 1,91:1), menos de 5 MB. Es la imagen que recibe el equipo en el WhatsApp de bienvenida.'
    )
    await choose(w, new File(['x'], 'p.png', { type: 'image/png' }))
    const [url, init] = fn.mock.calls[0]
    expect(String(url)).toBe('http://api.test/api/tours/T1/')
    expect(init?.method).toBe('PATCH')
    expect(init?.body).toBeInstanceOf(FormData)
    expect((init?.body as FormData).get('poster_image')).toBeInstanceOf(File)
    expect(w.emitted('changed')).toEqual([['http://api.test/media/p.png']])
    expect(w.get('[data-testid="tour-poster-img"]').attributes('src')).toBe(
      'http://api.test/media/p.png'
    )
  })

  it('más de 5 MB: sin petición y con error', async () => {
    const fn = mockFetch()
    const w = mountField()
    const big = new File(['x'], 'p.jpg', { type: 'image/jpeg' })
    Object.defineProperty(big, 'size', { value: 5 * 1024 * 1024 + 1 })
    await choose(w, big)
    expect(fn).not.toHaveBeenCalled()
    expect(w.text()).toContain('El cartel no puede pasar de 5 MB')
  })

  it('400 del backend: mensaje traducido', async () => {
    mockFetch(jsonResponse({ poster_image: ['Formato no permitido'] }, 400))
    const w = mountField()
    await choose(w, new File(['x'], 'p.png', { type: 'image/png' }))
    expect(w.text()).toContain('No se ha podido subir el cartel')
    expect(w.emitted('changed')).toBeUndefined()
  })

  it('«Quitar» manda {poster_image: null}', async () => {
    const fn = mockFetch(jsonResponse({ uuid: 'T1', poster_image: null }))
    const w = mountField('http://api.test/media/p.png')
    await w.get('[data-testid="tour-poster-remove"]').trigger('click')
    await flushPromises()
    expect(JSON.parse(String(fn.mock.calls[0][1]!.body))).toEqual({ poster_image: null })
    expect(w.emitted('changed')).toEqual([[null]])
    expect(w.text()).toContain('Sin cartel')
  })
})

describe('TourPosterField: errores de «Quitar»', () => {
  it('sin mensaje del backend usa la clave i18n (ES y EN)', async () => {
    mockFetch(jsonResponse({}, 500), jsonResponse({}, 500))
    const w = mountField('http://api.test/media/p.png')
    await w.get('[data-testid="tour-poster-remove"]').trigger('click')
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toBe('No se ha podido quitar el cartel')

    i18n.global.locale.value = 'en'
    await w.get('[data-testid="tour-poster-remove"]').trigger('click')
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toBe("Couldn't remove the poster")
  })

  it('con mensaje del backend lo muestra', async () => {
    mockFetch(jsonResponse({ error: 'La gira está archivada' }, 400))
    const w = mountField('http://api.test/media/p.png')
    await w.get('[data-testid="tour-poster-remove"]').trigger('click')
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toBe('La gira está archivada')
  })
})

describe('TourPosterField sin gira (alta)', () => {
  it('guarda el archivo en local: emite fileSelected y no hace peticiones', async () => {
    const fn = mockFetch()
    const w = mount(TourPosterField, { global: { plugins: [i18n] } })
    expect(w.text()).toContain('(opcional)')
    const file = new File(['x'], 'p.png', { type: 'image/png' })
    await choose(w as never, file)
    expect(fn).not.toHaveBeenCalled()
    expect(w.emitted('fileSelected')).toEqual([[file]])
  })

  it('tipo no válido: error y sin emitir', async () => {
    mockFetch()
    const w = mount(TourPosterField, { global: { plugins: [i18n] } })
    await choose(w as never, new File(['x'], 'p.gif', { type: 'image/gif' }))
    expect(w.text()).toContain('El cartel tiene que ser JPEG o PNG')
    expect(w.emitted('fileSelected')).toBeUndefined()
  })
})
