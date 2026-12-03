import { useEffect, useMemo } from 'react'
import { Outlet, useLocation } from 'react-router'
import { useDiscoveryCatalog } from './api'
import { ContentSelectionContext } from './context'
import { InternationalContext, internationalFromCatalog } from './international'
import { EMPTY_SELECTION, resolveSelection, selectionKey } from './selection'
import { useDiscoveryStore } from './store'

/** URL selection is available to every request on the very first render. */
export function ContentSelectionBoundary() {
  const { search } = useLocation()
  const { data: catalog } = useDiscoveryCatalog()
  const international = internationalFromCatalog(catalog)
  const saved = useDiscoveryStore((state) => state.selection)
  const resolved = useMemo(() => resolveSelection(search, saved), [search, saved])
  // English only: every request uses the server default. The saved choice is
  // left untouched so re-enabling international restores it.
  const selection = international ? resolved : EMPTY_SELECTION
  useEffect(() => {
    if (international && selectionKey(saved) !== selectionKey(resolved)) useDiscoveryStore.getState().setSelection(resolved)
  }, [international, resolved, saved])
  return (
    <InternationalContext.Provider value={international}>
      <ContentSelectionContext.Provider value={selection}><Outlet /></ContentSelectionContext.Provider>
    </InternationalContext.Provider>
  )
}
