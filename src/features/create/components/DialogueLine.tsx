import type { CSSProperties } from 'react'
import { ChevronUp, ChevronDown, X } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'

export interface DialogueLineProps {
  index: number
  value: string
  onChange: (v: string) => void
  onRemove: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  canRemove: boolean
  canMoveUp: boolean
  canMoveDown: boolean
}

const CHAR_LIMIT = 200

const CONTROL_STYLE: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  borderRadius: 10,
  width: 44,
  height: 44,
  flexShrink: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
}

export function DialogueLine({
  index,
  value,
  onChange,
  onRemove,
  onMoveUp,
  onMoveDown,
  canRemove,
  canMoveUp,
  canMoveDown,
}: DialogueLineProps) {
  const speaker = index % 2 === 0 ? 'A' : 'B'
  const charCount = value.length
  const isNearLimit = charCount >= CHAR_LIMIT - 20

  return (
    <div
      style={{
        display: 'flex',
        gap: 10,
        alignItems: 'flex-start',
        padding: '10px 12px',
        background: '#F2E9FF',
        borderRadius: 16,
        border: '1px solid #E9E8E7',
      }}
    >
      {/* Speaker label */}
      <div
        aria-hidden="true"
        style={{
          flexShrink: 0,
          width: 28,
          height: 28,
          borderRadius: '50%',
          background: speaker === 'A' ? '#6A1CF6' : '#CAFD00',
          color: speaker === 'A' ? '#fff' : '#3A4A00',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 700,
          fontSize: 13,
          marginTop: 2,
        }}
      >
        {speaker}
      </div>

      {/* Textarea, then a row with the line controls and the counter */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <Textarea
          variant="pill"
          aria-label={`Line ${index + 1} (Speaker ${speaker})`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={CHAR_LIMIT}
          rows={2}
          style={{ padding: '8px 14px', borderRadius: 12, fontSize: 14 }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {/* Reorder + Remove buttons: real 44×44 boxes (3.2 touch targets).
              Side by side, so their hit areas never overlap the way three
              stacked 24px buttons with an expanded hit area would. */}
          <button
            type="button"
            aria-label="Move line up"
            disabled={!canMoveUp}
            onClick={onMoveUp}
            style={{ ...CONTROL_STYLE, cursor: canMoveUp ? 'pointer' : 'not-allowed', color: canMoveUp ? '#6A1CF6' : '#D1D5DB' }}
          >
            <ChevronUp size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Move line down"
            disabled={!canMoveDown}
            onClick={onMoveDown}
            style={{ ...CONTROL_STYLE, cursor: canMoveDown ? 'pointer' : 'not-allowed', color: canMoveDown ? '#6A1CF6' : '#D1D5DB' }}
          >
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Remove line"
            disabled={!canRemove}
            onClick={onRemove}
            style={{ ...CONTROL_STYLE, cursor: canRemove ? 'pointer' : 'not-allowed', color: canRemove ? '#DC2626' : '#D1D5DB' }}
          >
            <X size={16} aria-hidden="true" />
          </button>
          <div
            style={{
              marginLeft: 'auto',
              fontSize: 11,
              // Tokens with >= 4.5:1 on the line's purple tint (axe color-contrast).
              color: isNearLimit ? 'var(--color-amber-dark)' : 'var(--color-text-secondary)',
              textAlign: 'right',
            }}
          >
            {charCount} / {CHAR_LIMIT}
          </div>
        </div>
      </div>
    </div>
  )
}
