import { useId } from 'react'
import { cn } from '@/lib/utils'

export interface RadioOption { value: string; label: string; description?: string }

export interface RadioGroupProps {
  name: string
  value: string | null
  onChange: (value: string) => void
  options: RadioOption[]
  /** Accessible name. Used as aria-label when no visible `legend` is given. */
  label: string
  /**
   * Visible group label, rendered as the fieldset's <legend>. When set it
   * names the group (aria-labelledby) instead of the invisible `label`.
   */
  legend?: string
  /** Marks the group required for assistive tech (aria-required). */
  required?: boolean
  /** Error text shown under the options, announced and linked to the group. */
  error?: string
  /** Stable id for the group, e.g. so a page can focus it on a blocked submit. */
  id?: string
  className?: string
}

export function RadioGroup({
  name, value, onChange, options, label, legend, required, error, id, className,
}: RadioGroupProps) {
  const autoId = useId()
  const groupId = id ?? `radio-group-${autoId}`
  const legendId = `${groupId}-legend`
  const errorId = `${groupId}-error`

  return (
    <fieldset
      id={groupId}
      // Focusable from script (e.g. a blocked submit) but not a tab stop.
      tabIndex={-1}
      className={cn('flex flex-col gap-2', className)}
      role="radiogroup"
      aria-label={legend ? undefined : label}
      aria-labelledby={legend ? legendId : undefined}
      aria-required={required || undefined}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? errorId : undefined}
    >
      {legend && (
        <legend id={legendId} className="mb-1 p-0 text-sm font-semibold text-[var(--color-flow-ink)]">
          {legend}
        </legend>
      )}
      {options.map((opt) => {
        const checked = value === opt.value
        return (
          <label
            key={opt.value}
            className={cn(
              'flex items-start gap-3 rounded-2xl border px-4 py-3 cursor-pointer transition-colors',
              checked ? 'border-[#6A1CF6] bg-[#F7F0FF]' : 'border-[#E9E8E7] bg-white hover:border-[#AC8EFF]',
            )}
          >
            <input
              type="radio"
              name={name}
              value={opt.value}
              checked={checked}
              onChange={() => onChange(opt.value)}
              className="mt-1 accent-[#6A1CF6]"
            />
            <span className="flex flex-col">
              <span className="font-medium text-[#2E2F2F]">{opt.label}</span>
              {/* Secondary text token (#52525B): the muted #6B7280 fell to 4.4:1 on
                  the selected card's #F7F0FF tint (axe color-contrast). */}
              {opt.description && <span className="text-sm text-[var(--color-text-secondary)]">{opt.description}</span>}
            </span>
          </label>
        )
      })}
      {error && (
        <p id={errorId} role="alert" className="m-0 text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  )
}
