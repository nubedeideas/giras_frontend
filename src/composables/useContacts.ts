import { apiClient, buildQuery } from '@/utils/apiClient'
import type { Contact, Paginated } from '@/types'

/** POST /api/contacts/bulk-add-to-tour/ → resultado del alta en bloque. */
export interface BulkAddToTourResult {
  /** Relaciones `ContactTourRelation` nuevas. */
  linked: number
  /** Contactos que ya estaban en esa gira (no se modifican). */
  already_linked: number
  /** Contactos que han entrado nuevos en el Equipo de la gira (grupo por defecto). */
  added_to_team: number
  /** La gira tiene un grupo por defecto propio y no borrado. Se informa aunque no se pida. */
  team_available: boolean
}

export const UNLINKED_PAGE_SIZE = 50

export function useContacts() {
  function listContacts(params: Record<string, string> = {}): Promise<Contact[]> {
    const qs = new URLSearchParams({ page_size: '100', ...params }).toString()
    return apiClient.getAll<Contact>(`/contacts/?${qs}`, { fallback: 'Error al cargar contactos' })
  }

  function getContact(uuid: string): Promise<Contact> {
    return apiClient.get<Contact>(`/contacts/${uuid}/`, { fallback: 'Error al cargar contacto' })
  }

  function createContact(payload: Partial<Contact>): Promise<Contact> {
    return apiClient.post<Contact>('/contacts/', payload, { fallback: 'Error al crear contacto' })
  }

  function updateContact(uuid: string, payload: Partial<Contact>): Promise<Contact> {
    return apiClient.patch<Contact>(`/contacts/${uuid}/`, payload, {
      fallback: 'Error al actualizar contacto',
      allFieldErrors: true,
    })
  }

  // POST /api/contacts/{uuid}/set-primary-phone/ {phone} → 200 Contact (detalle con
  // `phone_options`). Intercambia el principal: el anterior pasa a ser un teléfono extra.
  // 400 `phone_not_found` | `invalid_phone` (en `details`); 404 si no es tuyo o está borrado.
  function setPrimaryPhone(uuid: string, phone: string): Promise<Contact> {
    return apiClient.post<Contact>(
      `/contacts/${uuid}/set-primary-phone/`,
      { phone },
      { fallback: 'Error al cambiar el teléfono principal' }
    )
  }

  function deleteContact(uuid: string): Promise<void> {
    return apiClient.delete(`/contacts/${uuid}/`, { fallback: 'Error al eliminar contacto' })
  }

  // GET /api/contacts/?no_tour=1 → Paginated<ContactList>: contactos propios confirmados que no
  // están en ninguna gira viva. Una página cada vez (puede ser toda la agenda de Google).
  function listUnlinkedContacts(params: {
    page: number
    pageSize?: number
    search?: string
  }): Promise<Paginated<Contact>> {
    const qs = buildQuery({
      no_tour: 1,
      page: params.page,
      page_size: params.pageSize ?? UNLINKED_PAGE_SIZE,
      search: params.search?.trim(),
    })
    return apiClient.get<Paginated<Contact>>(`/contacts/?${qs}`, {
      fallback: 'Error al cargar los contactos sin gira',
    })
  }

  // POST /api/contacts/bulk-add-to-tour/ con {tour_uuid, contact_uuids (1..100), add_to_team}.
  // Todo o nada: si algún contacto no es válido, 400 con `details.missing` y no se escribe nada.
  function bulkAddToTour(
    tourUuid: string,
    contactUuids: string[],
    opts: { addToTeam: boolean }
  ): Promise<BulkAddToTourResult> {
    return apiClient.post<BulkAddToTourResult>(
      '/contacts/bulk-add-to-tour/',
      { tour_uuid: tourUuid, contact_uuids: contactUuids, add_to_team: opts.addToTeam },
      { fallback: 'Error al añadir los contactos a la gira' }
    )
  }

  // Contacts are global by default (not tied to any tour) until explicitly
  // linked — this is that link. Needed after creating/confirming a contact
  // while a tour is active, or it silently won't show up in that tour's
  // filtered list (GET /api/contacts/?tour=<uuid>).
  // POST /api/contacts/{uuid}/add_to_tour/ → {message, created, added_to_team}. `add_to_team` se
  // omite (default true: si quien llama es admin, el contacto entra en el Equipo de la gira).
  // El contacto tiene que estar confirmado: con Google, el PATCH `is_confirmed` va antes.
  // Los contactos sin gira (pestaña «Sin gira») se añaden en bloque con `bulkAddToTour`.
  async function addToTour(
    uuid: string,
    tourUuid: string,
    opts: { roleUuid?: string } = {}
  ): Promise<void> {
    const body: { tour_uuid: string; role_uuid?: string } = { tour_uuid: tourUuid }
    if (opts.roleUuid) body.role_uuid = opts.roleUuid
    await apiClient.post(`/contacts/${uuid}/add_to_tour/`, body, {
      fallback: 'Error al asociar el contacto con la gira',
    })
  }

  return {
    listContacts,
    listUnlinkedContacts,
    getContact,
    createContact,
    updateContact,
    setPrimaryPhone,
    deleteContact,
    addToTour,
    bulkAddToTour,
  }
}
