// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Reading along: the page stays with the block that is being written until
 * somebody scrolls. The button is beside the report, or at the foot of a
 * phone, and the block is in it.
 */
import { create } from 'zustand'

const usePressed = create<{ id: string | null; times: number }>(() => ({
  id: null,
  times: 0,
}))

export const followWriting = (id: string): void =>
  usePressed.setState(({ times }) => ({ id, times: times + 1 }))

/** Goes up with every press. Zero: nobody asked for it. */
export const useFollowsWriting = (id: string): number =>
  usePressed((state) => (state.id === id ? state.times : 0))
