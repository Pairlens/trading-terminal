// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import * as React from 'react'

/** How many open dialogs hold each sheet inert. */
const dialogsAbove = new WeakMap<HTMLElement, number>()

/**
 * Make vaul bottom sheets inert for the lifetime of the calling component.
 *
 * vaul 1.1.2 never forwards `modal={false}` to its internal Radix dialog, so
 * every open bottom sheet keeps a live Radix focus trap whose document-level
 * listeners drag focus back into the sheet the moment anything outside it is
 * focused. Base-ui dialogs (this library) never join Radix's focus-scope
 * stack, so a dialog opened ABOVE a sheet gets robbed: its text fields take a
 * caret for one tick and lose it — on iOS that reads as "the keyboard never
 * opens". `inert` makes the trap's `focus()` a silent no-op.
 *
 * Call ONLY from a component that mounts while the dialog is OPEN — i.e. from
 * inside the popup, never from the `*Content` wrapper. A `<Dialog open={false}>`
 * still mounts its `DialogContent` component, so a hook call up there inerts
 * every sheet on the screen for as long as the closed dialog is rendered: the
 * signed-out co-pilot panel renders a closed `SignInDialog`, and the whole
 * sheet — CTA included — stopped responding to touch. Taps fell through to the
 * chart's dismiss layer, which reads on device as "the button does nothing".
 *
 * One dialog often opens while the last one is still fading out. A sheet stays
 * inert until every dialog above it is gone: when the first to close gave it
 * back, someone connecting their first account on a phone could not type the
 * key, because the vault dialog before it had just closed.
 *
 * Sheets already inert (their own swap machinery) are left alone and NOT
 * un-inerted on cleanup.
 */
export function useReleaseSheetFocusTraps(): void {
  React.useEffect(() => {
    if (typeof document === 'undefined') return
    const sheets = Array.from(
      document.querySelectorAll<HTMLElement>('[data-vaul-drawer]'),
    ).filter((sheet) => dialogsAbove.has(sheet) || !sheet.hasAttribute('inert'))
    for (const sheet of sheets) {
      dialogsAbove.set(sheet, (dialogsAbove.get(sheet) ?? 0) + 1)
      sheet.setAttribute('inert', '')
    }
    return () => {
      for (const sheet of sheets) {
        const left = (dialogsAbove.get(sheet) ?? 1) - 1
        if (left > 0) {
          dialogsAbove.set(sheet, left)
          continue
        }
        dialogsAbove.delete(sheet)
        sheet.removeAttribute('inert')
      }
    }
  }, [])
}

/**
 * The hook as a render-nothing child, so its lifetime is the POPUP's and not
 * the wrapper's. Mounted as the first child of a dialog popup: child effects
 * run before the parent's, so the sheets are inert before base-ui moves focus.
 */
export function ReleaseSheetFocusTraps(): null {
  useReleaseSheetFocusTraps()
  return null
}
