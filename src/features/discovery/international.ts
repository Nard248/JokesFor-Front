import { createContext, useContext } from 'react'
import type { DiscoveryCatalog } from './api'

/**
 * English-only MVP switch (owner decision 2026-12-03, D-02). Language, country
 * and culture discovery is shown only when the server's catalogue offers more
 * than one language, so international is re-enabled by the API setting alone.
 *
 * The default is `true` so components rendered without the root boundary
 * (route previews, unit tests) keep their full behaviour; the app always mounts
 * `ContentSelectionBoundary`, which provides the real value.
 */
export const InternationalContext = createContext<boolean>(true)

export function useInternational(): boolean {
  return useContext(InternationalContext)
}

/** Fails closed: a missing, loading or failed catalogue means English only. */
export function internationalFromCatalog(catalog: Pick<DiscoveryCatalog, 'languages'> | null | undefined): boolean {
  return (catalog?.languages?.length ?? 0) > 1
}
