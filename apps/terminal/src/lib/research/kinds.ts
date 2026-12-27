// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What kind of coin, and what kind of stock.
 *
 * The class of an instrument says where it trades, and not what it is. BTC,
 * USDC and DOGE are all `spot`, and there is not one question that is a good
 * one for all three: nobody earns money with bitcoin, nobody reads the chart
 * of a dollar, and a dog has no revenue. No venue publishes it either, so it
 * is written down here for the ones that people trade. One that is not on the
 * list is "a coin", whose first question is what it is for.
 */
import type { InstrumentClass } from '@pairlens/shared/market-ref'

export type CoinKind =
  /** Money of its own, which nobody runs: BTC, LTC, XMR. */
  | 'money'
  /** A chain that others build on: ETH, SOL, XRP. */
  | 'network'
  /** The coin of something that charges for a service: HYPE, UNI, AAVE. */
  | 'project'
  /** Meant to be worth a dollar or a euro: USDT, USDC, EURC. */
  | 'stable'
  /** Somebody keeps metal for it: PAXG, XAUT. */
  | 'metal'
  | 'meme'
  /** No coin at all: a currency, gold itself, oil. */
  | 'macro'
  | 'coin'

const words = (list: string) => list.trim().split(/\s+/)

const LISTS: Record<Exclude<CoinKind, 'coin'>, ReadonlyArray<string>> = {
  money: words(`
    BTC XBT BCH BSV LTC XMR ZEC DASH DCR KAS DGB RVN XEC XNO NANO BTG ZEN FIRO
  `),
  network: words(`
    ETH SOL BNB XRP ADA AVAX DOT TRX TON NEAR ATOM ALGO XLM HBAR SUI APT ETC ICP
    EGLD XTZ FTM S SEI INJ TIA KAVA CELO ROSE MINA VET QTUM NEO EOS A IOTA FLOW
    CFX ZIL KLAY KAIA BERA MON XPL ARB OP MATIC POL STRK ZK MNT LINEA IMX METIS
    MANTA SCR BLAST TAIKO MOVE IP STX CORE ASTR GLMR KSM ONE WAVES XDC THETA CKB
    FIL AR TAO CRO OSMO DYM KDA
  `),
  project: words(`
    HYPE UNI AAVE MKR SKY LDO CRV CVX GMX DYDX JUP RAY CAKE PENDLE ENA ONDO LINK
    COMP SNX SUSHI 1INCH BAL YFI MORPHO AERO VELO ETHFI EIGEN JTO PYTH GRT ENS
    RENDER RNDR FET AKT HNT RUNE KMNO ORCA DRIFT CETUS PUMP W ZRO AXL SAFE SSV
    RPL FXS SPK ASTER LIT VIRTUAL BAT OKB BGB GT KCS LEO MX HTX NEXO OGN QNT ZRX
    LRC ANKR LPT WOO API3 UMA BLUR LQTY RSR SYRUP DEXE AAVEGOTCHI XVS JOE STG
  `),
  stable: words(`
    USDT USDC DAI USDS FDUSD TUSD USDE PYUSD USDP GUSD LUSD USDD USD1 RLUSD USDG
    BUSD USDQ USDR XUSD BFUSD USDB CUSD SUSD CRVUSD GHO USD0 AUSD FRXUSD USDF
    USDTB USDY EURC EURT EURS EURI EURR EURQ EURCV AEUR XSGD GYEN
  `),
  metal: words('PAXG XAUT KAU KAG'),
  meme: words(`
    DOGE SHIB PEPE BONK WIF FLOKI TRUMP MELANIA PENGU FARTCOIN POPCAT BRETT MOG
    TURBO MEW BOME NEIRO PNUT GOAT MOODENG SPX GIGA MEME PEOPLE BABYDOGE SATS ACT
    DOGS CAT SLERF MYRO TOSHI CHILLGUY USELESS HIPPO WEN LADYS ELON AIDOGE COQ
    SAMO DEGEN PONKE MICHI RATS APU BAN CHEEMS WOJAK BOB TROLL DOG
  `),
  macro: words(`
    EUR GBP AUD NZD CAD CHF JPY CNY TRY BRL MXN ARS PLN UAH RUB ZAR SGD HKD KRW
    INR IDR THB SEK NOK DKK CZK XAU XAG XPT XPD XCU COPPER WTI BRENT USOIL UKOIL
    CL NATGAS
  `),
}

const KINDS = new Map<string, CoinKind>(
  (Object.keys(LISTS) as Array<keyof typeof LISTS>).flatMap((kind) =>
    LISTS[kind].map((base) => [base, kind] as const),
  ),
)

