/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" serves the sign-up API from the in-memory mock (src/api/signup/mock.ts); development builds only. */
  readonly VITE_SIGNUP_MOCK?: string
}
