// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What this device changed and the account has not taken yet.
 *
 * Written down, one key per change, so that it outlives the window: a setting
 * changed a second before closing, or while the server was away, is sent the
 * next time. Without the note it was only ever sent when somebody changed that
 * same setting again, and a plugin switched off here came back on, because the
 * account still said on.
 *
 * A note belongs to one account. Somebody else signing in on this device drops
 * it: what one person changed is not sent to the account of another.
 */

const PREFIX = 'pairlens:sync-unsent:'
const PLUGIN = 'plugin:'

type Note = { user: string; at: number }

let user: string | null = null
const listeners = new Set<() => void>()

function read(name: string): Note | null {
  try {
    const raw = localStorage.getItem(`${PREFIX}${name}`)
    const note = raw ? (JSON.parse(raw) as Partial<Note> | null) : null
    if (typeof note?.user !== 'string' || typeof note.at !== 'number')
      return null
    return { user: note.user, at: note.at }
  } catch {
    return null
  }
}

function drop(name: string): void {
  try {
    localStorage.removeItem(`${PREFIX}${name}`)
  } catch {
    // It is sent once more than it had to be.
  }
}

/** Every note there is, read first because dropping one moves the others. */
function names(): Array<string> {
  const found: Array<string> = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(PREFIX)) found.push(key.slice(PREFIX.length))
  }
  return found
}

/** Whose changes these are from now on. Null while nobody is signed in. */
export function sendFor(userId: string | null): void {
  user = userId
  if (userId === null) return
  for (const name of names()) {
    if (read(name)?.user !== userId) drop(name)
  }
}

/** Signed out there is no account that waits for anything. */
export function noteUnsent(name: string, at: number = Date.now()): void {
  if (user === null) return
  try {
    localStorage.setItem(
      `${PREFIX}${name}`,
      JSON.stringify({ user, at } satisfies Note),
    )
  } catch {
    // No room: it is still sent, only not after a restart.
  }
}

/**
 * The account has it. With `at`, only that change of it: one made while the
 * request was on its way is still to be sent.
 */
export function noteSent(name: string, at?: number): void {
  if (at !== undefined && read(name)?.at !== at) return
  drop(name)
}

/** The settings that wait, and when each one was changed. */
export function unsentSettings(): Array<{ key: string; at: number }> {
  return names()
    .filter((name) => !name.startsWith(PLUGIN))
    .flatMap((key) => {
      const note = read(key)
      return note ? [{ key, at: note.at }] : []
    })
}

// ── Plugins ──────────────────────────────────────────────────────────
//
// Whether one is on, and its settings. They are sent from where they are
// switched (`api.setPluginState`), not by the coordinator, and the account
// keeps no time for them, so this note is all that says who is right.

export function unsentPlugins(): Array<string> {
  return names()
    .filter((name) => name.startsWith(PLUGIN))
    .map((name) => name.slice(PLUGIN.length))
}

/** Sends one, and remembers it for as long as the account has not taken it. */
export async function sendPlugin<T>(
  pluginId: string,
  send: () => Promise<T>,
): Promise<T> {
  const name = `${PLUGIN}${pluginId}`
  const at = Date.now()
  noteUnsent(name, at)
  const answer = await send()
  noteSent(name, at)
  return answer
}

/** One that was just switched was not taken. The coordinator does it again. */
export function tellUnsent(): void {
  for (const listener of [...listeners]) listener()
}

export function onUnsent(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
