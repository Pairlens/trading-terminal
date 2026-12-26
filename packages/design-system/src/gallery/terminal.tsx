// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import '../styles/terminal.css'
import './gallery.css'

import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'

import * as ds from '../index.ts'
import { ASSET_ORDER, code, fieldAt } from '../classes.ts'
import {
  Bar,
  LANGUAGES,
  Picker,
  useChoice,
  useMode,
  useTheme,
} from './chrome.tsx'
import { loadThemes } from './themes.ts'
import type { Language } from './chrome.tsx'

const DEFAULT_THEME = 'default'
const themes = await loadThemes()

const ASSET_NAMES = {
  spot: 'Spot',
  stocks: 'Stocks',
  perp: 'Perps',
  dex: 'On-chain',
  prediction: 'Predictions',
  memecoin: 'Memecoins',
  nft: 'NFTs',
}

/** Quiet: what a person sees for eight hours. */
function Board() {
  const [asset, setAsset] = useState<(typeof ASSET_ORDER)[number]>('spot')
  return (
    <div className="g-board">
      <div className="pds-panel g-pane">
        <ds.Logo glasses peek="rest" asset={asset} className="g-logo" />
        <ds.ChipGroup
          label="Asset classes"
          value={asset}
          onValueChange={setAsset}
          options={ASSET_ORDER.map((value) => ({
            value,
            label: ASSET_NAMES[value],
            icon: <ds.StarIcon size={14} />,
            hue: `asset-${value}` as const,
          }))}
        />
        <div className="g-rows">
          {ASSET_ORDER.map((row, index) => (
            <div key={row}>
              <ds.AssetBadge asset={row} style={{ justifySelf: 'start' }}>
                {ASSET_NAMES[row]}
              </ds.AssetBadge>
              <span>{(45325 / (index + 1)).toFixed(2)}</span>
              <span className={index % 2 ? 'pds-down' : 'pds-up'}>
                {index % 2 ? '-1.42%' : '+2.08%'}
              </span>
              <span className="pds-quiet">1.2B</span>
            </div>
          ))}
        </div>
        <ds.ChipGroup
          label="Timeframe"
          calm
          size="small"
          defaultValue="1h"
          options={['5m', '15m', '1h', '4h', '1d'].map((value) => ({
            value,
            label: value,
          }))}
        />
        <div className="pds-row">
          <ds.Button>Save</ds.Button>
          <ds.Button variant="second">Cancel</ds.Button>
          <ds.Button size="small">Small</ds.Button>
          <ds.Button disabled>Not yet</ds.Button>
          <ds.RoundButton label="Close" size="small">
            <ds.CloseIcon size={12} />
          </ds.RoundButton>
        </div>
      </div>
      <div className="pds-panel g-pane">
        <ds.Title as="h3">Buy Bitcoin with both exits set</ds.Title>
        <dl className="pds-well g-well" style={{ margin: 0 }}>
          <dt>Buy at</dt>
          <dd>45,325.00</dd>
          <dt>Stop loss</dt>
          <dd className="pds-down">44,100.00</dd>
          <dt>Take profit</dt>
          <dd className="pds-up">50,700.00</dd>
        </dl>
        <div className="g-two">
          <ds.Button size="large" variant="second">
            Cancel
          </ds.Button>
          <ds.Button size="large" variant="buy">
            Confirm buy
          </ds.Button>
        </div>
        <ds.Button size="large" variant="sell">
          Confirm sell
        </ds.Button>
        <ds.Button size="large" variant="solid">
          Place paper order
        </ds.Button>
      </div>
    </div>
  )
}

/** Medium and loud: what a person sees when they arrive or decide. */
function Moments({ language }: { language: Language }) {
  const [text, setText] = useState('')
  const [question, answer] = LANGUAGES[language]
  return (
    <>
      <div className="g-board">
        <div className="pds-panel g-pane">
          <ds.Answer question={question}>{answer}</ds.Answer>
          <ds.Lead className="pds-quiet">
            Set a rule once and let the terminal watch it for you.
          </ds.Lead>
          <ds.Wall>
            {[
              'Funding alert',
              'Price ladder',
              'Daily report',
              'Risk check',
            ].map((title, index) => (
              <ds.Tile
                key={title}
                title={title}
                hue={fieldAt(index, { money: true })}
                text="Tells you when it matters."
                span={3}
                tags={['3 steps']}
                onClick={() => {}}
              />
            ))}
          </ds.Wall>
        </div>
        <div className="pds-panel g-pane">
          <ds.AskBox
            label="Ask your AI"
            sendLabel="Send"
            placeholder="What moved Bitcoin today?"
            value={text}
            onValueChange={setText}
            onSend={() => setText('')}
          />
          <ds.Switch
            label="Perps"
            note="5 venues"
            hue="asset-perp"
            defaultChecked
          />
          <ds.Switch
            label="NFTs"
            note="2 sources"
            hue="asset-nft"
            defaultChecked
          />
          <ds.Switch label="Memecoins" note="Off" hue="asset-memecoin" />
          <ds.Switch label="Plain" defaultChecked />
          <div className="pds-row">
            <ds.Keys>
              <ds.Key aria-label="Command">⌘</ds.Key>
              <ds.Key>J</ds.Key>
            </ds.Keys>
          </div>
        </div>
      </div>
      <div className="g-board">
        <div className="g-gate pds-panel">
          <ds.Ground on="cyan" as="div">
            <ds.Answer>Where do you live?</ds.Answer>
            <ds.Lead>Some venues do not serve every country.</ds.Lead>
          </ds.Ground>
          <div className="pds-row" style={{ justifyContent: 'flex-end' }}>
            <ds.Button variant="second">Not now</ds.Button>
            <ds.Button>Continue</ds.Button>
          </div>
        </div>
        <ds.CodeBlock>
          <span className={code.key}>def</span> compute(ctx):{'\n'}
          {'  '}
          <span className={code.key}>return</span> ta.ema(ctx.close,{' '}
          <span className={code.number}>21</span>)
        </ds.CodeBlock>
      </div>
      <ds.Ground on="magenta" as="div" band>
        <ds.Answer largest question="What else can it do?">
          Plenty.
        </ds.Answer>
      </ds.Ground>
    </>
  )
}

function Terminal() {
  const mode = useMode()
  const [name, setName] = useChoice<string>('theme', DEFAULT_THEME)
  const [shell, setShell] = useChoice<'desktop' | 'mobile'>('shell', 'desktop')
  const [language, setLanguage] = useChoice<Language>('lang', 'en')
  useTheme(themes.find((theme) => theme.id === name) ?? null)
  useEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dataset.viewport = shell
  }, [language, shell])
  return (
    <>
      <Bar>
        <b>Design system: the terminal</b>
        {mode}
        <Picker
          label="Theme"
          value={name}
          options={[DEFAULT_THEME, ...themes.map((theme) => theme.id)]}
          onChange={setName}
        />
        <Picker
          label="Shell"
          value={shell}
          options={['desktop', 'mobile']}
          onChange={setShell}
        />
        <Picker
          label="Language"
          value={language}
          options={Object.keys(LANGUAGES) as Array<Language>}
          onChange={setLanguage}
        />
        <a href="/">The site</a>
      </Bar>
      <br />
      <Board />
      <Moments language={language} />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<Terminal />)
