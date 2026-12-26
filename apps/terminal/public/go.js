// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// Sends a visitor on to a venue's sign-up page (served next to go.html).
//
// The App Server says where that page is, for the affiliate whose link this
// browser opened first. Nobody gets stuck here: with no answer, the visitor
// goes to the venue's public sign-up page.
//
// The venue is looked up in this list and never read as an address, so a link
// to this page cannot send anybody anywhere else.
;(function (window, document, location) {
  'use strict'

  const APP_SERVER = 'https://api.pairlens.finance'
  const PATIENCE_MS = 4000

  // Names and public pages of AFFILIATE_VENUES in packages/shared. A test
  // fails when the two differ.
  const VENUES = {
    okx: ['OKX', 'https://www.okx.com/account/register'],
    binance: ['Binance', 'https://accounts.binance.com/register'],
    bybit: ['ByBit', 'https://www.bybit.com/register'],
    bitvavo: ['Bitvavo', 'https://account.bitvavo.com/create'],
    mexc: ['MEXC', 'https://www.mexc.com/register'],
    kucoin: ['KuCoin', 'https://www.kucoin.com/ucenter/signup'],
    gate: ['Gate', 'https://www.gate.com/signup'],
    bitget: ['Bitget', 'https://www.bitget.com/register'],
    coinbase: ['Coinbase', 'https://www.coinbase.com/signup'],
    kraken: ['Kraken', 'https://www.kraken.com/sign-up'],
    htx: ['HTX', 'https://www.htx.com/register'],
    cryptocom: ['Crypto.com', 'https://crypto.com/exchange/register'],
    bitfinex: ['Bitfinex', 'https://www.bitfinex.com/sign-up'],
    upbit: ['Upbit', 'https://upbit.com/signup'],
    alpaca: ['Alpaca', 'https://app.alpaca.markets/signup'],
  }

  const venue = new URLSearchParams(location.search).get('venue')
  if (!Object.keys(VENUES).includes(venue)) {
    location.replace('/')
    return
  }
  const [name, publicPage] = VENUES[venue]

  document.title = name
  document.getElementById('name').textContent = name
  document.getElementById('logo').src =
    '/posters/' + venue + '-market-connector.png'

  function affiliate() {
    try {
      return window.localStorage.getItem('pairlens.referral-code')
    } catch {
      return null // Storage is blocked, so no link was remembered either.
    }
  }

  async function signUpPage() {
    const ref = affiliate()
    const response = await window.fetch(
      APP_SERVER +
        '/api/affiliate-links' +
        (ref ? '?ref=' + encodeURIComponent(ref) : ''),
      { credentials: 'omit', signal: AbortSignal.timeout(PATIENCE_MS) },
    )
    const { links } = await response.json()
    const { url } = links[venue]
    return url.startsWith('https://') ? url : publicPage
  }

  // `replace`, so Back on the venue's page does not land here again.
  signUpPage()
    .catch(() => publicPage)
    .then((url) => location.replace(url))
})(window, document, location)
