import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError, apiClient, apiErrorMessage, errorLines } from './apiClient'
import { callAt, jsonResponse, mockFetch } from '@/test/http'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'old-access')
  localStorage.setItem('gs_refresh_token', 'old-refresh')
  setActivePinia(createPinia())
})

describe('apiClient', () => {
  it('keepalive: llega a fetch con sesión y sin ella, también al reintentar tras 401', async () => {
    const fetchMock = mockFetch(
      jsonResponse({ detail: 'Token expirado' }, 401),
      jsonResponse({ access_token: 'new-access', refresh_token: 'new-refresh' }),
      jsonResponse({ status: 'pending' }),
      jsonResponse({ ok: true })
    )

    await apiClient.post('/tm-actions/a1/presence/', { state: 'closed' }, { keepalive: true })
    await apiClient.post('/public/', undefined, { auth: false, keepalive: true })

    expect(callAt(fetchMock, 0).init.keepalive).toBe(true)
    expect(callAt(fetchMock, 2).init.keepalive).toBe(true)
    expect(callAt(fetchMock, 2).headers.Authorization).toBe('Bearer new-access')
    expect(callAt(fetchMock, 3).init.keepalive).toBe(true)
  })

  it('sin keepalive no lo añade a la petición', async () => {
    const fetchMock = mockFetch(jsonResponse({ ok: true }))
    await apiClient.get('/tours/')
    expect('keepalive' in callAt(fetchMock, 0).init).toBe(false)
  })

  it('en un 401 refresca el token y reintenta una vez con el nuevo', async () => {
    const fetchMock = mockFetch(
      jsonResponse({ detail: 'Token expirado' }, 401),
      jsonResponse({ access_token: 'new-access', refresh_token: 'new-refresh' }),
      jsonResponse({ uuid: 't1', name: 'Gira' })
    )

    const data = await apiClient.get<{ uuid: string }>('/tours/t1/')

    expect(data).toEqual({ uuid: 't1', name: 'Gira' })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(callAt(fetchMock, 0).url).toBe('http://api.test/api/tours/t1/')
    expect(callAt(fetchMock, 0).headers.Authorization).toBe('Bearer old-access')
    expect(callAt(fetchMock, 1).url).toBe('http://api.test/api/auth/refresh/')
    expect(callAt(fetchMock, 2).headers.Authorization).toBe('Bearer new-access')
    expect(localStorage.getItem('gs_refresh_token')).toBe('new-refresh')
  })

  it('convierte el error envuelto del backend en un ApiError con el mensaje del campo', async () => {
    mockFetch(
      jsonResponse(
        {
          success: false,
          error: {
            message: 'Error en la solicitud',
            status_code: 400,
            details: { end_date: ['La fecha de fin debe ser posterior a la de inicio.'] },
          },
        },
        400
      )
    )

    const err = await apiClient
      .post('/tours/', { name: 'X' }, { fallback: 'Error al crear gira' })
      .catch((e: unknown) => e)

    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(400)
    expect((err as ApiError).message).toBe('La fecha de fin debe ser posterior a la de inicio.')
    expect((err as ApiError).fieldErrors).toEqual({
      end_date: ['La fecha de fin debe ser posterior a la de inicio.'],
    })
  })

  it('getAll corta si next se repite', async () => {
    const page = { count: 2, next: 'http://api.test/api/x/?page=2', previous: null, results: [1] }
    const fetchMock = mockFetch(jsonResponse(page), jsonResponse(page), jsonResponse(page))
    expect(await apiClient.getAll<number>('/x/?page=2')).toEqual([1])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('solo convierte en error de red los TypeError de fetch', async () => {
    const fetchMock = mockFetch()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const net = await apiClient.get('/x/').catch((e: unknown) => e)
    expect((net as ApiError).status).toBe(0)

    fetchMock.mockRejectedValueOnce(new RangeError('bug'))
    await expect(apiClient.get('/x/')).rejects.toBeInstanceOf(RangeError)
  })

  it('envía FormData sin Content-Type JSON y sin serializar', async () => {
    const fetchMock = mockFetch(jsonResponse({ uuid: 'd1' }, 201))
    const form = new FormData()
    form.append('description', 'Rider')

    await apiClient.post('/tours/t1/documents/', form)

    const { init, headers } = callAt(fetchMock, 0)
    expect(init.body).toBe(form)
    expect(headers['Content-Type']).toBeUndefined()
  })
})

describe('apiErrorMessage', () => {
  it('en el formato plano prefiere error a detail', () => {
    const data = { error: 'La notificación ya se ha enviado.', detail: 'Invalid state transition' }
    expect(apiErrorMessage(400, data, { fallback: 'Error al programar' })).toBe(
      'La notificación ya se ha enviado.'
    )
  })

  it('usa detail del formato plano de DRF', () => {
    expect(apiErrorMessage(400, { detail: 'La gira ya está archivada.' })).toBe(
      'La gira ya está archivada.'
    )
  })

  it('une todos los errores de campo si se pide', () => {
    const data = { phone: ['Formato inválido.'], non_field_errors: ['Contacto duplicado.'] }
    expect(apiErrorMessage(400, data, { allFieldErrors: true })).toBe(
      'phone: Formato inválido.\nContacto duplicado.'
    )
  })

  it('sustituye los mensajes genéricos de DRF por los propios en tuteo', () => {
    const forbidden = {
      success: false,
      error: { message: 'Usted no tiene permiso para realizar esta acción.', status_code: 403 },
    }
    expect(apiErrorMessage(403, forbidden)).toBe('No tienes permiso para realizar esta acción.')
    expect(apiErrorMessage(403, forbidden, { fallback: 'Error al cargar gira' })).toBe(
      'No tienes permiso para realizar esta acción.'
    )
    expect(apiErrorMessage(404, { detail: 'No encontrado.' }, { fallback: 'Error al cargar' })).toBe(
      'No se ha encontrado el recurso.'
    )
    expect(apiErrorMessage(429, { detail: 'Solicitud fue regulada (throttled).' })).toBe(
      'Demasiadas solicitudes. Inténtalo de nuevo en unos minutos.'
    )
    expect(apiErrorMessage(500, '<html>', { fallback: 'Error al cargar giras' })).toBe(
      'Error al cargar giras'
    )
  })
})

describe('errorLines con details.code', () => {
  it('no pinta la lista de códigos como una línea para el usuario', () => {
    const data = {
      success: false,
      error: {
        message: 'No se puede editar',
        status_code: 400,
        details: { code: ['notification_locked'], title: ['Demasiado largo'] },
      },
    }
    const lines = errorLines(data)
    expect(lines.some((l) => l.includes('notification_locked'))).toBe(false)
    expect(lines).toContain('title: Demasiado largo')
  })
})

describe('carga perezosa de la store de sesión (landing ligera, F1)', () => {
  // Módulos en frío y factoría nueva en cada caso: el flag dice si ese cliente evaluó la store.
  const storeLoaded = { value: false }

  beforeEach(() => {
    vi.resetModules()
    storeLoaded.value = false
    vi.doMock('@/stores/auth', async (importOriginal) => {
      storeLoaded.value = true
      return importOriginal()
    })
  })

  afterEach(() => {
    vi.doUnmock('@/stores/auth')
  })

  it('auth: false (planes y leads de la landing) no carga la store', async () => {
    const fetchMock = mockFetch(jsonResponse([{ code: 'starter' }]))
    const { apiClient: fresh } = await import('./apiClient')
    await fresh.get('/subscriptions/plans/', { auth: false })
    expect(callAt(fetchMock, 0).headers.Authorization).toBeUndefined()
    expect(storeLoaded.value).toBe(false)
  })

  it('auth: true carga la store y manda el token guardado', async () => {
    const fetchMock = mockFetch(jsonResponse({ uuid: 't1' }))
    const { apiClient: fresh } = await import('./apiClient')
    expect(storeLoaded.value).toBe(false)
    await fresh.get('/tours/t1/')
    expect(storeLoaded.value).toBe(true)
    expect(callAt(fetchMock, 0).headers.Authorization).toBe('Bearer old-access')
  })
})

describe('sin conexión (PWA)', () => {
  function goOffline() {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  }

  it('un POST offline lanza ApiError con estado 0 sin llamar a fetch', async () => {
    goOffline()
    const fetchMock = mockFetch(jsonResponse({ ok: true }))
    const err = await apiClient.post('/notices/n1/send/', {}).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(0)
    expect((err as ApiError).message).toBe(apiErrorMessage(0, null))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('PATCH y DELETE offline tampoco salen', async () => {
    goOffline()
    const fetchMock = mockFetch(jsonResponse({ ok: true }))
    await expect(apiClient.patch('/tours/t1/', { name: 'x' })).rejects.toBeInstanceOf(ApiError)
    await expect(apiClient.delete('/tours/t1/')).rejects.toBeInstanceOf(ApiError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('un GET offline sí llama a fetch', async () => {
    goOffline()
    const fetchMock = mockFetch(jsonResponse({ ok: true }))
    await apiClient.get('/tours/')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
