/**
 * The pane. It follows the pair, asks AssetFeed for two daily series (post
 * counts and the 0 to 100 sentiment index) and draws them with the Pairlens
 * components. The key is a manifest `config` field the terminal stores and
 * hands to the plugin; the pane never asks for it.
 */
import {
  Badge,
  Chart,
  Empty,
  ErrorBanner,
  Footnote,
  Grid,
  HeaderMetric,
  Row as Line,
  Link,
  SectionHeader,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Stat,
  Table,
  useAsync,
  useLocale,
  useMemo,
  usePanePair,
  usePluginConfig,
  useState,
} from '@pairlens/plugin-ui'

import {
  ASSET_CLASSES,
  DAY_CHOICES,
  defaultClass,
  fetchSeries,
  identifierFor,
  readKey,
} from './assetfeed'
import { chartPoints, lastDays, mergeRows, summarize } from './rows'
import type { AssetClass, Outcome } from './assetfeed'

const DAY_OPTIONS = DAY_CHOICES.map((d) => ({
  value: String(d),
  label: `${d}d`,
}))

const API_PAGE =
  'https://assetfeed.com/market-data/api?utm_source=github&utm_medium=pr&utm_campaign=integrations&utm_content=trading-terminal'

/** The most an error banner can carry. */
const BANNER_MAX = 240

const isClass = (v: string): v is AssetClass =>
  ASSET_CLASSES.some((c) => c.value === v)

type Loaded = { request: string; mentions: Outcome; index: Outcome }

function clip(text: string): string {
  return text.length > BANNER_MAX ? `${text.slice(0, BANNER_MAX - 1)}…` : text
}

/** Each distinct failure once, in the API's own words. */
function failures(loaded: Loaded): Array<string> {
  const out: Array<string> = []
  if (!loaded.mentions.ok) out.push(loaded.mentions.message)
  if (!loaded.index.ok && !out.includes(loaded.index.message)) {
    out.push(loaded.index.message)
  }
  return out
}

