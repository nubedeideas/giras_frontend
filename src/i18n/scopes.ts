// Bloques de textos (spec 2026-12-14-landing-ligera-separar-app.md §4.2). Cada idioma está partido
// por namespace de primer nivel en tres archivos, para que las páginas públicas no descarguen los
// textos de la app:
// - `public` (es.public.ts / en.public.ts): landing, landing de TM, 404, aviso de cookies y login.
//   El español va estático en el chunk de entrada.
// - `pages` (es.pages.ts / en.pages.ts): soporte, términos, privacidad y blog.
// - `app` (es.app.ts / en.app.ts): todo lo demás.
// Las rutas declaran qué bloques necesitan en `meta.messages`; sin declararlo cargan `app`.

export type Locale = 'es' | 'en'

export type MessageScope = 'public' | 'pages' | 'app'

export const LOCALES: readonly Locale[] = ['es', 'en']

export const MESSAGE_SCOPES: readonly MessageScope[] = ['public', 'pages', 'app']

/** Claves de primer nivel de `public` (las planas del login incluidas). */
export const PUBLIC_NAMESPACES: readonly string[] = [
  'loginTagline',
  'continueGoogle',
  'or',
  'loginNote',
  'terms',
  'auth',
  'consent',
  'landing',
  'tmLanding',
  'notFound',
]

/** Claves de primer nivel de `pages`. */
export const PAGES_NAMESPACES: readonly string[] = ['privacy', 'termsPage', 'support', 'blog']
