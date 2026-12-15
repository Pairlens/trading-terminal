// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { PostHog } from 'posthog-js'

type AnalyticsClient = Pick<
  PostHog,
  | 'capture'
  | 'get_explicit_consent_status'
  | 'get_property'
  | 'has_opted_out_capturing'
  | 'identify'
  | 'opt_in_capturing'
  | 'opt_out_capturing'
  | 'register'
  | 'reset'
>

type Identity = string | null | undefined
type Event = [string, Record<string, unknown> | undefined, Date]

const QUEUE_LIMIT = 50

export function createAnalyticsLifecycle<TClient extends AnalyticsClient>({
  hasConsent,
  load,
}: {
  hasConsent: () => boolean
  load: () => Promise<(onLoaded: (client: TClient) => void) => void>
}) {
  let client: TClient | null = null
  let startup: Promise<void> | null = null
  let consentGeneration = 0
  let active = false
  // Only an in-memory view of the auth state. undefined is unresolved;
  // null means auth has resolved and the device is being used locally.
  let identity: Identity
  // The last identity auth actually answered with. Stays put while a later
  // check is pending, so the queue can tell a resumed session from a new one.
  let settled: Identity
  // Events that cannot be sent yet: the SDK is still loading, or auth has not
  // answered. Held with their own clock, because a slow session check can
  // sit here for a while and the flush must not restamp them.
  let queue: Array<Event> = []
  let superProps: Record<string, unknown> = {}

  function canCapture(): boolean {
    return identity !== undefined && hasConsent()
  }

  function activate(sdk: TClient): void {
    if (active || !canCapture()) return
    const consentWasGranted = sdk.get_explicit_consent_status() === 'granted'
    const previousUser = sdk.get_property('$user_id')
    if (previousUser && previousUser !== identity) {
      // Reset before identifying a different account, including when a
      // previous account was persisted across a reload.
      sdk.reset(true)
    }
    sdk.register(superProps)
    if (identity && previousUser !== identity) sdk.identify(identity)
    if (sdk.get_explicit_consent_status() !== 'granted') {
      // reset() clears SDK consent too. Restore it without emitting another
      // consent event when the Pairlens setting hasn't actually changed.
      sdk.opt_in_capturing(
        consentWasGranted ? { captureEventName: false } : undefined,
      )
    }
    active = !sdk.has_opted_out_capturing()
    const pending = queue
    queue = []
    for (const [name, properties, timestamp] of pending) {
      if (active && canCapture()) sdk.capture(name, properties, { timestamp })
    }
  }

  async function start(): Promise<void> {
    if (!canCapture()) return
    if (client) {
      activate(client)
      return
    }
    if (startup) return startup

    const generation = consentGeneration
    startup = Promise.resolve()
      .then(load)
      .then((initialize) => {
        if (generation !== consentGeneration || !canCapture()) return
        initialize((sdk) => {
          if (generation !== consentGeneration || !canCapture()) return
          client = sdk
          activate(sdk)
        })
      })
      // A blocked/failed analytics chunk must not interrupt the terminal.
      .catch(() => undefined)
      .finally(() => {
        startup = null
        // A regrant that arrived during the old import needs a new attempt.
        if (generation !== consentGeneration) return start()
      })
    return startup
  }

  function stop(): void {
    consentGeneration++
    queue = []
    active = false
    if (!client) return
    // reset() clears SDK consent, so opting out must be the last step.
    client.reset(true)
    client.opt_out_capturing()
  }

  function setIdentity(next: Identity): void {
    if (identity === next) return
    identity = next
    active = false
    // Pending again: hold what is queued until auth answers.
    if (next === undefined) return
    // What was queued while the check was pending belongs to whoever it
    // resolved to. Nothing crosses from one resolved session into another.
    if (settled !== undefined && settled !== next) queue = []
    settled = next
    void start()
  }

  async function getClient(): Promise<TClient | null> {
    await start()
    return active && canCapture() && !client?.has_opted_out_capturing()
      ? client
      : null
  }

  function capture(name: string, properties?: Record<string, unknown>): void {
    if (!hasConsent()) return
    if (client && identity !== undefined) {
      if (active && !client.has_opted_out_capturing()) {
        client.capture(name, properties)
      }
      return
    }
    // Every cold start mounts the terminal before the session check returns,
    // so dropping here would lose the first events of each session. Capped so
    // an App Server that never answers cannot grow it unbounded.
    if (queue.length < QUEUE_LIMIT) queue.push([name, properties, new Date()])
  }

  function register(props: Record<string, unknown>): void {
    superProps = { ...superProps, ...props }
    if (active && canCapture() && !client?.has_opted_out_capturing()) {
      client?.register(props)
    }
  }

  return { canCapture, start, stop, setIdentity, getClient, capture, register }
}
