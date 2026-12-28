/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_ANALYTICS_ID?: string;
  readonly VITE_SOUNDFONT_URL?: string;
  readonly VITE_WML_URL?: string;
}

interface Window {
  /** Google Tag Manager */
  dataLayer?: Record<string, unknown>[];
}
