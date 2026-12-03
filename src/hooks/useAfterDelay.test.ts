import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useAfterDelay } from './useAfterDelay'

afterEach(() => vi.useRealTimers())

describe('useAfterDelay', () => {
  it('turns true only after the delay while active, and resets when inactive', () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(({ active }) => useAfterDelay(active, 8000), {
      initialProps: { active: true },
    })
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(7999))
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBe(true)
    rerender({ active: false })
    expect(result.current).toBe(false)
  })
})
