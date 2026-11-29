import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { defaultTourZone } from '@/utils/timezones'
import OnbTourStep from './OnbTourStep.vue'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('OnbTourStep: zona horaria (F0 §4.3)', () => {
  it('propone la zona por defecto y la manda al crear la gira', async () => {
    const bodies: Record<string, unknown>[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        if (String(input).endsWith('/tours/') && init?.method === 'POST') {
          const body = JSON.parse(String(init.body))
          bodies.push(body)
          return jsonResponse({ uuid: 'T9', owner_email: 'x', ...body }, 201)
        }
        return jsonResponse({}, 404)
      })
    )
    const w = mount(OnbTourStep, { global: { plugins: [i18n] } })
    const select = w.get<HTMLSelectElement>('[data-testid="onb-tour-timezone"]')
    expect(select.element.value).toBe(defaultTourZone())
    expect(w.text()).toContain(i18n.global.t('onboarding.tour.timezoneHelp'))

    await select.setValue('America/Santiago')
    // Sin Spotify: el formulario solo necesita nombre, artista y fechas.
    const vm = w.vm as unknown as { $: { setupState: Record<string, unknown> } }
    Object.assign(vm.$.setupState.form as object, {
      name: 'Gira',
      artist_name: 'Artista',
      start_date: '2026-12-01',
      end_date: '2026-12-20',
    })
    await flushPromises()
    const buttons = w.findAll('button')
    await buttons[buttons.length - 1].trigger('click')
    await flushPromises()
    expect(bodies).toHaveLength(1)
    expect(bodies[0].timezone).toBe('America/Santiago')
    expect(w.emitted('next')).toHaveLength(1)
  })
})

// ─── F1: seguidores del artista ──────────────────────────────────────────────

const SHAKIRA = {
  id: 308,
  name: 'Shakira',
  external_urls: { chartmetric: 'https://app.chartmetric.com/artist/308' },
  images: [{ url: 'https://img.test/s.jpg' }],
  followers: { total: 0 },
  genres: ['pop', 'latin pop', 'latin rock'],
}

type Setup = Record<string, unknown> & {
  form: Record<string, string>
  selectArtist: (a: unknown) => void
  artists: unknown[]
  spotifyUnavailable: boolean
  manualArtistInput: string
  confirmManualArtist: () => void
}

function setupOf(w: ReturnType<typeof mount>) {
  return (w.vm as unknown as { $: { setupState: Setup } }).$.setupState
}

/** fetch por URL: detalle del artista (resoluble a mano) y alta de la gira. */
function routeFetch(detail: () => Promise<Response>) {
  const bodies: Record<string, unknown>[] = []
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    if (url.includes('/tours/artist_details/')) return detail()
    if (url.endsWith('/tours/') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body))
      bodies.push(body)
      return jsonResponse({ uuid: 'T9', owner_email: 'x', ...body }, 201)
    }
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return { fn, bodies }
}

async function fillAndSubmit(w: ReturnType<typeof mount>) {
  Object.assign(setupOf(w).form, {
    start_date: '2026-12-01',
    end_date: '2026-12-20',
    start_city: 'Madrid',
    end_city: 'Bilbao',
  })
  await flushPromises()
  const buttons = w.findAll('button')
  await buttons[buttons.length - 1].trigger('click')
  await flushPromises()
}

