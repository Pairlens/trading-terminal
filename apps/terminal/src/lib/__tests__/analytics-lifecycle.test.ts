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
  const sdk = {
    capture: (name: string) => {
      calls.push(`capture:${name}:${user ?? 'local'}`)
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
  test('waits for known auth state and respects a local guest', async () => {
    const { lifecycle, calls, enable, resolveImport } = setup()
    await enable()
    lifecycle.capture('while unresolved')
    expect(calls).toEqual([])
    lifecycle.setIdentity(null)
    lifecycle.capture('onboarding_completed')
    resolveImport()
    expect(await lifecycle.getClient()).not.toBeNull()
    expect(calls).toEqual([
      'load',
      'init',
      'opt-in',
      'capture:onboarding_completed:local',
    ])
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
