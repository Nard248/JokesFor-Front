// Type-only imports: the @firebase/* SDK (~100 kB) is fetched with a dynamic
// import inside initAnalytics(), i.e. only after an adult user consents, so it
// is never part of the boot bundle (PERF-001).
import type { FirebaseApp } from '@firebase/app'
import type { Analytics } from '@firebase/analytics'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
}

// Module-level memos — nothing runs (or downloads) at import time.
let appMemo: FirebaseApp | undefined
let analyticsMemo: Promise<Analytics | null> | undefined

/** Lazily load the SDK and initialise the Firebase app (at most once). */
async function getFirebaseApp(): Promise<FirebaseApp> {
  if (!appMemo) {
    const { initializeApp } = await import('@firebase/app')
    appMemo = initializeApp(firebaseConfig)
  }
  return appMemo
}

async function loadAnalytics(): Promise<Analytics | null> {
  const { getAnalytics, isSupported } = await import('@firebase/analytics')
  if (!(await isSupported())) return null
  return getAnalytics(await getFirebaseApp())
}

/**
 * Idempotent analytics init — call after the user gives consent (and only
 * then). Returns the Analytics instance or null if unsupported / no
 * measurementId. Subsequent calls return the same in-flight/resolved promise.
 */
export function initAnalytics(): Promise<Analytics | null> {
  if (analyticsMemo !== undefined) return analyticsMemo

  if (!firebaseConfig.measurementId) {
    analyticsMemo = Promise.resolve(null)
    return analyticsMemo
  }

  analyticsMemo = loadAnalytics()
  return analyticsMemo
}

/** True once initAnalytics() has been called (regardless of outcome). */
export function isAnalyticsInitialized(): boolean {
  return analyticsMemo !== undefined
}
