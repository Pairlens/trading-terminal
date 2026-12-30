// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which version "Restart & update" installs. The message can wait for days and
 * the next release may come out meanwhile, so what counts is what the feed says
 * at the press. The updater plugin's own code runs here; only the Rust side
 * behind it is played.
 */
import { beforeEach, describe, expect, test } from 'bun:test'
import { mockIPC } from '@tauri-apps/api/mocks'

import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

const storage = installBrowserGlobals()
Object.assign(window, { crypto })

/** What stands behind the updater: the feed, and the files it names. */
const shell = {
  /** The newest release, `null` when that is this one, or why nobody knows. */
  feed: null as string | null | Error,
  downloads: true,
  /** Set to keep a check waiting for its answer. */
  slow: null as Promise<void> | null,
  timeouts: [] as Array<number | undefined>,
  /** One per release that was found, as the Rust side keeps them. */
  found: [] as Array<string>,
  installed: [] as Array<string>,
  restarts: 0,
}

mockIPC(async (command, sent) => {
  const args = sent as { rid: number; timeout?: number }
  switch (command) {
    case 'plugin:updater|check': {
      shell.timeouts.push(args.timeout)
      const { feed } = shell
      if (shell.slow) await shell.slow
      if (feed instanceof Error) throw feed.message
      if (feed === null) return null
      const rid = shell.found.push(feed) - 1
      return { rid, currentVersion: '0.15.0', version: feed, rawJson: {} }
    }
    case 'plugin:updater|download_and_install':
      if (!shell.downloads) throw 'error sending request for url'
      shell.installed.push(shell.found[args.rid])
      return null
    case 'plugin:process|restart':
      shell.restarts++
      // The app would be gone now. This one lives on for the next test, so it
      // is told no, which is what makes an updater ready to be asked again.
      throw 'still here'
    default:
      return null
  }
})

const { checkForUpdates, installNewest } = await import('../updater')
const { UPDATE_MESSAGE } = await import('../update-prompt')
const { answer, hush, useMessagesStore } = await import('../messages')
const { setRequiredVersion, setUpdateRun, useUpdateStore } =
  await import('@/stores/update-store')

const shown = () =>
  useMessagesStore
    .getState()
    .messages.find((m) => m.id === UPDATE_MESSAGE && !m.leaving)

async function until(done: () => boolean) {
  while (!done()) await Bun.sleep(1)
}

/** It restarts, or says how it went. However long this machine takes. */
const over = () =>
  until(() =>
    ['idle', 'not-ready', 'failed'].includes(
      useUpdateStore.getState().run.step,
    ),
  )

/** The app finds `version` and says so. */
async function offered(version: string) {
  shell.feed = version
  await checkForUpdates()
  expect(shown()).toMatchObject({ detail: `Pairlens ${version}` })
}

const pressButton = () => answer(UPDATE_MESSAGE, shown()!.actions[0])

async function press() {
  pressButton()
  await over()
}

/** Presses it and holds back the answer of the feed. */
async function pressAndLook() {
  let answered = () => {}
  shell.slow = new Promise((resolve) => (answered = resolve))
  const looks = shell.timeouts.length
  pressButton()
  await until(() => shell.timeouts.length > looks)
  return async () => {
    answered()
    await over()
  }
}

beforeEach(() => {
  Object.assign(shell, {
    feed: null,
    downloads: true,
    slow: null,
    timeouts: [],
    found: [],
    installed: [],
    restarts: 0,
  })
  storage.clear()
  useMessagesStore.setState({ messages: [] })
  setRequiredVersion(null)
  setUpdateRun({ step: 'idle' })
})

describe('pressing "Restart & update"', () => {
  test('installs the version it was offered for while that is the newest', async () => {
    await offered('0.16.0')
    await press()
    expect(shell.installed).toEqual(['0.16.0'])
    expect(shell.restarts).toBe(1)
  })

  test('goes straight to one that came out while the message waited', async () => {
    await offered('0.16.0')
    shell.feed = '0.16.1'
    await press()
    expect(shell.installed).toEqual(['0.16.1'])
    expect(shell.restarts).toBe(1)
  })

  test('installs the one it had when nobody answers which is the newest', async () => {
    await offered('0.16.0')
    shell.feed = new Error('operation timed out')
    await press()
    expect(shell.installed).toEqual(['0.16.0'])
    // The wait has an end, or a dead connection would hold the update up.
    expect(shell.timeouts.at(-1)).toBeGreaterThan(0)
  })

  test('says that it failed when there is no connection at all', async () => {
    await offered('0.16.0')
    shell.feed = new Error('no connection')
    shell.downloads = false
    await press()
    expect(shell.installed).toEqual([])
    expect(shown()).toMatchObject({ look: 'need', title: 'Update failed' })
    expect(useUpdateStore.getState().run).toEqual({ step: 'failed' })

    // And it can be pressed again once there is one.
    shell.downloads = true
    await offered('0.16.1')
    await press()
    expect(shell.installed).toEqual(['0.16.1'])
  })

  test('does not install a release that was taken back', async () => {
    await offered('0.16.0')
    shell.feed = null
    await press()
    expect(shell.installed).toEqual([])
    expect(shown()).toMatchObject({ title: "You're on the latest version." })
    expect(useUpdateStore.getState().run).toEqual({ step: 'idle' })
  })

  test('is busy while it looks, and nothing offers the update a second time', async () => {
    await offered('0.16.0')
    const feedAnswers = await pressAndLook()
    expect(shown()).toMatchObject({ title: 'Update available', actions: [] })

    // The check that runs every few hours, right in that moment.
    const looks = shell.timeouts.length
    await checkForUpdates()
    await installNewest()
    expect(shell.timeouts).toHaveLength(looks)
    expect(shown()?.actions).toEqual([])

    await feedAnswers()
    expect(shell.installed).toEqual(['0.16.0'])
  })

  test('closing it while it looks is not "not today"', async () => {
    await offered('0.16.0')
    const feedAnswers = await pressAndLook()
    hush(UPDATE_MESSAGE, 'closed')
    shell.downloads = false
    await feedAnswers()

    useMessagesStore.setState({ messages: [] })
    shell.slow = null
    await offered('0.16.0')
  })
})

describe('an update the account asks for', () => {
  test('installs the newest there is', async () => {
    setRequiredVersion('0.16.0')
    shell.feed = '0.16.1'
    await installNewest()
    expect(shell.installed).toEqual(['0.16.1'])
  })

  test('says so when there is none to be had yet', async () => {
    setRequiredVersion('0.17.0')
    await installNewest()
    expect(shown()).toMatchObject({ title: 'The new version is not out yet' })
    expect(useUpdateStore.getState().run).toEqual({ step: 'not-ready' })
  })
})
