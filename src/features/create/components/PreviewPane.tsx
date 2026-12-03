import type { JokePayload } from '@/components/JokeRenderer'
import { JokeRenderer } from '@/components/JokeRenderer'
import { SKIN } from '@/components/jokeFormats'

interface PreviewPaneProps {
  payload: JokePayload
}

export function PreviewPane({ payload }: PreviewPaneProps) {
  // The body is drawn on the format's own card surface, as readers see it:
  // JokeRenderer picks its text colours for that surface (the Anti-joke's are
  // white for a black card), so on the pane's light tint they were invisible.
  const skin = SKIN[payload.format] ?? SKIN.setup
  return (
    <div
      style={{
        borderRadius: 18,
        border: '1.5px solid #E9E8E7',
        background: 'rgba(106, 28, 246, 0.04)',
        padding: '20px 24px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <p
        style={{
          margin: 0,
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: '#6A1CF6',
          fontFamily: 'var(--font-display)',
        }}
      >
        How readers will see it
      </p>
      {/* Blank lines (the two seeded knock-knock lines not written yet) are not
          shown: they rendered as empty speech bubbles in the preview. */}
      <div
        data-testid="preview-card"
        style={{ background: skin.bg, border: skin.border, color: skin.fg, borderRadius: 14, padding: '4px 16px 16px' }}
      >
        <JokeRenderer
          payload={payload.lines ? { ...payload, lines: payload.lines.filter((line) => line.trim() !== '') } : payload}
          revealed
          interactive={false}
          big
        />
      </div>
    </div>
  )
}
