import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { useBrowseSelection } from './context'
import { InternationalContext } from './international'
import { EMPTY_SELECTION } from './selection'
import { useDiscoveryStore } from './store'

function Probe() {
  return <output data-testid="browse">{JSON.stringify(useBrowseSelection())}</output>
}

function renderProbe(path: string, international?: boolean) {
  const probe = <MemoryRouter initialEntries={[path]}><Probe /></MemoryRouter>
  render(international === undefined ? probe : <InternationalContext.Provider value={international}>{probe}</InternationalContext.Provider>)
  return JSON.parse(screen.getByTestId('browse').textContent ?? 'null')
}

beforeEach(() => {
  useDiscoveryStore.getState().setSelection(EMPTY_SELECTION)
})

describe('useBrowseSelection', () => {
  it('returns the empty selection for a language URL when international is off', () => {
    expect(renderProbe('/explore?language=hy&country=AM', false)).toEqual(EMPTY_SELECTION)
  })

  it('returns the empty selection over a saved language when international is off', () => {
    useDiscoveryStore.getState().setSelection({ language: 'hy', country: '', culture_tags: '' })
    expect(renderProbe('/explore', false)).toEqual(EMPTY_SELECTION)
  })

  it('honours the URL when international is on', () => {
    expect(renderProbe('/explore?language=hy&country=AM', true)).toEqual({ language: 'hy', country: 'AM', culture_tags: '' })
  })

  it('defaults to international without the root boundary', () => {
    expect(renderProbe('/explore?language=hy')).toEqual({ language: 'hy', country: '', culture_tags: '' })
  })
})
