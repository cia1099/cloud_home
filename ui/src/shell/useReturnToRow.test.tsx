// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useEffect, useRef } from 'react'
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useReturnToRow } from './useReturnToRow'

let go: ReturnType<typeof useNavigate>

function Shell() {
  const navigate = useNavigate()
  useEffect(() => {
    go = navigate
  })
  const content = useRef<HTMLDivElement>(null)
  const followLink = useReturnToRow(content)
  return (
    <div ref={content} data-testid="content" onClickCapture={followLink}>
      <Routes>
        <Route path="/settings" element={<Link to="/settings/media">row</Link>} />
        <Route
          path="/settings/media"
          element={
            <Link className="chat-back" to="/settings" state={{ back: true }}>
              back
            </Link>
          }
        />
        <Route path="*" element={null} />
      </Routes>
    </div>
  )
}

function leaveByRow() {
  render(
    <MemoryRouter initialEntries={['/settings']}>
      <Shell />
    </MemoryRouter>,
  )
  const content = screen.getByTestId('content')
  content.scrollTop = 900
  fireEvent.click(screen.getByText('row'))
  return content
}

const row = () => screen.getByText('row')

afterEach(cleanup)

describe('returning to the row that was opened (R-127)', () => {
  it('starts the opened page at the top, and the browser’s Back returns to the place and the row', () => {
    const content = leaveByRow()
    expect(content.scrollTop).toBe(0)
    act(() => void go(-1))
    expect(content.scrollTop).toBe(900)
    expect(document.activeElement).toBe(row())
  })

  it('does the same for the page’s own back link', () => {
    const content = leaveByRow()
    fireEvent.click(screen.getByText('back'))
    expect(content.scrollTop).toBe(900)
    expect(document.activeElement).toBe(row())
  })

  it('starts at the top on a visit from the menu', () => {
    const content = leaveByRow()
    content.scrollTop = 40
    act(() => void go('/settings'))
    expect(content.scrollTop).toBe(0)
    expect(document.activeElement).not.toBe(row())
  })

  it('holds the place while the page fills, until the person takes over', async () => {
    const content = leaveByRow()
    act(() => void go(-1))
    const arrives = async () => {
      content.scrollTop = 12
      content.append(document.createElement('p'))
      await vi.waitFor(() => Promise.resolve())
    }
    await arrives()
    expect(content.scrollTop).toBe(900)
    fireEvent.wheel(window)
    await arrives()
    expect(content.scrollTop).toBe(12)
  })
})
