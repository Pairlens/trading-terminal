// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, test } from 'bun:test'

import {
  answer,
  change,
  forget,
  hush,
  say,
  useMessagesStore,
} from '../messages-store'
import { toast } from '../toast'

const list = () => useMessagesStore.getState().messages
const open = () => list().filter((m) => !m.leaving)

beforeEach(() => useMessagesStore.setState({ messages: [] }))

describe('say', () => {
  test('puts the newest first', () => {
    say({ title: 'one' })
    say({ title: 'two' })
    expect(open().map((m) => m.title)).toEqual(['two', 'one'])
  })

  test('the same id is one message that says something else', () => {
    say({ title: 'Downloading', progress: 10 }, 'update')
    say({ title: 'other' })
    say({ title: 'Installing' }, 'update')
    expect(open().map((m) => m.title)).toEqual(['other', 'Installing'])
    // Replaced whole: a fill left over from before would lie.
    expect(open()[1].progress).toBeUndefined()
  })

  test('the same words twice are one message that starts over', () => {
    const first = say({ title: 'Copied' })
    const again = say({ title: 'Copied' })
    expect(again).toBe(first)
    expect(open()).toHaveLength(1)
    expect(open()[0].clock).toBe(2)
  })

  test('different details are different messages', () => {
    say({ title: 'Installed', detail: 'A' })
    say({ title: 'Installed', detail: 'B' })
    expect(open()).toHaveLength(2)
  })

  test('a name whose message is still closing can be used again', () => {
    say({ title: 'Order rejected' }, 'order')
    const { born } = open()[0]
    hush('order')
    say({ title: 'Order failed' }, 'order')
    expect(list()).toHaveLength(1)
    expect(open()[0].title).toBe('Order failed')
    // Drawn as a new one, or it would go on closing with the old one.
    expect(open()[0].born).not.toBe(born)
  })
})

describe('closing', () => {
  test('stays on the list, marked, until the animation is done', () => {
    let how = ''
    const id = say({ title: 'one', onGone: (end) => (how = end) })
    hush(id, 'time')
    expect(open()).toHaveLength(0)
    expect(list()).toHaveLength(1)
    expect(how).toBe('time')
    forget(id)
    expect(list()).toHaveLength(0)
  })

  test('forget never takes one that is open', () => {
    const id = say({ title: 'one' })
    forget(id)
    expect(open()).toHaveLength(1)
  })

  test('is told once', () => {
    let times = 0
    const id = say({ title: 'one', onGone: () => times++ })
    hush(id)
    hush(id)
    hush()
    expect(times).toBe(1)
  })
})

describe('change', () => {
  test('keeps what it was not given, and its time', () => {
    const id = say({ title: 'Bracket', detail: 'Running', stays: true })
    change(id, { detail: '2 executed' })
    expect(open()[0]).toMatchObject({
      title: 'Bracket',
      detail: '2 executed',
      stays: true,
      clock: 1,
      revision: 2,
    })
  })

  test('starts the time over when it is given one', () => {
    const id = say({ title: 'Bracket', stays: true })
    change(id, { stays: false, ms: 6000 })
    expect(open()[0]).toMatchObject({ clock: 2, ms: 6000, stays: false })
  })

  test('does nothing to one that was closed', () => {
    const id = say({ title: 'Bracket' })
    hush(id)
    change(id, { title: 'Back' })
    expect(list()[0].title).toBe('Bracket')
  })
})

describe('answer', () => {
  test('closes the message', () => {
    const id = say({ title: 'Open it' })
    answer(id, { label: 'Open', onPress: () => {} })
    expect(list()[0].leaving).toBe('answered')
  })

  test('keeps it when the press says so', () => {
    const id = say({ title: 'Open it' })
    answer(id, { label: 'Open', onPress: () => false })
    expect(open()).toHaveLength(1)
  })

  test('keeps it when the press made it say something else', () => {
    const id = say({ title: 'Update available' }, 'update')
    answer(id, {
      label: 'Restart',
      onPress: () => void say({ title: 'Downloading' }, 'update'),
    })
    expect(open()[0].title).toBe('Downloading')
  })
})

describe('toast', () => {
  test('a failure is loud and goes away by itself', () => {
    toast.error('Could not save')
    expect(open()[0]).toMatchObject({ look: 'need' })
    expect(open()[0].stays).toBeUndefined()
  })

  test('one that needs you stays', () => {
    toast.error('Order rejected', { needsYou: true })
    expect(open()[0]).toMatchObject({ needsYou: true, stays: true })
  })

  test('an endless one stays, and never gets an endless clock', () => {
    toast('Update available', { duration: Infinity })
    expect(open()[0].stays).toBe(true)
    expect(Number.isFinite(open()[0].ms)).toBe(true)
  })

  test('two choices go under the text', () => {
    toast('Updates ready', {
      action: { label: 'Restart now', onClick: () => {} },
      cancel: { label: 'Later', onClick: () => {} },
    })
    expect(open()[0].actions.map((a) => [a.below, a.quiet])).toEqual([
      [true, undefined],
      [true, true],
    ])
  })

  test('a section keeps its own mark', () => {
    const icon = () => null
    toast.success('Done', { icon, color: 'red', home: 'plugins' })
    expect(open()[0]).toMatchObject({ icon, color: 'red', home: 'plugins' })
  })
})
