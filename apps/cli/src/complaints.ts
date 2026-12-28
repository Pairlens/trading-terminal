// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Connectors tell their troubles to `console.warn` and try again. In a window
 * that is right. Here it would put loose text next to the JSON, and the
 * command would wait without saying for what, so they are kept and the last
 * one goes into the error.
 */
const heard: Array<string> = []

export function listenForComplaints(): void {
  console.warn = (...words: Array<unknown>) => {
    heard.push(words.map(String).join(' '))
  }
}

export function lastComplaint(): string | undefined {
  return heard.at(-1)
}
