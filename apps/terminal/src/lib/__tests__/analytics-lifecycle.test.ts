// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { createAnalyticsLifecycle } from '@/lib/analytics-lifecycle'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function setup(persistedUser?: string, granted = false) {
  let consent = false
  let user = persistedUser
  let capturing = granted
  const calls: Array<string> = []
  // The timestamp each capture was sent with; undefined means "now".
  const stamps: Array<Date | undefined> = []
  const sdk = {
    capture: (
      name: string,
      _properties?: Record<string, unknown>,
      options?: { timestamp?: Date },
    ) => {
      calls.push(`capture:${name}:${user ?? 'local'}`)
      stamps.push(options?.timestamp)
      return undefined
    },
    get_explicit_consent_status: () =>
      capturing ? ('granted' as const) : ('denied' as const),
    get_property: (name: string) => (name === '$user_id' ? user : undefined),
    has_opted_out_capturing: () => !capturing,
    identify: (id: string) => {
      user = id
      calls.push(`identify:${id}`)
    },
    opt_in_capturing: (options?: {
      captureEventName?: false | string | null
    }) => {
      capturing = true
      calls.push(options?.captureEventName === false ? 'resume' : 'opt-in')
    },
    opt_out_capturing: () => {
      capturing = false
      calls.push('opt-out')
    },
    register: () => undefined,
    reset: (rotate?: boolean) => {
      user = undefined
      capturing = false
      calls.push(`reset:${rotate}`)
    },
  }
  const importGate =
    deferred<(loaded: (instance: typeof sdk) => void) => void>()
  const lifecycle = createAnalyticsLifecycle({
    hasConsent: () => consent,
    load: () => {
      calls.push('load')
      return importGate.promise
    },
  })
  return {
    calls,
    stamps,
    lifecycle,
    enable: () => {
      consent = true
      return lifecycle.start()
    },
    disable: () => {
      consent = false
      lifecycle.stop()
    },
    resolveImport: () => {
      importGate.resolve((loaded) => {
        calls.push('init')
        loaded(sdk)
      })
    },
  }
}

describe('analytics consent and SDK startup', () => {
  test('does not load or buffer before explicit consent', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    lifecycle.setIdentity('account')
    lifecycle.capture('before')
    expect(await lifecycle.getClient()).toBeNull()
    expect(calls).toEqual([])

    const starting = enable()
    lifecycle.capture('onboarding_completed')
    resolveImport()
    await starting
    expect(calls).toEqual([
      'load',
      'init',
      'identify:account',
      'opt-in',
      'capture:onboarding_completed:account',
    ])
  })

  test('drops queued events and does not initialize on revocation during import', async () => {
    const { lifecycle, calls, enable, disable, resolveImport } = setup()
    lifecycle.setIdentity('account')
    const starting = enable()
    lifecycle.capture('discard')
    await Promise.resolve()
    disable()
    resolveImport()
    await starting
    expect(calls).toEqual(['load'])
    expect(await lifecycle.getClient()).toBeNull()
  })

  test('load aborted by revocation restarts on regrant without the old queue', async () => {
    const { lifecycle, calls, enable, disable, resolveImport } = setup()
    lifecycle.setIdentity('account')
    const starting = enable()
    lifecycle.capture('discard')
    disable()
    const resuming = enable()
    lifecycle.capture('keep')
    resolveImport()
    await Promise.all([starting, resuming])
    expect(calls).toEqual([
      'load',
      'load',
      'init',
      'identify:account',
      'opt-in',
      'capture:keep:account',
    ])
  })

  test('rechecks the stored setting even before an off notification', async () => {
    let consent = true
    let initialized = false
    const importing = deferred<() => void>()
    const lifecycle = createAnalyticsLifecycle({
      hasConsent: () => consent,
      load: () => importing.promise,
    })
    lifecycle.setIdentity(null)
    const starting = lifecycle.start()
    consent = false
    importing.resolve(() => {
      initialized = true
    })
    await starting
    expect(initialized).toBe(false)
    expect(lifecycle.canCapture()).toBe(false)
  })

  test('revocation rotates a loaded identity and regrant identifies before capture', async () => {
    const { lifecycle, calls, enable, disable, resolveImport } = setup()
    lifecycle.setIdentity('account')
    const starting = enable()
    resolveImport()
    await starting
    disable()
    lifecycle.capture('discard')
    expect(await lifecycle.getClient()).toBeNull()
    await enable()
    lifecycle.capture('keep')
    expect(calls.slice(4)).toEqual([
      'reset:true',
      'opt-out',
      'identify:account',
      'opt-in',
      'capture:keep:account',
    ])
  })
})

