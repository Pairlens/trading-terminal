// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
type Entry = { pluginId: string; service: unknown }

/**
 * VS Code-style service registry for cross-plugin communication.
 *
 * Plugins register named services (e.g. 'chart-actions') that other
 * plugins can discover and call. One service answers to a name: the last one
 * registered (with a console warning if a different plugin takes it over).
 * When that one goes, the one before it answers again: closing one of two
 * charts must not leave a board with a chart that nobody can find. Registering
 * the same service once more brings it to the front.
 */
export class ServiceRegistry {
  /** Newest last. */
  private services = new Map<string, Array<Entry>>()
  private listeners = new Map<string, Set<() => void>>()

  register(pluginId: string, name: string, service: unknown): () => void {
    const there = this.services.get(name) ?? []
    const existing = there.at(-1)
    if (existing && existing.pluginId !== pluginId) {
      console.warn(
        `[ServiceRegistry] Service '${name}' overwritten by '${pluginId}' (was '${existing.pluginId}')`,
      )
    }
    const mine = (entry: Entry) =>
      entry.pluginId === pluginId && entry.service === service
    this.services.set(name, [
      ...there.filter((entry) => !mine(entry)),
      { pluginId, service },
    ])
    this.notify(name)

    return () => this.drop(name, mine)
  }

  get<T>(name: string): T | null {
    const entry = this.services.get(name)?.at(-1)
    return entry ? (entry.service as T) : null
  }

  /** Everything registered under a name, the one that answers to it first. */
  getAll<T>(name: string): Array<T> {
    const entries = this.services.get(name) ?? []
    return entries.map((entry) => entry.service as T).reverse()
  }

  unregisterAll(pluginId: string): void {
    for (const name of [...this.services.keys()]) {
      this.drop(name, (entry) => entry.pluginId === pluginId)
    }
  }

  private drop(name: string, gone: (entry: Entry) => boolean): void {
    const there = this.services.get(name)
    if (!there?.some(gone)) return
    const left = there.filter((entry) => !gone(entry))
    if (left.length > 0) this.services.set(name, left)
    else this.services.delete(name)
    this.notify(name)
  }

  onChange(name: string, callback: () => void): () => void {
    let set = this.listeners.get(name)
    if (!set) {
      set = new Set()
      this.listeners.set(name, set)
    }
    set.add(callback)
    return () => {
      set.delete(callback)
      if (set.size === 0 && this.listeners.get(name) === set) {
        this.listeners.delete(name)
      }
    }
  }

  private notify(name: string): void {
    const set = this.listeners.get(name)
    if (set) {
      for (const cb of set) cb()
    }
  }
}
