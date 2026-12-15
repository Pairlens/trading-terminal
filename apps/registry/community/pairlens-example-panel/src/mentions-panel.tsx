// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The pane. A plain Preact component, built only from the components in
 * `@pairlens/plugin-ui`: the terminal draws each one with its own design
 * system, so this pane looks like every other pane in every theme, and it
 * cannot ship CSS, markup or scripts of its own.
 *
 * It runs in the plugin's sandbox worker, never on the page. What it can see
 * is what the hooks hand it: the pair (because the manifest asks for
 * `workspace:active-pair` and the user approved it), the theme mode and the
 * language. Opening a link goes through the terminal, which shows the user
 * the domain first.
 */
import {
  Chart,
  Empty,
  ErrorBanner,
  Footnote,
  Grid,
  HeaderMetric,
  Row,
  SectionHeader,
  SegmentedControl,
  Skeleton,
  Stack,
  Stat,
  Switch,
  Table,
  useActions,
  useAsync,
  useLocale,
  useMemo,
  usePanePair,
  useState,
} from '@pairlens/plugin-ui'

import { bucketize, fetchMentions, searchTermFor } from './hn'
import type { Range } from './hn'

const RANGES = [
  { value: '1d', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
]

/** A story needs this many points to count as popular. */
const POPULAR_POINTS = 10

const isRange = (v: string): v is Range => RANGES.some((r) => r.value === v)

function age(seconds: number, locale: string): string {
  const diff = Math.max(0, Date.now() / 1000 - seconds)
  const fmt = new Intl.RelativeTimeFormat(locale, { style: 'narrow' })
  if (diff < 3_600) return fmt.format(-Math.round(diff / 60), 'minute')
  if (diff < 86_400) return fmt.format(-Math.round(diff / 3_600), 'hour')
  return fmt.format(-Math.round(diff / 86_400), 'day')
}

export function MentionsPanel() {
  const pair = usePanePair()
  const locale = useLocale()
  const { openUrl } = useActions()
  const [range, setRange] = useState<Range>('7d')
  const [popularOnly, setPopularOnly] = useState(false)

  const term = pair ? searchTermFor(pair.base) : null
  const mentions = useAsync(
    () => (term ? fetchMentions(term, range) : Promise.resolve(null)),
    [term, range],
  )

  const compact = useMemo(
    () => new Intl.NumberFormat(locale, { notation: 'compact' }),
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
  if (!term) {
    return (
      <Empty
        title={`Nothing to search for ${pair.base}`}
        description="Short tickers match too many unrelated stories."
      />
    )
  }

  const data = mentions.value
  const stories = data
    ? popularOnly
      ? data.stories.filter((s) => s.points >= POPULAR_POINTS)
      : data.stories
    : []
  const rows = stories.slice(0, 50).map((s) => ({
    id: s.id,
    title: s.title,
    points: s.points,
    comments: s.comments,
    age: age(s.createdAt, locale),
    url: s.url,
  }))

  return (
    <Stack gap="md">
      {data && <HeaderMetric>{compact.format(data.total)}</HeaderMetric>}

      <Row justify="between" align="center" wrap>
        <SegmentedControl
          options={RANGES}
          value={range}
          onChange={(v) => {
            if (isRange(v)) setRange(v)
          }}
        />
        <Switch
          label={`${POPULAR_POINTS}+ points`}
          checked={popularOnly}
          onChange={setPopularOnly}
        />
      </Row>

      {mentions.error && (
        <ErrorBanner
          message={mentions.error.message}
          onRetry={mentions.reload}
        />
      )}

      {!data && mentions.loading && <Skeleton rows={6} />}

      {data && (
        <>
          <Grid columns={3}>
            <Stat label="Stories" value={compact.format(data.total)} />
            <Stat
              label="Points"
              value={compact.format(
                data.stories.reduce((sum, s) => sum + s.points, 0),
              )}
            />
            <Stat
              label="Comments"
              value={compact.format(
                data.stories.reduce((sum, s) => sum + s.comments, 0),
              )}
            />
          </Grid>

          <Chart
            kind="bars"
            points={bucketize(data, range)}
            height="sm"
            label={`Stories that mention ${term}, per ${range === '1d' ? 'hour' : 'day'}`}
          />

          <SectionHeader>Latest</SectionHeader>
          <Table
            columns={[
              { key: 'title', label: 'Story' },
              { key: 'points', label: 'Pts', align: 'end', format: 'number' },
              {
                key: 'comments',
                label: 'Cmts',
                align: 'end',
                format: 'number',
              },
              { key: 'age', label: 'Age', align: 'end' },
            ]}
            rows={rows}
            rowKey="id"
            emptyText="No stories in this range."
            onRowPress={(row) => openUrl(row.url)}
          />
        </>
      )}

      <Footnote>
        {`Hacker News search for "${term}", via Algolia. Counts use the latest 200 stories.`}
      </Footnote>
    </Stack>
  )
}