/** Cheap ones trade by the thousand on futures: 1000PEPE, 1MBABYDOGE. */
const BY_THE_THOUSAND = /^(?:10{3,}|1M)(?=[A-Z])/

const known = (name: string): CoinKind | undefined =>
  KINDS.get(name) ?? KINDS.get(name.replace(BY_THE_THOUSAND, ''))

export const coinKind = (base: string): CoinKind =>
  known(base.toUpperCase()) ?? 'coin'

/** The funds people trade like a stock. They sell nothing and earn nothing. */
const FUNDS = new Set(
  words(`
    SPY QQQ QQQM IWM DIA VOO VTI IVV SPLG VEA VWO EFA IEFA EEM IEMG VT VXUS ACWI
    RSP MDY IJH IJR IWF IWD IWB ITOT SCHB SCHX SCHD SCHG VIG VYM VUG VTV VGT VB VO
    SPYG SPYV QUAL MTUM USMV MOAT COWZ JEPI JEPQ QYLD XYLD DIVO SPHD
    XLK XLF XLE XLV XLI XLY XLP XLU XLB XLRE XLC SMH SOXX IGV XBI IBB KRE KBE XRT
    XHB ITB XME XOP OIH TAN ICLN LIT URA URNM JETS BOTZ ROBO CIBR HACK SKYY PAVE
    ITA VNQ ARKK ARKW ARKG ARKF ARKQ ARKX KWEB FXI MCHI ASHR INDA EWJ EWZ EWG EWY
    EWT EWU EWW ARGT
    GLD IAU GLDM SLV GDX GDXJ PPLT PALL USO BNO UNG DBC CPER WEAT CORN
    TLT IEF SHY IEI BND AGG LQD HYG JNK TIP BIL SGOV EMB VCIT VCSH MUB BNDX GOVT
    TQQQ SQQQ UPRO SPXL SPXS SPXU SSO SDS SH PSQ QLD QID SOXL SOXS TNA TZA LABU
    LABD FAS FAZ TECL TECS NUGT DUST JNUG BOIL KOLD UVXY VXX SVXY UVIX SVIX VIXY
    TSLL TSLQ NVDL NVDX NVDS AMDL MSTU MSTX MSTZ CONL MSTY TSLY NVDY CONY
    IBIT FBTC GBTC BITO BITB ARKB HODL BTCO EZBC BITX BITI ETHA ETHE FETH ETHU
    ETHV BSOL SSK
  `),
)

/**
 * The stocks and the funds that crypto venues sell as a coin, or take bets on.
 * Not every ticker there is: DIA, TAN and HACK are coins of their own too.
 */
const LISTED_AS_COINS = new Set(
  words(`
    TSLA NVDA AAPL AMZN GOOGL GOOG MSFT META NFLX AMD INTC PLTR COIN MSTR CRCL
    HOOD GME AVGO ORCL TSM BABA ARM SMCI MARA RIOT JPM WMT MCD PEP LLY UNH JNJ
    PFE MRK ABBV XOM CVX CRM ADBE IBM CSCO QCOM CRWD RDDT SNOW SHOP UBER DIS NKE
    SBUX COST RIVN SOFI PYPL NVO AZN ACN GEV MRVL ASML AMBR BMNR SBET FIG SNDK
    SPY QQQ IWM VTI VOO IVV GLD SLV TLT USO TQQQ SQQQ SOXL SMH IBIT ETHA EWY EEM
  `),
)
/** Coins of their own that share their letters with a company. */
const NOT_THE_COMPANY = new Set(['META'])

/**
 * The stock or the fund that is behind something a crypto venue lists: TSLAX
 * and AAPLON are shares held for it, OIL(USOON) a fund, and TSLA on a futures
 * venue a bet on the share. Null for everything that is a coin.
 */
export function stockBehind(base: string, cls: InstrumentClass): string | null {
  const name = base.toUpperCase()
  const [, inside] = /\((\w+)ON\)$/.exec(name) ?? []
  if (inside) return inside
  if (known(name)) return null
  const [, wrapped = ''] = /^(\w+?)(?:X|ON)$/.exec(name) ?? []
  if (LISTED_AS_COINS.has(wrapped)) return wrapped
  return cls === 'perp' &&
    LISTED_AS_COINS.has(name) &&
    !NOT_THE_COMPANY.has(name)
    ? name
    : null
}

/** Said in the name. "Trust" is not enough: Northern Trust is a bank. */
const FUND_NAME =
  /\b(?:ETF|ETN|iShares|SPDR|ProShares|Direxion|WisdomTree|VanEck|Vanguard)\b/i

export const isFund = (symbol: string, name = ''): boolean =>
  FUNDS.has(symbol.toUpperCase()) || FUND_NAME.test(name)
