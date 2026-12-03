/**
 * Product feature switches (client-side, compile-time).
 *
 * readerCollections — reader Collections, the auto "Favorites" collection and
 * the Favorites page (decision D-05, 2026-12-03: one verb "Save", one store
 * `SavedJoke`, one destination "Saved"). While false, /favorites, /collections
 * and /collections/:id redirect to /library and the Saved page shows no
 * collections UI. Re-enabling is this one line: set it to true.
 *
 * Typed as boolean (not a literal) so code behind the flag still type-checks
 * and tests can mock the other state.
 */
export const FEATURES: Readonly<{ readerCollections: boolean }> = {
  readerCollections: false,
}
