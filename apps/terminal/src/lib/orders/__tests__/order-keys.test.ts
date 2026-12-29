// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * When a key is an order, and when it is only a letter.
 *
 * Bun has no page, so this has the smallest one that works: things inside of
 * things, and something on top.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'bun:test'
import type { OrderTicket } from '../order-keys'

class FakeNode {
  parent: FakeElement | null = null
  contains(other: FakeNode | null): boolean {
    for (let at = other; at; at = at.parent) if (at === this) return true
    return false
  }
}
class FakeElement extends FakeNode {
  isContentEditable = false
  constructor(
    readonly tagName: string,
    parent: FakeElement | null,
    readonly role = '',
  ) {
    super()
    this.parent = parent
  }
  closest(selector: string): FakeElement | null {
    for (let at: FakeElement | null = this; at; at = at.parent) {
      if (at.role && selector.includes(`"${at.role}"`)) return at
    }
    return null
  }
  getBoundingClientRect = () => ({ left: 0, right: 300, top: 0, bottom: 600 })
}
class FakeInput extends FakeElement {
  constructor(
    parent: FakeElement,
    readonly type = 'number',
  ) {
    super('INPUT', parent)
  }
}

const saved = new Map<string, string>()
const listeners = new Map<string, (event: unknown) => void>()
/** What a finger on the screen would touch, everywhere. */
let onTop: FakeElement | null = null

const NAMES = [
  'window',
  'document',
  'localStorage',
  'Node',
  'HTMLElement',
  'HTMLInputElement',
  'requestAnimationFrame',
] as const
const real = NAMES.map(
  (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
)
const fakes: Record<(typeof NAMES)[number], unknown> = {
  window: {
    innerWidth: 1440,
    innerHeight: 900,
    addEventListener: (type: string, run: (event: unknown) => void) =>
      listeners.set(type, run),
    removeEventListener: (type: string) => listeners.delete(type),
  },
  document: { elementFromPoint: () => onTop },
  localStorage: {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  },
  Node: FakeNode,
  HTMLElement: FakeElement,
  HTMLInputElement: FakeInput,
  requestAnimationFrame: (run: () => void) => (run(), 0),
}
for (const name of NAMES) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value: fakes[name],
  })
}
afterAll(() => {
  for (const [name, was] of real) {
    if (was) Object.defineProperty(globalThis, name, was)
    else Reflect.deleteProperty(globalThis, name)
  }
})

const { addOrderTicket, hasTheKeys, onOrderKey, orderKeys, turnOnOrderKeys } =
  await import('../order-keys')
const { resetKeybindings, setCommandChords } =
  await import('@/lib/keybindings/store')
const { useMessagesStore } = await import('@/lib/messages')

const body = new FakeElement('BODY', null)
let done: Array<string>
let asked: number
let leave: Array<() => void>

function ticket(name = '', ready = true) {
  const root = new FakeElement('DIV', body)
  const entry: OrderTicket = {
    root: () => root as unknown as HTMLElement,
    ready: () => ready,
    send: (side) => done.push(`${name}${side}`),
    cancelWaiting: () => done.push(`${name}cancel`),
    pickAmount: (place) => done.push(`${name}amount ${place}`),
  }
  leave.push(addOrderTicket(entry))
  return { root, entry }
}

type Press = Partial<Record<keyof KeyboardEvent, unknown>>
/** ⇧ and a key. Says whether the browser still gets it. */
function press(code: string, rest: Press = {}): boolean {
  let kept = false
  onOrderKey(
    {
      code,
      key: code.replace(/^Key|^Digit/, ''),
      shiftKey: true,
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      isTrusted: true,
      target: body,
      preventDefault: () => (kept = true),
      ...rest,
    } as unknown as KeyboardEvent,
    () => asked++,
  )
  return !kept
}
const messages = () =>
  useMessagesStore.getState().messages.map((message) => message.detail)

beforeEach(() => {
  done = []
  asked = 0
  leave = []
  saved.clear()
  orderKeys.set(true)
})
afterEach(() => {
  for (const go of leave) go()
  resetKeybindings()
  useMessagesStore.setState({ messages: [] })
})

