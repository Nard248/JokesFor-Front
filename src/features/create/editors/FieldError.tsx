import type { ReactNode } from 'react'
import { AlertCircle } from 'lucide-react'

/**
 * Inline field error shared by the editors: danger token at 14px (7:1 on the
 * page background; 14px is the rule 3.1 floor), announced (role=alert) and linked to its field through
 * `id` (the field points at it with aria-describedby).
 */
export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <div
      id={id}
      role="alert"
      style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--color-danger)', fontSize: 14 }}
    >
      <AlertCircle size={14} aria-hidden="true" />
      <span>{children}</span>
    </div>
  )
}
