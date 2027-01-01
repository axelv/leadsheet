interface ImportMetaEnv {
  /** OAuth 2.0 web client ID for Google Drive (see .env.example). */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** Cloud project number, for the Google Picker's setAppId (see .env.example). */
  readonly VITE_GOOGLE_APP_ID?: string;
  /** Browser API key restricted to the Google Picker API (see .env.example). */
  readonly VITE_GOOGLE_API_KEY?: string;
  /** Public Cloud Storage bucket with "my sounds", played by default (see .env.example and mysounds.ts). */
  readonly VITE_SAMPLES_BUCKET?: string;
}

/** The deployed commit and when it was built (see vite.config.ts); null in dev and local builds. */
declare const __VERSION__: { commit: string; url: string; built: string } | null;
