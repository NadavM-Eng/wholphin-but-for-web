// Tests for the web-only typed confirmation of ConfirmDialog, and that the plain dialog is unchanged.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'

afterEach(cleanup)

const base = { open: true, title: 'Shut down?', cancelLabel: 'Cancel', confirmLabel: 'Shut down' }

describe('ConfirmDialog', () => {
  it('confirms at once without typedConfirm', () => {
    const onConfirm = vi.fn()
    render(<ConfirmDialog {...base} onCancel={() => {}} onConfirm={onConfirm} />)
    fireEvent.click(screen.getByText('Shut down'))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('holds the confirm button until the phrase is typed', () => {
    const onConfirm = vi.fn()
    render(
      <ConfirmDialog
        {...base}
        tone="danger"
        typedConfirm={{ phrase: 'Home Media', label: 'Type the name' }}
        onCancel={() => {}}
        onConfirm={onConfirm}
      />,
    )
    fireEvent.click(screen.getByText('Shut down'))
    expect(onConfirm).not.toHaveBeenCalled()
    fireEvent.change(screen.getByRole('textbox', { name: 'Type the name' }), { target: { value: 'home media' } })
    fireEvent.click(screen.getByText('Shut down'))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})
