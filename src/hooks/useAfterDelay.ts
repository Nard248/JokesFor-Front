import { useEffect, useState } from 'react'

/**
 * True once `active` has stayed true for `ms`; false again as soon as it is
 * not. Drives "this is taking longer than usual" notices (3.4: operations over
 * 10 s show progress plus a way to continue or cancel).
 */
export function useAfterDelay(active: boolean, ms: number): boolean {
  const [elapsed, setElapsed] = useState(false)
  useEffect(() => {
    if (!active) return
    const t = setTimeout(() => setElapsed(true), ms)
    return () => {
      clearTimeout(t)
      setElapsed(false)
    }
  }, [active, ms])
  return active && elapsed
}
