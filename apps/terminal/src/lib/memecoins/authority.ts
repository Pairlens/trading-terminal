// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Whether a token's deployer still holds a key to it.
 *
 * Revoked means BOTH authorities are gone. One revoked and one unknown is
 * unknown, and unknown is null: the mark beside a name is a claim, and the
 * safety pane makes the same refusal in words.
 */
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'

export function authorityOf(
  token: Pick<LaunchpadToken, 'audit'>,
): 'live' | 'revoked' | null {
  const mint = token.audit?.mintAuthorityDisabled
  const freeze = token.audit?.freezeAuthorityDisabled
  if (mint === false || freeze === false) return 'live'
  return mint === true && freeze === true ? 'revoked' : null
}
