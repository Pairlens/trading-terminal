// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

const two = (value: number) => String(value).padStart(2, '0')

/** `14:32`, local. A swap feed never spans a day boundary usefully. */
export function clockTime(ts: number, seconds = false): string {
  const date = new Date(ts)
  const time = `${two(date.getHours())}:${two(date.getMinutes())}`
  return seconds ? `${time}:${two(date.getSeconds())}` : time
}
