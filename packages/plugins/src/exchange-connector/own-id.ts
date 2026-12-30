// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** An order's own id, in the one spelling every venue takes or shortens. */
export function newClientOrderId(): string {
  return crypto.randomUUID().replace(/-/g, '')
}
