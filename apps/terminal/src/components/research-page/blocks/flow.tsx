// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Follow the money: who pays it on the left, whom it pays on the right. */
import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { AskInstrument } from '@/lib/research/ask'
import type { FlowBlock, FlowSide } from '@/lib/research/report'
import type { ResearchSource } from '@/lib/research/web'
import { Cites, Column } from '@/components/research-page/kit'
import { useResearchShell } from '@/components/research-page/shell'
import { SymbolMark, memberBySymbol } from '@/components/research-page/thing'

type Pipe = { d: string; weight: number; paid: boolean }

/** The pipes between the boxes, drawn from where the boxes ended up. */
function usePipes({ payers, suppliers }: FlowBlock) {
  const ref = useRef<HTMLDivElement>(null)
  const [pipes, setPipes] = useState<Array<Pipe>>([])
  useLayoutEffect(() => {
    const frame = ref.current
    if (!frame) return
    const draw = () => {
      const from = frame.getBoundingClientRect()
      const centre = frame
        .querySelector('[data-centre]')
        ?.getBoundingClientRect()
      if (!centre) return
      const side = (name: string, nodes: FlowSide, paid: boolean) =>
        [...frame.querySelectorAll(`[data-side='${name}']`)].map((node, i) => {
          const box = node.getBoundingClientRect()
          const x1 = (paid ? box.right : centre.right) - from.left
          const x2 = (paid ? centre.left : box.left) - from.left
          const at = box.top + box.height / 2 - from.top
          // They meet spread over the middle of it, not in one point.
          const share = nodes.length > 1 ? i / (nodes.length - 1) - 0.5 : 0
          const meet =
            centre.top +
            centre.height / 2 -
            from.top +
            share * centre.height * 0.5
          const [y1, y2] = paid ? [at, meet] : [meet, at]
          const bend = (x2 - x1) / 2
          return {
            d: `M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`,
            weight: nodes[i]?.weight ?? 1,
            paid,
          }
        })
      setPipes([
        ...side('payer', payers, true),
        ...side('supplier', suppliers, false),
      ])
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [payers, suppliers])
  return { ref, pipes }
}

export function FlowView({
  block,
  members,
  sources,
}: {
  block: FlowBlock
  members: ReadonlyArray<AskInstrument>
  sources: ReadonlyArray<ResearchSource>
}) {
  const { t } = useTranslation()
  const { openChart } = useResearchShell()
  const { ref, pipes } = usePipes(block)
  const { title, note, centre, payers, suppliers, cited } = block

  const side = (nodes: FlowSide, name: 'payer' | 'supplier') =>
    nodes.map(({ name: who, symbol, note: what }) => {
      const known = memberBySymbol(members, symbol)
      const inside = (
        <>
          <SymbolMark symbol={symbol} name={who} members={members} size={34} />
          <span>
            <b>{who}</b>
            {what ? <small>{what}</small> : null}
          </span>
        </>
      )
      return known ? (
        <button
          key={who}
          type="button"
          className="rs-node"
          data-side={name}
          onClick={() => openChart(known.ref)}
        >
          {inside}
        </button>
      ) : (
        <div key={who} className="rs-node" data-side={name}>
          {inside}
        </div>
      )
    })

  return (
    <Column title={title}>
      <div className="rs-flow" ref={ref}>
        <svg aria-hidden>
          {pipes.map(({ d, weight, paid }) => (
            <path
              key={d}
              d={d}
              fill="none"
              stroke={
                paid
                  ? 'color-mix(in srgb, var(--section-research) 70%, var(--card))'
                  : 'var(--lip)'
              }
              strokeWidth={paid ? weight * 5 : weight * 2 + 1}
            />
          ))}
        </svg>
        <div>
          {payers.length > 0 ? (
            <Fragment>
              <h3>{t('researchPage.block.payers', { name: centre.name })}</h3>
              {side(payers, 'payer')}
            </Fragment>
          ) : null}
        </div>
        <div>
          <div className="rs-node" data-centre="">
            <SymbolMark
              symbol={centre.symbol}
              name={centre.name}
              members={members}
              size={44}
            />
            <span>
              <b>{centre.name}</b>
              {centre.note ? <small>{centre.note}</small> : null}
            </span>
          </div>
        </div>
        <div>
          {suppliers.length > 0 ? (
            <Fragment>
              <h3>
                {t('researchPage.block.suppliers', { name: centre.name })}
              </h3>
              {side(suppliers, 'supplier')}
            </Fragment>
          ) : null}
        </div>
      </div>
      {note ? <p className="rs-foot mt-3.5">{note}</p> : null}
      <Cites cited={cited} sources={sources} />
    </Column>
  )
}