describe('OnbTourStep: seguidores del artista (F1)', () => {
  it('Chartmetric: carga, pinta los seguidores y el POST los lleva con el id como texto', async () => {
    let resolve: (r: Response) => void = () => {}
    const { bodies } = routeFetch(() => new Promise<Response>((r) => (resolve = r)))
    const w = mount(OnbTourStep, { global: { plugins: [i18n] } })
    setupOf(w).selectArtist(SHAKIRA)
    await flushPromises()
    const box = () => w.get('[data-testid="onb-artist-followers"]').text()
    expect(box()).toContain('Cargando seguidores…')
    expect(w.text()).not.toContain('Artista manual')

    resolve(
      jsonResponse({
        ...SHAKIRA,
        id: '308',
        followers: { total: 47301720 },
        provider: 'chartmetric',
      })
    )
    await flushPromises()
    expect(box()).toContain('47,3 M seguidores en Spotify')

    await fillAndSubmit(w)
    expect(bodies).toHaveLength(1)
    expect(bodies[0].spotify_artist_id).toBe('308')
    expect(bodies[0].spotify_followers).toBe(47301720)
    expect('spotify_artist_url' in bodies[0]).toBe(false)
    expect(bodies[0].start_city).toBe('Madrid')
    expect(bodies[0].end_city).toBe('Bilbao')
    expect((bodies[0].settings as Record<string, unknown>).start_city).toBeUndefined()
    expect((bodies[0].settings as Record<string, unknown>).end_city).toBeUndefined()
  })

  it('detalle 502: «Sin datos de seguidores» y la gira se crea sin seguidores', async () => {
    const { bodies } = routeFetch(async () => jsonResponse({ error: 'x' }, 502))
    const w = mount(OnbTourStep, { global: { plugins: [i18n] } })
    setupOf(w).selectArtist(SHAKIRA)
    await flushPromises()
    expect(w.get('[data-testid="onb-artist-followers"]').text()).toContain(
      'Sin datos de seguidores'
    )
    await fillAndSubmit(w)
    expect(bodies).toHaveLength(1)
    expect('spotify_followers' in bodies[0]).toBe(false)
    expect(w.emitted('next')).toHaveLength(1)
  })

  it('modo manual: «Artista manual» y ninguna llamada al detalle', async () => {
    const { fn } = routeFetch(async () => jsonResponse({}, 500))
    const w = mount(OnbTourStep, { global: { plugins: [i18n] } })
    const s = setupOf(w)
    s.spotifyUnavailable = true
    s.manualArtistInput = 'Grupo Local'
    s.confirmManualArtist()
    await flushPromises()
    expect(w.get('[data-testid="onb-artist-followers"]').text()).toContain('Artista manual')
    expect(fn.mock.calls.some(([u]) => String(u).includes('artist_details'))).toBe(false)
  })

  it('la lista de resultados no enseña «0»: géneros en su lugar', async () => {
    routeFetch(async () => jsonResponse({}, 500))
    const w = mount(OnbTourStep, { global: { plugins: [i18n] } })
    setupOf(w).artists = [SHAKIRA]
    await flushPromises()
    const card = w.findAll('button').find((b) => b.text().includes('Shakira'))!
    expect(card.text()).not.toMatch(/\b0\b/)
    expect(card.text()).toContain('pop · latin pop')
  })
})

describe('OnbTourStep: cartel opcional', () => {
  it('si la subida falla tras crear: aviso, sin salir y «Continuar» no duplica la gira', async () => {
    const methods: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const method = init?.method ?? 'GET'
        if (String(input).endsWith('/tours/') && method === 'POST') {
          methods.push(method)
          const body = JSON.parse(String(init!.body))
          return jsonResponse({ uuid: 'T9', owner_email: 'x', ...body }, 201)
        }
        if (method === 'PATCH') {
          methods.push(method)
          return jsonResponse({}, 500)
        }
        return jsonResponse({}, 404)
      })
    )
    const w = mount(OnbTourStep, { global: { plugins: [i18n] } })
    Object.assign(setupOf(w).form, {
      name: 'Gira',
      artist_name: 'Artista',
      start_date: '2026-12-01',
      end_date: '2026-12-20',
    })
    const input = w.get<HTMLInputElement>('[data-testid="tour-poster-input"]')
    Object.defineProperty(input.element, 'files', {
      value: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })],
      configurable: true,
    })
    await input.trigger('change')
    const submit = () => {
      const buttons = w.findAll('button')
      return buttons[buttons.length - 1].trigger('click')
    }
    await submit()
    await flushPromises()
    expect(methods).toEqual(['POST', 'PATCH'])
    expect(w.get('[data-testid="onb-poster-warning"]').text()).toContain('Puedes subirlo desde Mi Gira')
    expect(w.emitted('next')).toBeUndefined()

    await submit()
    await flushPromises()
    expect(methods).toEqual(['POST', 'PATCH'])
    expect(w.emitted('next')).toHaveLength(1)
  })
})