describe('analytics session boundaries', () => {
  test('holds events while auth is pending and sends them as the resolved guest', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    await enable()
    // The terminal mounts before the session check returns.
    lifecycle.capture('workspace_opened')
    expect(calls).toEqual([])
    lifecycle.setIdentity(null)
    lifecycle.capture('onboarding_completed')
    resolveImport()
    expect(await lifecycle.getClient()).not.toBeNull()
    expect(calls).toEqual([
      'load',
      'init',
      'opt-in',
      'capture:workspace_opened:local',
      'capture:onboarding_completed:local',
    ])
  })

  test('identifies before sending what was held during a signed-in cold start', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    const starting = enable()
    lifecycle.capture('workspace_opened')
    lifecycle.setIdentity('account')
    resolveImport()
    await starting
    expect(await lifecycle.getClient()).not.toBeNull()
    expect(calls).toEqual([
      'load',
      'init',
      'identify:account',
      'opt-in',
      'capture:workspace_opened:account',
    ])
  })

  test('never holds an event without consent, pending auth or not', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    lifecycle.capture('before consent')
    const starting = enable()
    lifecycle.setIdentity(null)
    resolveImport()
    await starting
    expect(await lifecycle.getClient()).not.toBeNull()
    expect(calls).toEqual(['load', 'init', 'opt-in'])
  })

  test('revocation drops what was held while auth was pending', async () => {
    const { lifecycle, calls, enable, disable, resolveImport } = setup()
    await enable()
    lifecycle.capture('discard')
    disable()
    const resuming = enable()
    lifecycle.setIdentity(null)
    resolveImport()
    await resuming
    expect(await lifecycle.getClient()).not.toBeNull()
    expect(calls).toEqual(['load', 'init', 'opt-in'])
  })

  test('a session recheck during import does not wipe the queue', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    lifecycle.setIdentity(null)
    const starting = enable()
    lifecycle.capture('workspace_opened')
    // A signed-out session reads as pending again on every refetch.
    lifecycle.setIdentity(undefined)
    lifecycle.capture('layout_snapshot')
    lifecycle.setIdentity(null)
    resolveImport()
    await starting
    expect(await lifecycle.getClient()).not.toBeNull()
    expect(calls).toEqual([
      'load',
      'init',
      'opt-in',
      'capture:workspace_opened:local',
      'capture:layout_snapshot:local',
    ])
  })

  test('holds events across a recheck that resolves to the same session', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    lifecycle.setIdentity('account')
    const starting = enable()
    resolveImport()
    await starting
    lifecycle.setIdentity(undefined)
    lifecycle.capture('held')
    expect(await lifecycle.getClient()).toBeNull()
    expect(calls.slice(4)).toEqual([])
    lifecycle.setIdentity('account')
    lifecycle.capture('live')
    // Same account: no reset, no second identify, no second consent event.
    expect(calls.slice(4)).toEqual([
      'capture:held:account',
      'capture:live:account',
    ])
  })

  test('drops held events when a recheck resolves to a different session', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    lifecycle.setIdentity('old')
    const starting = enable()
    resolveImport()
    await starting
    lifecycle.setIdentity(undefined)
    lifecycle.capture('discard')
    lifecycle.setIdentity('current')
    lifecycle.capture('keep')
    expect(calls.slice(4)).toEqual([
      'reset:true',
      'identify:current',
      'resume',
      'capture:keep:current',
    ])
  })

  test('sends a held event with the time it happened, not the flush time', async () => {
    const { lifecycle, stamps, enable, resolveImport } = setup()
    await enable()
    const before = Date.now()
    lifecycle.capture('held')
    const after = Date.now()
    lifecycle.setIdentity(null)
    resolveImport()
    expect(await lifecycle.getClient()).not.toBeNull()
    lifecycle.capture('live')
    expect(stamps).toHaveLength(2)
    expect(stamps[0]?.getTime()).toBeGreaterThanOrEqual(before)
    expect(stamps[0]?.getTime()).toBeLessThanOrEqual(after)
    expect(stamps[1]).toBeUndefined()
  })

  test('caps what it holds while auth never answers', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    await enable()
    for (let i = 0; i < 60; i++) lifecycle.capture(`event-${i}`)
    lifecycle.setIdentity(null)
    resolveImport()
    expect(await lifecycle.getClient()).not.toBeNull()
    const sent = calls.filter((call) => call.startsWith('capture:'))
    expect(sent).toHaveLength(50)
    expect(sent[0]).toBe('capture:event-0:local')
    expect(sent[49]).toBe('capture:event-49:local')
  })

  test('drops the previous account queue when accounts switch during import', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    lifecycle.setIdentity('old')
    const starting = enable()
    lifecycle.capture('discard')
    lifecycle.setIdentity('current')
    lifecycle.capture('keep')
    resolveImport()
    await starting
    expect(calls).toEqual([
      'load',
      'init',
      'identify:current',
      'opt-in',
      'capture:keep:current',
    ])
  })

  test('drops the previous account queue on sign-out during import', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    lifecycle.setIdentity('old')
    const starting = enable()
    lifecycle.capture('discard')
    lifecycle.setIdentity(null)
    lifecycle.capture('keep')
    resolveImport()
    await starting
    expect(calls).toEqual(['load', 'init', 'opt-in', 'capture:keep:local'])
  })

  test('resets a different persisted account before the first event', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup('old', true)
    lifecycle.setIdentity('current')
    const starting = enable()
    lifecycle.capture('first')
    resolveImport()
    await starting
    expect(calls).toEqual([
      'load',
      'init',
      'reset:true',
      'identify:current',
      'resume',
      'capture:first:current',
    ])
  })

  test('signs in after startup, ignores duplicate identity, and rotates on sign-out', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    lifecycle.setIdentity(null)
    const starting = enable()
    resolveImport()
    await starting
    lifecycle.capture('guest')
    lifecycle.setIdentity('current')
    lifecycle.setIdentity('current')
    lifecycle.capture('signed-in')
    lifecycle.setIdentity(null)
    lifecycle.capture('signed-out')
    expect(calls.slice(3)).toEqual([
      'capture:guest:local',
      'identify:current',
      'capture:signed-in:current',
      'reset:true',
      'resume',
      'capture:signed-out:local',
    ])
  })
})
