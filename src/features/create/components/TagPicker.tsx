import { useState } from 'react'
import type { Taxon } from '../types'
import { Chip } from '@/components/ui/chip'
import { useBreakpoint } from '@/hooks/useBreakpoint'

interface TagPickerProps {
  label: string
  options: Taxon[]
  selected: string[]
  onChange: (slugs: string[]) => void
}

export function TagPicker({ label, options, selected, onChange }: TagPickerProps) {
  const [filter, setFilter] = useState('')
  const { isMobile } = useBreakpoint()
  // Mobile: optional pickers start collapsed unless something is selected
  // (MOB-011). `null` = follow the selection; once the writer opens/closes
  // the section or picks a tag, their state wins so it never snaps shut
  // mid-edit (e.g. after removing the last tag).
  const [openOverride, setOpenOverride] = useState<boolean | null>(null)
  const open = openOverride ?? selected.length > 0

  const filteredOptions = options.filter((opt) =>
    opt.name.toLowerCase().includes(filter.toLowerCase())
  )

  function toggle(slug: string) {
    setOpenOverride(open)
    if (selected.includes(slug)) {
      onChange(selected.filter((s) => s !== slug))
    } else {
      onChange([...selected, slug])
    }
  }

  function remove(slug: string) {
    setOpenOverride(open)
    onChange(selected.filter((s) => s !== slug))
  }

  const selectedTaxons = options.filter((opt) => selected.includes(opt.slug))

  const body = (
    <>
      {selectedTaxons.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {selectedTaxons.map((opt) => (
            /* Use a non-button element for selected chips with remove, to avoid nested <button> */
            <span
              key={opt.slug}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px 6px 16px',
                borderRadius: 999,
                fontSize: 14,
                fontWeight: 500,
                background: 'rgba(202, 253, 0, 0.2)',
                border: '2px solid #CAFD00',
                color: '#3A4A00',
              }}
            >
              {opt.name}
              <button
                type="button"
                aria-label={`Remove ${opt.name}`}
                onClick={() => remove(opt.slug)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  // A 24x24 target (rule 3.2; the bare × was 12x16). The
                  // negative margin keeps the chip its visual size.
                  minWidth: 24,
                  minHeight: 24,
                  margin: '-4px -8px -4px -2px',
                  padding: 0,
                  fontSize: 16,
                  lineHeight: 1,
                  color: '#3A4A00',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <input
        type="text"
        aria-label={`Filter ${label.toLowerCase()}`}
        placeholder={`Filter ${label.toLowerCase()}…`}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        style={{
          width: '100%',
          padding: '8px 14px',
          borderRadius: 18,
          border: '1.5px solid #E9E8E7',
          fontSize: 14,
          color: '#1A1A1A',
          background: '#FFFFFF',
          boxSizing: 'border-box',
        }}
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {filteredOptions.map((opt) => {
          const isSelected = selected.includes(opt.slug)
          return (
            <Chip
              key={opt.slug}
              selected={isSelected}
              onClick={() => toggle(opt.slug)}
            >
              {opt.name}
            </Chip>
          )
        })}
      </div>
    </>
  )

  if (isMobile) {
    return (
      <details
        open={open}
        onToggle={(e) => setOpenOverride(e.currentTarget.open)}
        style={{ borderBottom: '1px solid var(--color-border-light)', paddingBottom: open ? 12 : 0 }}
      >
        <summary
          // Default display (list-item) keeps the native disclosure marker.
          style={{
            minHeight: 44,
            padding: '12px 0',
            boxSizing: 'border-box',
            cursor: 'pointer',
            fontWeight: 600,
            fontSize: 14,
            color: 'var(--color-flow-ink)',
          }}
        >
          {label}{' '}
          <span style={{ fontWeight: 400, color: 'var(--color-text-muted)' }}>
            · optional{selected.length > 0 ? ` · ${selected.length} selected` : ''}
          </span>
        </summary>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}>{body}</div>
      </details>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label style={{ fontWeight: 600, fontSize: 14, color: '#1A1A1A' }}>{label}</label>
      {body}
    </div>
  )
}
