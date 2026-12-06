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

/** Principal preseleccionado: el que propone el backend (D4) o, si falta, el primero. */
export function defaultPrimaryPhone(c: PhonesOf): string {
  return c.primary_phone || c.phones?.[0]?.phone || ''
}

/** Ítem del POST de importación: `primary_phone` solo si el contacto tiene varios teléfonos. */
export function googleImportItem(
  c: Pick<GoogleContactItem, 'resource_name' | 'primary_phone' | 'phones'>,
  state: { roleUuid: string; primaryPhone?: string } | undefined
): GoogleImportItem {
  const item: GoogleImportItem = {
    resource_name: c.resource_name,
    role_uuid: state?.roleUuid || null,
  }
  if (hasSeveralPhones(c)) {
    const chosen = state?.primaryPhone || defaultPrimaryPhone(c)
    if (chosen) item.primary_phone = chosen
  }
  return item
}

/** Resultados en los que el backend no aplicó el teléfono elegido (contacto ya importado). */
export function countPrimaryPhoneIgnored(results: GoogleImportResultItem[]): number {
  return results.filter((r) => r.primary_phone_ignored === true).length
}
