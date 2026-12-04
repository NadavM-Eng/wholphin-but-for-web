// Unit tests for the arrow-key exit rules of selects and number fields.
import { describe, expect, it } from 'vitest'
import { exitDirection } from './fieldExit'

const key = (k: string) => ({ key: k, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false })
const field = { value: '12', selectionStart: 2, selectionEnd: 2 }

describe('exitDirection', () => {
  it('lets a select keep Up and Down and leaves on Left and Right', () => {
    expect(exitDirection(key('ArrowDown'), field, false, 'choice')).toBeNull()
    expect(exitDirection(key('ArrowUp'), field, false, 'choice')).toBeNull()
    expect(exitDirection(key('ArrowLeft'), field, false, 'choice')).toBe('left')
    expect(exitDirection(key('ArrowRight'), field, false, 'choice')).toBe('right')
  })
  it('follows the text field rules for a number field', () => {
    expect(exitDirection(key('ArrowDown'), field, false, 'text')).toBe('down')
    expect(exitDirection(key('ArrowRight'), field, false, 'text')).toBe('right')
    expect(exitDirection(key('ArrowLeft'), field, false, 'text')).toBeNull()
  })
  it('ignores modified keys', () => {
    expect(exitDirection({ ...key('ArrowLeft'), shiftKey: true }, field, false, 'choice')).toBeNull()
  })
})
