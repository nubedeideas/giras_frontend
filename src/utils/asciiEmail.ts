// Validación de email en cliente para el login por enlace o código. Solo UX: el backend rechaza con
// 400 cualquier email con caracteres no ASCII (la DB no distingue acentos) y es quien da la
// seguridad. Sin imports: lo usa una vista pública.

/** Parte local y dominio en ASCII imprimible sin espacios ni `@` extra; TLD de 2+ letras. */
const ASCII_EMAIL = /^[\x21-\x3f\x41-\x7e]+@[\x21-\x3f\x41-\x7e]+\.[A-Za-z]{2,}$/

/** `true` si el email (sin espacios en los extremos) es ASCII imprimible con forma `a@b.tld`. */
export function isAsciiEmail(value: string): boolean {
  return ASCII_EMAIL.test(value.trim())
}
