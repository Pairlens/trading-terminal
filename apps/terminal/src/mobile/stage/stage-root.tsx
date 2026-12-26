// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The element everything on the phone stands in, and the moment a tab changes.
 *
 * A move between two tabs has to start from where things were, and React only
 * tells a class component about that moment: `getSnapshotBeforeUpdate` runs
 * after the new tab is worked out and before a single element has changed.
 * That is the whole reason this one is a class. It measures there, and plays
 * the move as soon as the new tab is in the document, before it is painted.
 */
import { Component, createRef } from 'react'
import { StageMoves } from './stage-moves'
import type { ReactNode, RefObject } from 'react'
import type { MobileTab } from '../mobile-focus-context'
import type { StageMeasure } from './stage-moves'

type StageRootProps = {
  tab: MobileTab
  /** Everything else that moves the price or the sheet, in one word. */
  pose: string
  /** The strip on top is there, and everything stands below it. */
  banner: boolean
  movesRef: RefObject<StageMoves | null>
  /** The old tab may leave the stage after this long. */
  onPlayed: (ms: number) => void
  children: ReactNode
}

export class StageRoot extends Component<
  StageRootProps,
  object,
  StageMeasure | null
> {
  private readonly root = createRef<HTMLDivElement>()

  override componentDidMount(): void {
    if (this.root.current) {
      this.props.movesRef.current = new StageMoves(this.root.current)
    }
  }

  override getSnapshotBeforeUpdate(prev: StageRootProps): StageMeasure | null {
    const { movesRef, pose, tab } = this.props
    return prev.tab !== tab || prev.pose !== pose
      ? (movesRef.current?.measure() ?? null)
      : null
  }

  override componentDidUpdate(
    prev: StageRootProps,
    _state: object,
    before: StageMeasure | null,
  ): void {
    const { movesRef, onPlayed, tab } = this.props
    const moves = movesRef.current
    if (!moves || !before) return
    if (prev.tab === tab) moves.repose(tab, before)
    else onPlayed(moves.play(prev.tab, tab, before))
  }

  override componentWillUnmount(): void {
    this.props.movesRef.current?.stop()
  }

  override render(): ReactNode {
    return (
      <div
        className="pl-mobile-root relative h-svh w-full overflow-hidden bg-background"
        data-banner={this.props.banner ? '' : undefined}
        data-terminal-shell=""
        onPointerDownCapture={(event) =>
          this.props.movesRef.current?.notePress(event.target)
        }
        ref={this.root}
      >
        {this.props.children}
      </div>
    )
  }
}
