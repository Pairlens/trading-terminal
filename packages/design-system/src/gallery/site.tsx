// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import '../styles/site.css'
import './gallery.css'

import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'

import logo from '../../logo/logo-on-light.svg?url'
import binance from '../../../../apps/marketing/public/logos/binance.webp'
import coinbase from '../../../../apps/marketing/public/logos/coinbase.webp'
import kraken from '../../../../apps/marketing/public/logos/kraken.webp'
import alpaca from '../../../../apps/marketing/public/logos/alpaca.webp'
import jupiter from '../../../../apps/marketing/public/logos/jupiter.webp'
import * as ds from '../index.ts'
import { ASSET_ORDER, FIELDS, code } from '../classes.ts'
import { Bar, LANGUAGES, Picker, useChoice, useMode } from './chrome.tsx'
import type { Language } from './chrome.tsx'

const LOGOS = { binance, coinbase, kraken, alpaca, jupiter }
const ASSET_NAMES = {
  spot: 'Spot',
  stocks: 'Stocks',
  perp: 'Perps',
  dex: 'On-chain',
  prediction: 'Predictions',
  memecoin: 'Memecoins',
  nft: 'NFTs',
}
const ASKS = [
  {
    value: 'plan',
    label: 'Plan a trade',
    hue: 'iris',
    say: 'Plan a long on Bitcoin with a stop',
  },
  {
    value: 'python',
    label: 'Write Python',
    hue: 'gold',
    say: 'Write me a SuperTrend in Python',
  },
  {
    value: 'funding',
    label: 'Compare funding',
    hue: 'orange',
    say: 'Who pays the most to short Bitcoin?',
  },
  {
    value: 'odds',
    label: 'Check the odds',
    hue: 'cyan',
    say: 'What are the odds of a Fed hike?',
  },
] as const

function Ask() {
  const [pick, setPick] = useState<(typeof ASKS)[number]['value']>('plan')
  const [text, setText] = useState('')
  const current = ASKS.find((ask) => ask.value === pick) ?? ASKS[0]
  return (
    <div className="g-stack">
      <ds.AskBox
        className="g-wide"
        label="Ask your AI"
        sendLabel="Send the request"
        placeholder={current.say}
        hue={current.hue}
        value={text}
        onValueChange={setText}
        onSend={() => setText('')}
      >
        <button type="button" className="pds-ask-pick">
          Claude <ds.PickIcon />
        </button>
      </ds.AskBox>
      <ds.ChipGroup
        label="Requests to try"
        options={ASKS}
        value={pick}
        onValueChange={setPick}
      />
    </div>
  )
}

