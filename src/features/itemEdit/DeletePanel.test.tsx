// Test that the delete dialog belongs to one title: when the page shows another title (a new key), an open dialog is gone.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { DeletePanel } from './DeletePanel'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))
vi.mock('../../api/session', () => ({ useApi: () => ({}) }))

const wrap = (id: string) => (
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>
      <DeletePanel key={id} item={{ Id: id, Type: 'Movie', Name: id }} />
    </MemoryRouter>
  </QueryClientProvider>
)

describe('DeletePanel', () => {
  it('closes its dialog when the title changes', () => {
    const { rerender } = render(wrap('a'))
    fireEvent.click(screen.getByText('web_item_edit_delete_button'))
    expect(screen.getByRole('dialog')).toBeTruthy()
    rerender(wrap('b'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
