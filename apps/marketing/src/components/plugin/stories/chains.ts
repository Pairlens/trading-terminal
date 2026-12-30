// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The six chains you can swap on, in words that fit one of them only.
import type { Named, Question } from '../page'

export interface ChainStory {
  /** The chain, where the plugin is called after something else. */
  chain: string
  /** Its address inside the terminal, and the coin in the photo. */
  token: string
  coin: string
  /** What the network is paid in. */
  gas: string
  router: string
  ask: string
  lead: string
  quirk: Named
  faq: ReadonlyArray<Question>
  near: ReadonlyArray<string>
}

export const CHAINS: Record<string, ChainStory> = {
  'jupiter-dex-connector': {
    chain: 'Solana',
    token: 'So11111111111111111111111111111111111111112-USDC',
    coin: 'SOL',
    gas: 'SOL',
    router: 'Jupiter',
    ask: 'Where do Solana coins trade?',
    lead: 'In hundreds of small pools. Jupiter looks through all of them for the best price, and Pairlens puts a chart, the live trades and a buy button on top.',
    quirk: {
      name: 'Swaps the bots cannot see',
      text: 'Bots read the public queue and jump ahead of big swaps. Send yours through a private lane, straight to the block builders, and they never see it coming.',
    },
    faq: [
      {
        question: 'Can I buy a coin that launched a minute ago?',
        answer:
          'Yes, as soon as Jupiter can route to it, launchpad coins included. Look at the Token safety panel first: it says whether somebody can still print more of the coin, and who holds most of it.',
      },
      {
        question: 'Which Solana wallet do I need?',
        answer:
          'Any wallet that can show you its private key, such as Phantom or Solflare. Make a new one for trading and only put in what you plan to use.',
      },
      {
        question: 'Can I leave a limit order?',
        answer:
          'Yes. It rests with Jupiter and fills at your price. There is no stop-loss on chain, so Pairlens refuses one rather than pretending.',
      },
    ],
    near: [
      'pairlens-memecoins',
      'helius-rpc-provider',
      'lifi-bridge-connector',
      'pairlens-dex',
    ],
  },
  'ethereum-dex-connector': {
    chain: 'Ethereum',
    token: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2-USDC',
    coin: 'WETH',
    gas: 'ETH',
    router: 'KyberSwap',
    ask: 'Where did DeFi start?',
    lead: 'The biggest pools are still here. Swap any token from your own wallet, with the price impact and the gas on the ticket before you sign.',
    quirk: {
      name: 'Deep pools, dear gas',
      text: 'Ethereum gives the best price on a big swap and takes a real fee on a small one. The chain ladder shows when Base or Arbitrum leaves you with more.',
    },
    faq: [
      {
        question: 'Which wallet do I need?',
        answer:
          'Any wallet that can show you its private key, such as MetaMask or Rabby. The same key works on Ethereum, Base, Arbitrum, BNB Chain and Polygon, so you add it once.',
      },
      {
        question: 'Does it use Uniswap?',
        answer:
          'When Uniswap has the best price, yes. KyberSwap compares the exchanges on Ethereum for every swap and can split yours over several of them. The Route panel shows where it goes.',
      },
    ],
    near: [
      'base-dex-connector',
      'arbitrum-dex-connector',
      'lifi-bridge-connector',
      'pairlens-dex',
    ],
  },
  'base-dex-connector': {
    chain: 'Base',
    token: '0x940181a94A35A4569E4529A3CDfB74e38FD98631-USDC',
    coin: 'AERO',
    gas: 'ETH',
    router: 'KyberSwap',
    ask: 'Which chain did Coinbase build?',
    lead: 'The one where a swap costs cents. Trade its tokens from your own wallet, with charts, live trades and the pool behind every price.',
    quirk: {
      name: 'Coinbase is the door',
      text: 'Coinbase sends ETH and USDC straight to Base, so your wallet is ready without a bridge. Pick Base as the network when you withdraw.',
    },
    faq: [
      {
        question: 'Do I need a Coinbase account for Base?',
        answer:
          'No. Base is a public chain, and any wallet works on it. A Coinbase account only makes it easier to get coins there.',
      },
      {
        question: 'What do I pay for gas on Base?',
        answer:
          'ETH, the same coin as on Ethereum, but usually a few cents at most. Keep a little of it in the wallet or nothing can be sent.',
      },
    ],
    near: [
      'coinbase-market-connector',
      'arbitrum-dex-connector',
      'lifi-bridge-connector',
      'pairlens-dex',
    ],
  },
  'arbitrum-dex-connector': {
    chain: 'Arbitrum',
    token: '0x912CE59144191C1204E64559FE8253a0e49E6548-USDC',
    coin: 'ARB',
    gas: 'ETH',
    router: 'KyberSwap',
    ask: 'Ethereum, but cheaper?',
    lead: 'Same wallet, same address, same kind of pools, and a swap for cents. A lot of the serious on-chain money moved here for exactly that.',
    quirk: {
      name: 'Try your pool position here',
      text: 'Adding to a pool, claiming the fees and taking your coins out are three transactions. On Arbitrum that is small change, so practising is cheap.',
    },
    faq: [
      {
        question: 'How do I get coins to Arbitrum?',
        answer:
          'Many exchanges let you withdraw straight to Arbitrum. From another chain, use the LI.FI plugin: it finds a bridge, shows what arrives, and tracks the transfer.',
      },
      {
        question: 'What do I pay for gas on Arbitrum?',
        answer:
          'ETH. It has to be on Arbitrum itself: ETH in the same wallet on Ethereum does not count.',
      },
    ],
    near: [
      'ethereum-dex-connector',
      'base-dex-connector',
      'lifi-bridge-connector',
      'pairlens-dex',
    ],
  },
  'bsc-dex-connector': {
    chain: 'BNB Chain',
    token: '0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82-USDT',
    coin: 'CAKE',
    gas: 'BNB',
    router: 'KyberSwap',
    ask: 'Where is PancakeSwap?',
    lead: 'On the chain that Binance started. Swap its tokens from your own wallet, and let the router decide which pool gives you the most.',
    quirk: {
      name: 'Its dollars are USDT',
      text: 'On most chains the busy pools count in USDC. Here it is USDT and BNB, so that is what to bring.',
    },
    faq: [
      {
        question: 'Is BNB Chain the same as BSC?',
        answer:
          'Yes. BNB Smart Chain was called Binance Smart Chain, or BSC, until 2022, and many tools still write it that way.',
      },
      {
        question: 'Do I need a Binance account?',
        answer:
          'No. It is a public chain, and any wallet works on it, such as MetaMask or Trust Wallet. Binance is just an easy place to withdraw BNB from.',
      },
    ],
    near: [
      'binance-market-connector',
      'ethereum-dex-connector',
      'lifi-bridge-connector',
      'pairlens-dex',
    ],
  },
  'polygon-dex-connector': {
    chain: 'Polygon',
    token: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270-USDC',
    coin: 'WPOL',
    gas: 'POL',
    router: 'KyberSwap',
    ask: 'Which chain does Polymarket run on?',
    lead: 'The one where a swap costs less than a cent. Turn what you have into the dollars that prediction markets take, or trade the tokens that live here.',
    quirk: {
      name: 'Dollars for Polymarket',
      text: 'Polymarket runs on Polygon. Swap what you have into USDC here, deposit it at polymarket.com, and the same wallet trades the prediction board.',
    },
    faq: [
      {
        question: 'What happened to MATIC?',
        answer:
          'It became POL in 2024. Gas on Polygon is paid in POL, and you need a little of it before you can swap anything.',
      },
      {
        question: 'Which wallet do I need?',
        answer:
          'Any wallet that can show you its private key, such as MetaMask. If you already added one for Ethereum, it works here too: it is the same address.',
      },
    ],
    near: [
      'polymarket-market-connector',
      'ethereum-dex-connector',
      'lifi-bridge-connector',
      'pairlens-dex',
    ],
  },
}