describe('the first press', () => {
  it('asks and sends nothing', () => {
    orderKeys.set(false)
    onTop = ticket().root
    press('KeyB')
    press('KeyX')
    expect(asked).toBe(2)
    expect(done).toEqual([])
  })

  it('leaves the keys off while "Before you trade" is not done', async () => {
    orderKeys.set(false)
    expect(await turnOnOrderKeys()).toBe(false)
    expect(orderKeys.get()).toBe(false)
  })

  it('does not ask somebody without an account: the ticket says so', () => {
    orderKeys.set(false)
    onTop = ticket('', false).root
    press('KeyB')
    expect(asked).toBe(0)
    expect(done).toEqual(['buy'])
  })

  it('is not needed to pick an amount, which sends nothing', () => {
    orderKeys.set(false)
    onTop = ticket().root
    press('Digit3')
    expect(done).toEqual(['amount 2'])
  })
})

describe('once they are on', () => {
  it('each key does its own thing', () => {
    onTop = ticket().root
    for (const code of ['KeyB', 'KeyS', 'KeyX', 'Digit1', 'Digit4']) {
      expect(press(code)).toBe(false)
    }
    expect(done).toEqual(['buy', 'sell', 'cancel', 'amount 0', 'amount 3'])
  })

  it('a key held down is one order', () => {
    onTop = ticket().root
    press('KeyB')
    press('KeyB', { repeat: true })
    press('KeyB', { repeat: true })
    expect(done).toEqual(['buy'])
  })

  it('a key made up by a script is none, nor one something else took', () => {
    onTop = ticket().root
    press('KeyB', { isTrusted: false })
    press('KeyB', { defaultPrevented: true })
    press('KeyB', { shiftKey: false })
    expect(done).toEqual([])
  })
})

describe('a key somebody is writing with', () => {
  it('is an order in the amount, where a letter is nothing', () => {
    const { root } = ticket()
    onTop = root
    expect(press('KeyB', { target: new FakeInput(root) })).toBe(false)
    expect(done).toEqual(['buy'])
  })

  it('is a letter anywhere else', () => {
    const { root } = ticket()
    onTop = root
    const note = new FakeElement('DIV', body)
    note.isContentEditable = true
    for (const target of [
      new FakeInput(body, 'text'),
      new FakeInput(root, 'text'),
      new FakeElement('TEXTAREA', root),
      note,
      new FakeElement('BUTTON', new FakeElement('DIV', body, 'dialog')),
    ]) {
      expect(press('KeyB', { target })).toBe(true)
    }
    expect(done).toEqual([])
  })

  it('is a digit in the amount, on a keyboard that has them on ⇧', () => {
    const { root } = ticket()
    onTop = root
    const target = new FakeInput(root)
    // French: ⇧ and the first key is 1. American: it is an exclamation mark.
    expect(press('Digit1', { target, key: '1' })).toBe(true)
    expect(done).toEqual([])
    expect(press('Digit1', { target, key: '!' })).toBe(false)
    expect(done).toEqual(['amount 0'])
  })

  it('stays a digit when somebody made it the key that buys', () => {
    const { root } = ticket()
    onTop = root
    setCommandChords('trade.buy', ['1', 'F1'])
    const bare = { shiftKey: false, target: new FakeInput(root) }
    expect(press('Digit1', { ...bare, key: '1' })).toBe(true)
    expect(press('F1', { ...bare, key: 'F1' })).toBe(false)
    expect(done).toEqual(['buy'])
  })
})

describe('which ticket', () => {
  it('has to be in sight', () => {
    ticket()
    onTop = new FakeElement('DIV', body, 'dialog')
    press('KeyB')
    expect(done).toEqual([])
    expect(messages()).toEqual(['The order keys need a trade ticket in view.'])
  })

  it('and without one the keys are quiet while they are off', () => {
    orderKeys.set(false)
    expect(press('KeyB')).toBe(true)
    expect([asked, ...messages()]).toEqual([0])
  })

  it('of several is the one last clicked, and nobody guesses', () => {
    const one = ticket('one ')
    const two = ticket('two ')
    // Side by side: either of them is found somewhere.
    onTop = new FakeElement('DIV', body)
    const both = onTop
    one.root.contains = (other) => other === both || other?.parent === one.root
    two.root.contains = (other) => other === both || other?.parent === two.root

    press('KeyB')
    expect(done).toEqual([])
    expect(messages()).toHaveLength(1)

    listeners.get('click')!({ target: new FakeInput(two.root) })
    press('KeyB')
    expect(done).toEqual(['two buy'])
    expect([one, two].map(({ entry }) => hasTheKeys(entry))).toEqual([
      false,
      true,
    ])
  })

  it('is the one in front when the other is behind a tab', () => {
    ticket('hidden ')
    onTop = ticket('front ').root
    press('KeyS')
    expect(done).toEqual(['front sell'])
  })
})
