import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { JokeRenderer, type JokePayload } from './JokeRenderer'

// A11Y-001: the knock-knock advance and the setup/image/video/audio reveal
// used to be onClick-only <div>s, so keyboard and switch users could never get
// past line 1 or see a media punchline. They are now real <button>s.

const knock: JokePayload = {
  format: 'knock',
  text: '',
  setup: '',
  punchline: '',
  lines: ['Knock, knock.', "Who's there?", 'Lettuce.', 'Lettuce who?', 'Lettuce in, it is cold out here!'],
  media: null,
}

const image: JokePayload = {
  format: 'image',
  text: 'the caption',
  setup: 'the caption',
  punchline: '',
  lines: null,
  media: [{ kind: 'image', url: 'http://x/a.webp', width: 800, height: 600 }],
}

describe('JokeRenderer — keyboard operation (A11Y-001)', () => {
  it('knock-knock: Enter on "Next line" shows the next line, and the chain completes by keyboard', async () => {
    const user = userEvent.setup()
    const onReveal = vi.fn()
    render(<JokeRenderer payload={knock} onReveal={onReveal} />)
    expect(screen.queryByText("Who's there?")).not.toBeInTheDocument()

    await user.tab()
    const next = screen.getByRole('button', { name: 'Next line (2 of 5)' })
    expect(next).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByText("Who's there?")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next line (3 of 5)' })).toHaveFocus()

    await user.keyboard('{Enter}{Enter}{Enter}')
    expect(screen.getByText('Lettuce in, it is cold out here!')).toBeInTheDocument()
    expect(onReveal).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /next line/i })).not.toBeInTheDocument()
  })

  it('image: Enter on "Reveal punchline" reveals the media and fires onReveal once', async () => {
    const user = userEvent.setup()
    const onReveal = vi.fn()
    render(<JokeRenderer payload={image} onReveal={onReveal} />)
    const reveal = screen.getByRole('button', { name: 'Reveal punchline' })
    reveal.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('media-punchline').className).toContain('is-revealed')
    expect(onReveal).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /reveal punchline/i })).not.toBeInTheDocument()
  })

  it('setup: Space on "Reveal punchline" reveals the punchline', async () => {
    const user = userEvent.setup()
    const onReveal = vi.fn()
    render(
      <JokeRenderer
        payload={{ format: 'setup', text: '', setup: 'Why?', punchline: 'Because.', lines: null, media: null }}
        onReveal={onReveal}
      />,
    )
    screen.getByRole('button', { name: 'Reveal punchline' }).focus()
    await user.keyboard(' ')
    expect(screen.getByText('Because.').className).toContain('is-revealed')
    expect(onReveal).toHaveBeenCalledTimes(1)
  })

  it.each(['video', 'audio'] as const)('%s: the reveal is a focusable button', (format) => {
    render(
      <JokeRenderer
        payload={{
          format, text: 'cap', setup: 'cap', punchline: '', lines: null,
          media: [{ kind: format, url: 'http://x/m', width: 640, height: 360, duration_ms: 1000 }],
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Reveal punchline' }))
    expect(screen.getByTestId(`${format}-player`)).toBeInTheDocument()
  })

  it('the reveal click is default-prevented so an enclosing link does not navigate', () => {
    const outer = vi.fn((e: React.MouseEvent) => e.defaultPrevented)
    render(
      <div onClick={outer}>
        <JokeRenderer payload={image} />
      </div>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Reveal punchline' }))
    expect(outer).toHaveReturnedWith(true)
  })

  it('a body tap that reveals is default-prevented too; a tap after the reveal is not', () => {
    const seen: boolean[] = []
    render(
      <div onClick={(e) => seen.push(e.defaultPrevented)}>
        <JokeRenderer payload={image} />
      </div>,
    )
    fireEvent.click(screen.getByText('the caption'))
    fireEvent.click(screen.getByText('the caption'))
    expect(seen).toEqual([true, false])
  })

  it('preview mode (interactive=false) renders no reveal/advance buttons', () => {
    render(<JokeRenderer payload={knock} interactive={false} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('locked jokes stay locked: no reveal button and no punchline', () => {
    render(
      <JokeRenderer
        payload={{ format: 'setup', text: '', setup: 'Teaser', punchline: 'SECRET', lines: null, media: null }}
        locked
      />,
    )
    expect(screen.queryByRole('button', { name: /reveal punchline/i })).not.toBeInTheDocument()
    expect(screen.queryByText('SECRET')).not.toBeInTheDocument()
    expect(screen.getByText('This joke is unavailable.')).toBeInTheDocument()
  })
})

describe('JokeRenderer — focus after the cue disappears (A11Y-001 r1b)', () => {
  const setup: JokePayload = {
    format: 'setup',
    text: '',
    setup: 'What does a cloud wear under its raincoat?',
    punchline: 'Thunderwear.',
    lines: null,
    media: null,
  }

  it('moves focus to the revealed joke instead of dropping it on <body>', async () => {
    const user = userEvent.setup()
    render(<JokeRenderer payload={setup} />)
    await user.tab()
    expect(screen.getByRole('button', { name: 'Reveal punchline' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('button', { name: 'Reveal punchline' })).not.toBeInTheDocument()
    await vi.waitFor(() => expect(document.activeElement).not.toBe(document.body))
    expect(document.activeElement).toHaveTextContent('Thunderwear.')
  })

  it('after the last knock line, focus lands on the joke, not <body>', async () => {
    const user = userEvent.setup()
    render(<JokeRenderer payload={knock} />)
    await user.tab()
    for (let i = 0; i < 4; i++) await user.keyboard('{Enter}')
    expect(screen.queryByRole('button', { name: /Next line/ })).not.toBeInTheDocument()
    await vi.waitFor(() => expect(document.activeElement).not.toBe(document.body))
    expect(document.activeElement).toHaveTextContent('Lettuce in, it is cold out here!')
  })
})

describe('JokeRenderer — the blurred punchline is not announced early (A11Y-001 r1b)', () => {
  it('keeps the setup punchline out of the accessibility tree until revealed', async () => {
    const user = userEvent.setup()
    const payload: JokePayload = { format: 'setup', text: '', setup: 'Why?', punchline: 'Because.', lines: null, media: null }
    render(<JokeRenderer payload={payload} />)
    expect(screen.getByText('Because.')).toHaveAttribute('aria-hidden', 'true')
    await user.click(screen.getByRole('button', { name: 'Reveal punchline' }))
    expect(screen.getByText('Because.')).not.toHaveAttribute('aria-hidden')
  })
})