function Site() {
  const mode = useMode()
  const [language, setLanguage] = useChoice<Language>('lang', 'en')
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])
  const [question, answer] = LANGUAGES[language]
  return (
    <>
      <Bar>
        <b>Design system: the site</b>
        {mode}
        <Picker
          label="Language"
          value={language}
          options={Object.keys(LANGUAGES) as Array<Language>}
          onChange={setLanguage}
        />
        <a href="/terminal.html">The terminal</a>
      </Bar>

      <ds.Ground on="cyan" as="div">
        <ds.SiteHeader
          logo={<ds.Logo open />}
          links={[
            {
              label: 'Features',
              pages: [
                {
                  label: 'Your AI',
                  href: '#ai',
                  hue: 'iris',
                  text: 'Ask for what you want to see.',
                  span: 5,
                },
                {
                  label: 'Plugins',
                  href: '#plugins',
                  hue: 'magenta',
                  text: 'Add what you need.',
                  span: 4,
                },
                {
                  label: 'Headless',
                  href: '#headless',
                  text: 'Without a window.',
                  span: 3,
                },
              ],
              more: [{ label: 'Everything it does', href: '#features' }],
            },
            { label: 'Charts', href: '#charts', hue: 'green' },
            { label: 'Docs', href: '#docs', current: true },
          ]}
          github={{ href: '#github', stars: 31 }}
        >
          <ds.Button size="small" href="#launch">
            Launch in browser
          </ds.Button>
        </ds.SiteHeader>
        <div className="pds-band">
          <ds.Answer as="h1" question={question}>
            {answer}
          </ds.Answer>
          <ds.Lead>
            A stop closes the trade at the price you chose. You see that number
            before you send anything.
          </ds.Lead>
        </div>
      </ds.Ground>

      <ds.Ground on="page" band>
        <Ask />
      </ds.Ground>

      <ds.Ground on="cream" band>
        <div className="pds-row" style={{ justifyContent: 'space-between' }}>
          <ds.Answer question="What can I trade?">Bitcoin. Apple.</ds.Answer>
          <ds.PauseButton label="Pause the asset classes" />
        </div>
        <br />
        <ds.AssetColumns
          auto
          columns={ASSET_ORDER.map((asset) => ({
            asset,
            name: ASSET_NAMES[asset],
            text: 'Each venue is connected straight from your machine.',
            children: (
              <ds.Logos>
                {Object.entries(LOGOS).map(([name, src]) => (
                  <ds.LogoTile key={name} src={src} alt={name} size={46} />
                ))}
              </ds.Logos>
            ),
          }))}
        />
        <br />
        <ds.Switch
          label="Crypto"
          note="14 exchanges"
          hue="gold"
          defaultChecked
        />
        <ds.Switch
          label="Predictions"
          note="2 venues"
          hue="cyan"
          defaultChecked
        />
        <ds.Switch
          label="NFTs"
          note="6 chains"
          hue="asset-nft"
          defaultChecked
        />
        <ds.Switch label="Memecoins" note="Off" hue="magenta" />
      </ds.Ground>

      <ds.Ground on="iris" band>
        <ds.Answer largest question="What is the catch?">
          No catch.
        </ds.Answer>
        <ds.Lead>
          There is no paid tier, and Pairlens adds no commission to your trades.
        </ds.Lead>
        <br />
        <ds.Receipt
          className="g-receipt"
          logo={<img src={logo} alt="Pairlens" width={190} />}
          note="Trading terminal"
          lines={[
            { label: '1 trading terminal', amount: '0.00' },
            { label: '7 asset classes', amount: '0.00' },
            { label: 'Commission per trade', amount: '0.00' },
          ]}
          total={{ label: 'Total', amount: '0.00' }}
        />
        <ds.Button data-pds-print="">Print it again</ds.Button>
        <br />
        <br />
        <ds.FactList
          facts={[
            { promise: 'It is free.', proof: 'There is no paid tier.' },
            {
              promise: 'Keys stay home.',
              proof: 'In the system keychain, or in a vault in your browser.',
            },
          ]}
        />
      </ds.Ground>

      <ds.Ground on="page" band>
        <ds.Wall>
          <ds.Tile
            title="Python that draws on the chart"
            text="numpy, pandas and 82 indicator functions."
            hue="gold"
            span={7}
            picture={<div style={{ height: 180 }} />}
            corner={
              <ds.TileCorner label="Move this tile">
                <ds.GripIcon />
              </ds.TileCorner>
            }
          />
          <ds.Tile
            title="Exits wired to the order"
            text="Take profits and a stop, as steps you can read."
            hue="green"
            span={5}
            href="#exits"
          />
          {(['orange', 'cyan', 'magenta'] as const).map((name) => (
            <ds.Tile
              key={name}
              title="Bring your own AI"
              hue={name}
              span={4}
              tags={['A key', 'A sign-in', 'Your own machine']}
            />
          ))}
        </ds.Wall>
      </ds.Ground>

      <ds.Ground on="magenta" band>
        <div className="pds-row" style={{ gap: 70 }}>
          <ds.PhoneFrame>
            <div style={{ height: 520 }} />
          </ds.PhoneFrame>
          <ds.Sticker
            code={
              <svg viewBox="0 0 10 10" shapeRendering="crispEdges">
                <path
                  fill="currentColor"
                  d="M1 1h3v3h-3zM6 1h3v3h-3zM1 6h3v3h-3zM6 6h1v1h-1zM8 8h1v1h-1z"
                />
              </svg>
            }
          >
            Point your camera here
          </ds.Sticker>
        </div>
      </ds.Ground>

      <ds.Ground on="page" band className="g-stack">
        <ds.Step number={1}>Open the terminal</ds.Step>
        <ds.Step number={2}>Find an asset</ds.Step>
        <ds.CodeBlock copyText="bun add @pairlens/fast-financial-charts">
          <span className={code.quiet}>$ </span>bun add{' '}
          <span className={code.string}>@pairlens/fast-financial-charts</span>
          {'\n'}
          <span className={code.key}>import</span> {'{ FastFinancialChart }'}{' '}
          <span className={code.key}>from</span>{' '}
          <span className={code.string}>
            '@pairlens/fast-financial-charts-react'
          </span>
        </ds.CodeBlock>
        <ds.Callout title="Your keys stay put">
          Pairlens has no server that could hold your secrets.
        </ds.Callout>
        <div className="pds-row">
          <ds.Keys>
            <ds.Key aria-label="Command">⌘</ds.Key>
            <ds.Key>K</ds.Key>
          </ds.Keys>
          <span className="pds-quiet">or Ctrl and K on Windows and Linux</span>
        </div>
        <ds.Title>Straight answers.</ds.Title>
        <ds.Faq
          className="g-wide"
          items={[
            {
              question: 'Do I need an account?',
              answer:
                'No. Open the terminal and look at any chart. Sign in only if you want your drawings on another device.',
            },
            {
              question: 'Where are my keys kept?',
              answer:
                'On your own device. Pairlens has no server that could hold them.',
            },
            { question: 'What does it cost?', answer: 'Nothing.' },
          ]}
        />
      </ds.Ground>

      {FIELDS.map((name) => (
        <ds.Ground key={name} on={name} band className="pds-row">
          <ds.Bubble>On {name}</ds.Bubble>
          <ds.Button>Main</ds.Button>
          <ds.Button variant="second">Second</ds.Button>
          <ds.Button disabled>Not yet</ds.Button>
          <ds.RoundButton label="Close">
            <ds.CloseIcon />
          </ds.RoundButton>
          <ds.ChipGroup
            label="Example"
            defaultValue="a"
            options={[
              { value: 'a', label: 'Chosen' },
              { value: 'b', label: 'Not chosen' },
            ]}
          />
        </ds.Ground>
      ))}

      <ds.Ground on="page" band className="g-stack">
        <ds.Bubble>Where do I start?</ds.Bubble>
        <ds.LaunchBlock
          className="g-wide"
          browserHref="#browser"
          desktopHref="#desktop"
        />
      </ds.Ground>
      <ds.LegalFooter
        heading="Risk disclosure & terms"
        body={[
          'The site passes LEGAL_DISCLAIMER here, word for word. This package holds no copy of it.',
        ]}
        links={[
          { label: 'Privacy Policy', href: '#privacy' },
          { label: 'Terms & Conditions', href: '#terms' },
          { label: 'Licensing', href: '#licensing' },
        ]}
      />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<Site />)
