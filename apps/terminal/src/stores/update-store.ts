// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What is known about updating this window: whether the account asks for a
 * newer version, and how far an update that was started has come.
 *
 * Two kinds of update exist. A RECOMMENDED one is every release: one message
 * that can be put away for a day (`lib/update-prompt.ts`). A MANDATORY one is
 * the App Server refusing accounts to versions older than its minimum, which
 * is what `required` holds. Only the account is behind it, so nothing here may
 * ever stand in front of a chart or an order.
 */
import { create } from 'zustand'

export type UpdateRun =
  | { step: 'idle' }
  | { step: 'checking' }
  | { step: 'downloading'; percent: number | null }
  | { step: 'installing' }
  /** Nothing to update to yet: the release is not out where we looked. */
  | { step: 'not-ready' }
  | { step: 'failed' }

type UpdateStore = {
  /** The oldest version the account accepts, while this one is older. */
  required: string | null
  run: UpdateRun
}

export const useUpdateStore = create<UpdateStore>(() => ({
  required: null,
  run: { step: 'idle' },
}))

export function setUpdateRun(run: UpdateRun): void {
  useUpdateStore.setState({ run })
}

/** The App Server refused this version, or stopped refusing it. */
export function setRequiredVersion(required: string | null): void {
  if (useUpdateStore.getState().required === required) return
  useUpdateStore.setState({ required })
}

export function useUpdateRequired(): boolean {
  return useUpdateStore((s) => s.required !== null)
}
