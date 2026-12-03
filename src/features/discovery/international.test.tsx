import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { ContentSelectionBoundary } from './ContentSelectionBoundary'
import { useBrowseSelection, useContentSelection } from './context'
import { internationalFromCatalog, useInternational } from './international'
import { EMPTY_SELECTION } from './selection'
import { useDiscoveryStore } from './store'

const mockCatalog = vi.fn()
vi.mock('./api', () => ({ useDiscoveryCatalog: () => mockCatalog() }))

const english = { languages: [{ code: 'en', name: 'English', native_name: '' }], countries: [], cultures: [], collections: [] }
const twoLanguages = { ...english, languages: [...english.languages, { code: 'hy', name: 'Armenian', native_name: 'Հայերեն' }] }

function Probe() {
  return (
    <>
      <output data-testid="international">{String(useInternational())}</output>
      <output data-testid="selection">{JSON.stringify(useContentSelection())}</output>
      <output data-testid="browse">{JSON.stringify(useBrowseSelection())}</output>
    </>
  )
}

function renderBoundary(path = '/explore') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<ContentSelectionBoundary />}>
          <Route path="*" element={<Probe />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

const read = (id: string) => JSON.parse(screen.getByTestId(id).textContent ?? 'null')

beforeEach(() => {
  useDiscoveryStore.getState().setSelection(EMPTY_SELECTION)
})

describe('internationalFromCatalog', () => {
  it('is on only when the catalogue offers more than one language', () => {
    expect(internationalFromCatalog(english)).toBe(false)
    expect(internationalFromCatalog(twoLanguages)).toBe(true)
  })

  it('fails closed without a catalogue', () => {
    expect(internationalFromCatalog(undefined)).toBe(false)
    expect(internationalFromCatalog(null)).toBe(false)
    expect(internationalFromCatalog({ languages: [] })).toBe(false)
  })
})

describe('ContentSelectionBoundary English-only switch', () => {
  it('ignores a persisted Armenian selection when the catalogue is English only, without overwriting it', () => {
    const saved = { language: 'hy', country: 'AM', culture_tags: 'armenia-everyday' }
    useDiscoveryStore.getState().setSelection(saved)
    mockCatalog.mockReturnValue({ data: english, isLoading: false, isError: false })
    renderBoundary()
    expect(read('international')).toBe(false)
    expect(read('selection')).toEqual(EMPTY_SELECTION)
    expect(read('browse')).toEqual(EMPTY_SELECTION)
    // Re-enabling international restores the reader's choice.
    expect(useDiscoveryStore.getState().selection).toEqual(saved)
  })

  it('ignores language URL parameters when English only', () => {
    mockCatalog.mockReturnValue({ data: english, isLoading: false, isError: false })
    renderBoundary('/explore?language=hy&country=AM')
    expect(read('selection')).toEqual(EMPTY_SELECTION)
    expect(read('browse')).toEqual(EMPTY_SELECTION)
    expect(useDiscoveryStore.getState().selection).toEqual(EMPTY_SELECTION)
  })

  it('uses the saved selection when the catalogue offers several languages', () => {
    const saved = { language: 'hy', country: '', culture_tags: '' }
    useDiscoveryStore.getState().setSelection(saved)
    mockCatalog.mockReturnValue({ data: twoLanguages, isLoading: false, isError: false })
    renderBoundary()
    expect(read('international')).toBe(true)
    expect(read('selection')).toEqual(saved)
    expect(read('browse')).toEqual(saved)
  })

  it('persists a URL selection when international is on', () => {
    mockCatalog.mockReturnValue({ data: twoLanguages, isLoading: false, isError: false })
    renderBoundary('/explore?language=hy')
    expect(read('selection')).toEqual({ language: 'hy', country: '', culture_tags: '' })
    expect(useDiscoveryStore.getState().selection).toEqual({ language: 'hy', country: '', culture_tags: '' })
  })

  it('is English only while the catalogue is still loading or failed', () => {
    useDiscoveryStore.getState().setSelection({ language: 'hy', country: '', culture_tags: '' })
    mockCatalog.mockReturnValue({ data: undefined, isLoading: true, isError: false })
    renderBoundary()
    expect(read('international')).toBe(false)
    expect(read('selection')).toEqual(EMPTY_SELECTION)
  })
})
