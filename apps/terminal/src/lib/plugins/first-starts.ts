// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The first start of a plugin's new version.
 *
 * An update is downloaded while the version before it runs, and takes its place
 * at the next start. Whether it works here is known only then, so the version
 * before it is kept until the new one has started, and is the plugin again when
 * it does not. Without this a broken update left its owner with no plugin.
 */
import { setLedgerVersion } from './plugin-ledger'
import type { PluginManager } from '@pairlens/plugin-system'
import type { PluginModule, PluginModuleLoader } from './plugin-module-loader'
import { pluginTitle } from '@/lib/plugin-text'
import { noteDidNotStart } from '@/stores/plugin-updates-store'

export type StayedOn = {
  pluginId: string
  name: string
  /** The version that runs. */
  version: string
}

export class FirstStarts {
  /** Installed in this start, and not active yet. */
  private trials = new Map<
    string,
    { version: string | null; code: PluginModule }
  >()

  constructor(
    private loader: PluginModuleLoader,
    private manager: PluginManager,
    private tell: (what: StayedOn) => void,
  ) {}

  /**
   * The code to install for a plugin: its newest version, or the one before
   * when a new one does not even load. Null when nothing on this device does.
   */
  async load(pluginId: string): Promise<PluginModule | null> {
    const trial = await this.loader.onTrial(pluginId)
    if (!trial) return this.loader.loadCached(pluginId)

    const newest = await this.loader.loadCached(pluginId).catch(() => null)
    if (newest) {
      this.trials.set(pluginId, { version: trial.version, code: newest })
      return newest
    }
    const earlier = await this.earlierOf(pluginId)
    if (earlier) await this.stayOn(earlier, trial.version)
    return earlier
  }

  /** The plugin is active. */
  async started(pluginId: string): Promise<void> {
    const trial = this.trials.get(pluginId)
    if (!trial) return
    this.trials.delete(pluginId)
    setLedgerVersion(pluginId, trial.code.manifest.version)
    await this.loader.trialPassed(pluginId)
  }

  /**
   * The plugin did not become active. When it was the first start of a new
   * version, try the one before it. `true` when that one runs now.
   *
   * When that one does not start either, the cause is something else (a missing
   * key, no connection), so the new version stays and the next start is its
   * first again.
   */
  async didNotStart(
    pluginId: string,
    config: Record<string, unknown>,
  ): Promise<boolean> {
    const trial = this.trials.get(pluginId)
    if (!trial) return false
    this.trials.delete(pluginId)

    const earlier = await this.earlierOf(pluginId).catch(() => null)
    if (!earlier) return false
    try {
      await this.manager.installAndActivate(
        earlier.manifest,
        earlier.factory,
        config,
      )
    } catch {
      earlier.dispose?.()
      return false
    }
    trial.code.dispose?.()
    await this.stayOn(earlier, trial.version)
    return true
  }

  /** Another window may have put it back already, so it can be either copy. */
  private async earlierOf(pluginId: string): Promise<PluginModule | null> {
    return (
      (await this.loader.loadCached(pluginId, undefined, 'earlier')) ??
      ((await this.loader.onTrial(pluginId))
        ? null
        : await this.loader.loadCached(pluginId))
    )
  }

  private async stayOn(
    { manifest }: PluginModule,
    refused: string | null,
  ): Promise<void> {
    await this.loader.trialFailed(manifest.id)
    if (refused) noteDidNotStart(manifest.id, refused)
    this.tell({
      pluginId: manifest.id,
      name: pluginTitle(manifest),
      version: manifest.version,
    })
  }
}