export function MentionsPanel() {
  const pair = usePanePair()
  const locale = useLocale()
  const config = usePluginConfig<{ apiKey?: unknown }>()
  const apiKey = readKey(config.apiKey)

  const [days, setDays] = useState('7')
  // A class picked by hand holds for that pair; the next pair starts afresh.
  const [picked, setPicked] = useState<{ pair: string; value: AssetClass }>()
  const pairId = pair ? `${pair.venue}:${pair.key}` : ''
  const assetClass =
    picked?.pair === pairId ? picked.value : defaultClass(pair?.venue ?? '')

  const identifier = pair
    ? identifierFor(pair.base, assetClass, pair.quote)
    : null
  const request = `${assetClass}:${identifier ?? ''}`

  const loaded = useAsync<Loaded | null>(async () => {
    if (!apiKey || !identifier) return null
    const base = { assetClass, identifier }
    const [mentions, index] = await Promise.all([
      fetchSeries(apiKey, { ...base, kind: 'mentions' }),
      fetchSeries(apiKey, { ...base, kind: 'index' }),
    ])
    return { request, mentions, index }
  }, [apiKey, assetClass, identifier])

  const whole = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  )
  const tenth = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
    [locale],
  )

  if (!pair) {
    return (
      <Empty
        title="No pair yet"
        description="Open a pair and this pane follows it."
      />
    )
  }
  if (!apiKey) {
    return (
      <Stack gap="md">
        <Empty
          title="Add your AssetFeed key"
          description="Paste it once in this plugin's settings, then come back to this pane."
        />
        <Footnote>
          You can get a key at{' '}
          <Link href={API_PAGE}>assetfeed.com/market-data/api</Link>.
        </Footnote>
      </Stack>
    )
  }

  if (!identifier) {
    return (
      <Empty
        title="No ticker for this pair"
        description="This pair is named by a contract address, so nothing is sent to AssetFeed."
      />
    )
  }

  const data =
    loaded.value && loaded.value.request === request ? loaded.value : null
  const mentionsSeries = data?.mentions.ok ? data.mentions.series : null
  const indexSeries = data?.index.ok ? data.index.series : null
  const rows = data
    ? lastDays(mergeRows(mentionsSeries, indexSeries), Number(days))
    : []
  const summary = summarize(rows)
  const errors = data ? failures(data) : []
  const matched = mentionsSeries ?? indexSeries
  const fmtMentions = (v: number | null) => (v === null ? '–' : whole.format(v))
  const fmtIndex = (v: number | null) => (v === null ? '–' : tenth.format(v))

  return (
    <Stack gap="md">
      {data && mentionsSeries && (
        <HeaderMetric>{whole.format(summary.total)}</HeaderMetric>
      )}

      <Line justify="between" align="center" wrap>
        <SegmentedControl
          options={DAY_OPTIONS}
          value={days}
          onChange={setDays}
        />
        <Select
          options={ASSET_CLASSES}
          value={assetClass}
          onChange={(v) => {
            if (isClass(v)) setPicked({ pair: pairId, value: v })
          }}
        />
      </Line>

      {matched && (
        <Line gap="sm" align="center" wrap>
          <Badge>{matched.name ?? matched.identifier}</Badge>
          <Footnote>{`Matched as ${matched.identifier}`}</Footnote>
        </Line>
      )}

      {errors.map((message) => (
        <Stack key={message} gap="xs">
          <ErrorBanner message={clip(message)} onRetry={loaded.reload} />
          {message.length > BANNER_MAX && <Footnote>{message}</Footnote>}
        </Stack>
      ))}
      {loaded.error && (
        <ErrorBanner
          message={clip(loaded.error.message)}
          onRetry={loaded.reload}
        />
      )}

      {!data && loaded.loading && <Skeleton rows={6} />}

      {data && rows.length > 0 && (
        <>
          <Grid columns={3}>
            <Stat
              label="Mentions"
              value={fmtMentions(mentionsSeries ? summary.total : null)}
              hint={
                summary.latestCountedDate
                  ? `${summary.countedDays} days, up to ${summary.latestCountedDate}`
                  : 'No day with a count'
              }
            />
            <Stat
              label="Latest index"
              value={fmtIndex(summary.latestIndex?.value ?? null)}
              hint={summary.latestIndex?.date ?? 'No day with an index'}
            />
            <Stat
              label="Average index"
              value={fmtIndex(summary.averageIndex)}
              hint={`${summary.daysWithoutIndex} days without`}
            />
          </Grid>

          {summary.latestCountedDate && (
            <Footnote>{`Mentions counted up to ${summary.latestCountedDate}`}</Footnote>
          )}

          {mentionsSeries && (
            <Chart
              kind="bars"
              tone="accent"
              height="sm"
              points={chartPoints(rows, 'mentions')}
              label={`Posts per day about ${matched?.identifier ?? ''}`}
            />
          )}
          {indexSeries && (
            <Chart
              kind="line"
              height="sm"
              points={chartPoints(rows, 'index')}
              label="Sentiment index per day, 0 to 100. A gap means no index that day."
            />
          )}

          <SectionHeader>By day (UTC)</SectionHeader>
          <Table
            columns={[
              { key: 'date', label: 'Day', format: 'mono' },
              { key: 'mentions', label: 'Mentions', align: 'end' },
              { key: 'index', label: 'Index', align: 'end' },
            ]}
            rows={[...rows].reverse().map((r) => ({
              date: r.date,
              mentions: fmtMentions(r.mentions),
              index: fmtIndex(r.index),
            }))}
            rowKey="date"
            emptyText="No days in this range."
          />
        </>
      )}

      {data && rows.length === 0 && errors.length === 0 && (
        <Empty
          title="No data for this range"
          description="AssetFeed returned no days for this asset."
        />
      )}

      <Footnote>
        Daily data from AssetFeed, one value per UTC day: posts about the asset
        and a sentiment index from 0 to 100. The data is late: the latest day
        can be the day before yesterday. A day with too few posts has no index
        and shows as a gap.
      </Footnote>
      <Footnote>
        <Link href={API_PAGE}>assetfeed.com/market-data/api</Link>
      </Footnote>
    </Stack>
  )
}
