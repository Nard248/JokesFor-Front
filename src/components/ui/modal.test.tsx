import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as React from 'react'
import { Modal } from './modal'

test('renders children when open', () => {
  render(<Modal open onClose={() => {}} title="Change format?"><p>body</p></Modal>)
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(screen.getByText('Change format?')).toBeInTheDocument()
})

test('does not render when closed', () => {
  render(<Modal open={false} onClose={() => {}} title="x"><p>body</p></Modal>)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('Escape calls onClose', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn()
  render(<Modal open onClose={onClose} title="x"><p>body</p></Modal>)
  await user.keyboard('{Escape}')
  expect(onClose).toHaveBeenCalledOnce()
})

test('focuses the first focusable element on open', () => {
  render(<Modal open onClose={() => {}} title="t"><button>First</button><button>Second</button></Modal>)
  expect(screen.getByText('First')).toHaveFocus()
})

test('backdrop mousedown calls onClose', () => {
  const onClose = vi.fn()
  render(<Modal open onClose={onClose} title="t"><p>body</p></Modal>)
  fireEvent.mouseDown(screen.getByRole('presentation'))
  expect(onClose).toHaveBeenCalled()
})

test('a scrim press cancels its default focus move so focus can return to the trigger (A11Y-012)', () => {
  const onClose = vi.fn()
  render(<Modal open onClose={onClose} title="t"><p>body</p></Modal>)
  const notCancelled = fireEvent.mouseDown(screen.getByRole('presentation'))
  expect(onClose).toHaveBeenCalledOnce()
  expect(notCancelled).toBe(false)
})

test('a press inside the dialog keeps its default (text selection, focusing fields)', () => {
  const onClose = vi.fn()
  render(<Modal open onClose={onClose} title="t"><p>body</p></Modal>)
  expect(fireEvent.mouseDown(screen.getByText('body'))).toBe(true)
  expect(onClose).not.toHaveBeenCalled()
})

test('restores focus to the trigger when closed', async () => {
  const user = userEvent.setup()
  function Harness() {
    const [open, setOpen] = React.useState(false)
    return (
      <>
        <button onClick={() => setOpen(true)}>Open</button>
        <Modal open={open} onClose={() => setOpen(false)} title="t"><button>Inside</button></Modal>
      </>
    )
  }
  render(<Harness />)
  const openBtn = screen.getByText('Open')
  openBtn.focus()
  await user.click(openBtn)
  expect(screen.getByText('Inside')).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(screen.getByText('Open')).toHaveFocus()
})

// A11Y-002: the Report/Appeal/Delete-account dialogs keep their primary
// button disabled until the form is valid. A disabled last button must not
// count as "last", or Tab from the last *enabled* control leaves the dialog.
test('Tab from the last enabled control wraps to the first when the last button is disabled', async () => {
  const user = userEvent.setup()
  render(
    <Modal
      open
      onClose={() => {}}
      title="t"
      footer={<><button>Cancel</button><button disabled>Submit</button></>}
    >
      <textarea aria-label="Reason" />
    </Modal>,
  )
  const reason = screen.getByLabelText('Reason')
  expect(reason).toHaveFocus()
  await user.tab()
  expect(screen.getByText('Cancel')).toHaveFocus()
  await user.tab()
  expect(reason).toHaveFocus()
  await user.tab({ shift: true })
  expect(screen.getByText('Cancel')).toHaveFocus()
})

test('Tab with focus outside the panel moves focus to the first control in the dialog', async () => {
  const user = userEvent.setup()
  render(
    <>
      <button>Behind the scrim</button>
      <Modal open onClose={() => {}} title="t"><button>First</button><button>Last</button></Modal>
    </>,
  )
  screen.getByText('Behind the scrim').focus()
  await user.tab()
  expect(screen.getByText('First')).toHaveFocus()
})

// WebKit's default Tab skips buttons, so leaving Tab to the browser jumped
// from the last field straight out of the dialog. The trap moves focus itself.
test('Tab is moved by the trap itself, not left to the browser tab order', () => {
  render(
    <Modal open onClose={() => {}} title="t" footer={<button>Cancel</button>}>
      <textarea aria-label="Reason" />
    </Modal>,
  )
  const reason = screen.getByLabelText('Reason')
  reason.focus()
  const notPrevented = fireEvent.keyDown(reason, { key: 'Tab' })
  expect(notPrevented).toBe(false)
  expect(screen.getByText('Cancel')).toHaveFocus()
})

test('a radio group is a single Tab stop (its checked radio)', async () => {
  const user = userEvent.setup()
  render(
    <Modal open onClose={() => {}} title="t" footer={<button>Cancel</button>}>
      <input type="radio" name="reason" value="a" aria-label="A" />
      <input type="radio" name="reason" value="b" aria-label="B" defaultChecked />
      <input type="radio" name="reason" value="c" aria-label="C" />
      <textarea aria-label="Details" />
    </Modal>,
  )
  // Initial focus lands on the group's stop: the checked radio.
  expect(screen.getByLabelText('B')).toHaveFocus()
  await user.tab()
  expect(screen.getByLabelText('Details')).toHaveFocus()
  await user.tab()
  expect(screen.getByText('Cancel')).toHaveFocus()
  await user.tab()
  expect(screen.getByLabelText('B')).toHaveFocus()
})

// A11Y-012: Escape inside a modal opened from a popover (notifications panel)
// must close only the modal — the popover's document listener never sees it.
test('Escape is handled by the modal and does not reach a document keydown listener', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn()
  const outer = vi.fn()
  document.addEventListener('keydown', outer)
  try {
    render(<Modal open onClose={onClose} title="t"><button>Inside</button></Modal>)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
    expect(outer).not.toHaveBeenCalled()
  } finally {
    document.removeEventListener('keydown', outer)
  }
})

// QA-016: on a landscape phone (667x375) the dialog was taller than the
// viewport with no way to scroll to Submit.
test('the panel is capped to the viewport and scrolls internally', () => {
  render(<Modal open onClose={() => {}} title="t"><p>body</p></Modal>)
  const panel = screen.getByRole('dialog')
  expect(panel.style.maxHeight).toBe('calc(100dvh - 32px)')
  expect(panel.style.overflowY).toBe('auto')
})
