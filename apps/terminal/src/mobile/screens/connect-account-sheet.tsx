// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Connect an account: which window opens first, and what closing the last one
 * means. The windows themselves are the Accounts page's own (`ConnectDialogs`)
 * and fill the screen here. Building them again as mobile chrome would fork
 * the one screen in the product where a mistake means a user's API key.
 *
 * Opened from two places, both landing here: Settings → Accounts → Add
 * account (no venue, so it starts at the type picker), and the Trade panel's
 * connect card. That card sends a VENUE for an exchange or broker and a CHAIN
 * for a DEX: the two credentials are different objects, and a chain that took
 * the venue path would open an API-key wizard with no wallet form behind it.
 */
import { memo, useCallback, useEffect, useMemo, useRef } from 'react'

import { useMobileActions, useMobileFocus } from '../mobile-focus-context'
import type { MobileOverlay } from '../mobile-focus-context'
import type { MarketRef } from '@pairlens/shared/market-ref'
import { ConnectDialogs } from '@/components/accounts/connect-dialogs'
import { useConnectWizardState } from '@/hooks/use-connect-wizard-state'

type ConnectAccountSheetProps = {
  overlay: Extract<MobileOverlay, { kind: 'connect' }>
  onClose: () => void
}

export default memo(function ConnectAccountSheet({
  overlay,
  onClose,
}: ConnectAccountSheetProps) {
  const flow = useConnectWizardState({ initialMarket: overlay.market })
  const { setFocusedVenue, setFocusedPair, selectTab } = useMobileActions()
  const { focusedClass, focusedVenue, focusedPair } = useMobileFocus()
  const { openForMarket, openForChain, openTypePicker } = flow

  // Once, on mount: reopening after a close is what `onClose` is for.
  const openedRef = useRef(false)
  useEffect(() => {
    if (openedRef.current) return
    openedRef.current = true
    if (overlay.chain) openForChain(overlay.chain)
    else if (overlay.market) openForMarket(overlay.market)
    else openTypePicker()
  }, [
    overlay.chain,
    overlay.market,
    openForChain,
    openForMarket,
    openTypePicker,
  ])

  // When the last dialog closes, the overlay is done. The enrollment gate is
  // part of the flow, so it counts as open; without that the overlay would pop
  // out from under the user mid-enrollment and take the resume closure with it.
  // So does the passkey offer, which comes after everything else has closed.
  //
  // `wasOpen` is what keeps this from firing on the first frame: the opening
  // effect above runs AFTER the render that computed `anyOpen`, so on mount
  // nothing is open yet and a naive check would close the overlay it just
  // opened. It also covers the vault detour, where the first dialog to appear
  // is the enrollment gate a tick later.
  // `gateBusy` covers the gap between one dialog closing and the next opening
  // while the vault check runs — see the flag's own note in the hook.
  const anyOpen =
    flow.showTypePicker ||
    flow.showForm ||
    flow.showCryptoForm ||
    flow.enrollOpen ||
    flow.unlockOpen ||
    flow.passkeyNudgeVenue !== null ||
    flow.gateBusy
  const wasOpenRef = useRef(false)
  useEffect(() => {
    if (anyOpen) {
      wasOpenRef.current = true
      return
    }
    if (wasOpenRef.current) onClose()
  }, [anyOpen, onClose])

  // "Start trading" goes back to the ticket that asked for the account. The
  // market behind this sheet stays as it is when the account trades there.
  const here = useMemo(
    () => ({ cls: focusedClass, market: focusedVenue, id: focusedPair }),
    [focusedClass, focusedVenue, focusedPair],
  )
  const trade = useCallback(
    (ref: MarketRef | null) => {
      if (ref && ref.market !== here.market) {
        setFocusedVenue(ref.market)
        setFocusedPair(ref.id, ref.cls)
      }
      selectTab(ref ? 'trade' : 'discover')
    },
    [here, selectTab, setFocusedPair, setFocusedVenue],
  )

  return <ConnectDialogs flow={flow} onTrade={trade} here={here} />
})
