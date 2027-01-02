/**
 * The pane: past funding of long and short perp pairs, after estimated fees.
 * It follows the coin of the active pair, or ranks all coins. It only reads
 * and shows data; there is no trading in it.
 */
import {
  Button,
  Chart,
  Empty,
  ErrorBanner,
  Footnote,
  Grid,
  Row,
  SectionHeader,
  SegmentedControl,
  Skeleton,
  Stack,
  Stat,
  Table,
  Text,
  useAsync,
  useEffect,
  useLocale,
  useMemo,
  usePanePair,
  useRef,
  useState,
} from '@pairlens/plugin-ui'

import { MAX_PRICE_GAP_PCT, fetchHistory, fetchSpreads, symbolFor } from './btb'
import type { Range, Spread } from './btb'

const RANGES = [
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
]
const REFRESH_MS = 5 * 60_000
/** Older than this is marked as old data. */
const OLD_MS = 20 * 60_000
const UNKNOWN = 'n/a'

const isRange = (v: string): v is Range => RANGES.some((r) => r.value === v)

function useFormat() {
  const locale = useLocale()
  return useMemo(() => {
    const make = (digits: number, signed: boolean) => {
      const format = new Intl.NumberFormat(locale, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
        signDisplay: signed ? 'exceptZero' : 'auto',
      })
      return (v: number | null) =>
        v === null ? UNKNOWN : `${format.format(v)}%`
    }
    return {
      earned: make(2, true),
      fees: make(2, false),
      rate: make(1, true),
      clock: (ms: number) =>
        new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(ms),
    }
  }, [locale])
}

function Details({ spread, range }: { spread: Spread; range: Range }) {
  const format = useFormat()
  const history = useAsync(
    () => fetchHistory(spread, range),
    [spread.id, range],
  )
  const bars = history.value?.bars ?? []
  const known = bars.some((b) => b.v !== null)

  return (
    <Stack gap="sm">
      <SectionHeader>
        {`${spread.symbol}: long ${spread.longVenue}, short ${spread.shortVenue}`}
      </SectionHeader>
      <Grid columns={3}>
        <Stat
          label={`Before fees, ${range}`}
          value={format.earned(spread.grossPct)}
        />
        <Stat label="Est. fees" value={format.fees(spread.feesPct)} />
        <Stat
          label={`After fees, ${range}`}
          value={format.earned(spread.netPct)}
          tone={
            spread.netPct === null || spread.netPct === 0
              ? undefined
              : spread.netPct > 0
                ? 'positive'
                : 'negative'
          }
        />
      </Grid>
      {history.error && (
        <ErrorBanner message={history.error.message} onRetry={history.reload} />
      )}
      {!history.value && history.loading && <Skeleton rows={3} />}
      {history.value && known && (
        <>
          <Chart
            kind="bars"
            points={bars}
            height="sm"
            label={`Funding the ${spread.symbol} pair paid, in percent of one side, before fees`}
          />
          <Text variant="caption">
            {`Funding paid per bar${history.value.barHours === null ? '' : ` of ${history.value.barHours}h`}, % of one side, before fees. Gaps are unknown.`}
          </Text>
        </>
      )}
      {history.value && !known && (
        <Text variant="muted">
          {history.value.stillReading
            ? 'The history of this pair is still being collected. Try again in a minute.'
            : 'No payment history for this pair in this range.'}
        </Text>
      )}
      {spread.warnings.map((w) => (
        <Text key={w} variant="caption" tone="warning">
          {`Warning: ${w}`}
        </Text>
      ))}
    </Stack>
  )
}

export function FundingPanel() {
  const pair = usePanePair()
  const format = useFormat()
  const [scope, setScope] = useState('coin')
  const [range, setRange] = useState<Range>('7d')
  const [picked, setPicked] = useState<string | null>(null)
  const fresh = useRef(false)

  const symbol = pair ? symbolFor(pair.base) : null
  const all = scope === 'all'
  const wanted = all || symbol !== null
  const query = `${all ? '*' : symbol}:${range}`
  const result = useAsync(async () => {
    const skipCache = fresh.current
    fresh.current = false
    if (!wanted) return null
    return {
      query,
      ...(await fetchSpreads(all ? null : symbol, range, skipCache)),
    }
  }, [query, wanted])

  const refresh = () => {
    fresh.current = true
    result.reload()
  }
  const refreshRef = useRef(refresh)
  refreshRef.current = refresh
  useEffect(() => {
    const timer = setInterval(() => refreshRef.current(), REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  // Never show one coin's rows under another coin's name.
  const data = result.value?.query === query ? result.value : null
  const spreads = data?.spreads ?? []
  const chosen = spreads.find((s) => s.id === picked) ?? spreads[0]
  const old =
    data !== null &&
    (data.updatedAt === null || Date.now() - data.updatedAt > OLD_MS)

  const columns = [
    ...(all ? [{ key: 'coin', label: 'Coin' }] : []),
    { key: 'long', label: 'Long' },
    { key: 'short', label: 'Short' },
    { key: 'net', label: `Net ${range}`, align: 'end' as const },
    { key: 'now', label: 'Now / year', align: 'end' as const },
  ]
  const rows = spreads.map((s) => ({
    id: s.id,
    coin: s.symbol,
    long: s.longVenue,
    short: s.shortVenue,
    net: format.earned(s.netPct),
    now: format.rate(s.nowAprPct),
  }))

  return (
    <Stack gap="md">
      <Row justify="between" align="center" wrap>
        <SegmentedControl
          options={[
            { value: 'coin', label: symbol ?? 'This coin' },
            { value: 'all', label: 'All coins' },
          ]}
          value={scope}
          onChange={setScope}
        />
        <Row gap="sm" align="center">
          <SegmentedControl
            options={RANGES}
            value={range}
            onChange={(v) => {
              if (isRange(v)) setRange(v)
            }}
          />
          <Button
            size="xs"
            variant="ghost"
            onPress={refresh}
            disabled={result.loading}
          >
            Refresh
          </Button>
        </Row>
      </Row>

      {!wanted && (
        <Empty
          title={pair ? `No perps to look up for ${pair.base}` : 'No pair yet'}
          description="Open another pair, or choose All coins."
        />
      )}
      {result.error && (
        <ErrorBanner message={result.error.message} onRetry={refresh} />
      )}
      {wanted && !data && result.loading && <Skeleton rows={6} />}

      {data && spreads.length === 0 && (
        <Empty
          title="No funding pairs found"
          description="Fewer than two of the venues we read list this coin."
        />
      )}
      {data && chosen && (
        <>
          <Table
            columns={columns}
            rows={rows}
            rowKey="id"
            onRowPress={(row) => setPicked(row.id)}
          />
          <Details spread={chosen} range={range} />
        </>
      )}

      {data && (
        <Footnote>
          {[
            old ? 'OLD DATA.' : '',
            data.updatedAt === null
              ? 'Update time unknown.'
              : `Updated ${format.clock(data.updatedAt)}.`,
            data.venues === null ? '' : `${data.venues} venues.`,
            all
              ? `Best pair per coin, markets over $1M, price gap up to ${MAX_PRICE_GAP_PCT}%.`
              : '',
            'Net is past funding after estimated taker fees, % of one side. Price gap changes are not counted. Not a forecast. Source: btb.finance',
          ]
            .filter((part) => part !== '')
            .join(' ')}
        </Footnote>
      )}
    </Stack>
  )
}
