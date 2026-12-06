/**
 * Teléfono principal al importar contactos de Google (spec 2026-12-06, §4.2). Lo comparten
 * `ImportContactsModal` y `OnbCrewStep`.
 */
import type {
  GoogleContactItem,
  GoogleImportItem,
  GoogleImportResultItem,
} from '@/composables/useGoogleContactsImport'

type PhonesOf = Pick<GoogleContactItem, 'primary_phone' | 'phones'>

/** El contacto tiene más de un teléfono: el TM puede elegir cuál recibe los avisos. */
export function hasSeveralPhones(c: PhonesOf): boolean {
  return (c.phones?.length ?? 0) > 1
}

/**
 * Se puede elegir el principal al importar: varios teléfonos y aún no importado. Con
 * `contact_uuid` (ya importado, también sin vincular a la gira) el backend ignora `primary_phone`
 * (`primary_phone_ignored`): ni selector, ni aviso, ni `primary_phone` en el POST.
 */
export function canPickPrimaryPhone(c: PhonesOf & { contact_uuid?: string | null }): boolean {
  return hasSeveralPhones(c) && !c.contact_uuid
}

/** Principal preseleccionado: el que propone el backend (D4) o, si falta, el primero. */
export function defaultPrimaryPhone(c: PhonesOf): string {
  return c.primary_phone || c.phones?.[0]?.phone || ''
}

/**
 * Ítem del POST de importación: `primary_phone` solo si el contacto tiene varios teléfonos y no
 * está importado aún (`canPickPrimaryPhone`).
 */
export function googleImportItem(
  c: Pick<GoogleContactItem, 'resource_name' | 'primary_phone' | 'phones'> &
    Partial<Pick<GoogleContactItem, 'contact_uuid'>>,
  state: { roleUuid: string; primaryPhone?: string } | undefined
): GoogleImportItem {
  const item: GoogleImportItem = {
    resource_name: c.resource_name,
    role_uuid: state?.roleUuid || null,
  }
  if (canPickPrimaryPhone(c)) {
    const chosen = state?.primaryPhone || defaultPrimaryPhone(c)
    if (chosen) item.primary_phone = chosen
  }
  return item
}

/** Resultados en los que el backend no aplicó el teléfono elegido (contacto ya importado). */
export function countPrimaryPhoneIgnored(results: GoogleImportResultItem[]): number {
  return results.filter((r) => r.primary_phone_ignored === true).length
}
