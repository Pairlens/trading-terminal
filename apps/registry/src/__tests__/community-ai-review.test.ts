// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import {
  AI_REVIEW_COMMENT_MARKER,
  REVIEW_SCHEMA,
  buildReviewPrompt,
  decodeText,
  parseReview,
  renderReviewComment,
  reviewPassed,
  sanitizeForComment,
  submissionDirsFromPaths,
} from '../community-ai-review'
import type { Review, ReviewOutcome } from '../community-ai-review'

const SHA = 'a'.repeat(40)

const review = (over: Partial<Review> = {}): Review => ({
  verdict: 'pass',
  summary: 'Reads one public API.',
  findings: [],
  ...over,
})

describe('submissionDirsFromPaths', () => {
  it('finds the folders a PR touched and ignores the README', () => {
    expect(
      submissionDirsFromPaths([
        'apps/registry/community/README.md',
        'apps/registry/community/alice-news/src/index.ts',
        'apps/registry/community/alice-news/manifest.json',
        'apps/registry/community/bob-tape/store.json',
        'apps/terminal/src/main.tsx',
      ]),
    ).toEqual({ dirs: ['alice-news', 'bob-tape'], refused: [] })
  })

  it('keeps odd folder names out of the list it fetches', () => {
    const { dirs, refused } = submissionDirsFromPaths([
      'apps/registry/community/..%2F..%2Fsecrets/x.ts',
      'apps/registry/community/Alice/x.ts',
      'apps/registry/community/ok-name/x.ts',
    ])
    expect(dirs).toEqual(['ok-name'])
    expect(refused).toEqual(['..%2F..%2Fsecrets', 'Alice'])
  })
})

describe('decodeText', () => {
  it('decodes UTF-8 and refuses binary', () => {
    expect(decodeText(new TextEncoder().encode('héllo'))).toBe('héllo')
    expect(decodeText(new Uint8Array([0x68, 0x00, 0x69]))).toBeNull()
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0xfd]))).toBeNull()
  })
})

describe('buildReviewPrompt', () => {
  it('wraps every file in nonce-tagged delimiters', () => {
    const prompt = buildReviewPrompt({
      dir: 'alice-news',
      nonce: 'n0nce',
      patch: '+line',
      files: [
        { path: 'a/src/index.ts', text: 'export {}', size: 9 },
        { path: 'a/logo.png', text: null, size: 120 },
      ],
    })
    expect(prompt).toContain(
      '<<<FILE n0nce a/src/index.ts>>>\nexport {}\n<<<END n0nce>>>',
    )
    expect(prompt).toContain(
      '<<<BINARY n0nce a/logo.png (120 bytes, not shown)>>>',
    )
    expect(prompt).toContain(
      '<<<FILE n0nce pull-request.diff>>>\n+line\n<<<END n0nce>>>',
    )
  })
})

describe('parseReview', () => {
  it('accepts the schema shape', () => {
    const parsed = parseReview(
      JSON.stringify({
        verdict: 'concerns',
        summary: 's',
        findings: [
          { severity: 'high', file: 'f', line: -3, title: 't', detail: 'd' },
        ],
      }),
    )
    expect(parsed?.verdict).toBe('concerns')
    expect(parsed?.findings[0].line).toBe(0)
  })

  it('refuses anything else', () => {
    expect(parseReview('not json')).toBeNull()
    expect(
      parseReview('{"verdict":"ok","summary":"","findings":[]}'),
    ).toBeNull()
    expect(
      parseReview(
        '{"verdict":"pass","summary":"","findings":[{"severity":"critical","file":"","line":1,"title":"","detail":""}]}',
      ),
    ).toBeNull()
    expect(
      parseReview('{"verdict":"pass","summary":"","findings":[]}'),
    ).not.toBeNull()
  })

  it('matches the schema the API enforces', () => {
    expect(REVIEW_SCHEMA.properties.verdict.enum).toEqual([
      'pass',
      'concerns',
      'block',
    ])
  })
})

describe('sanitizeForComment', () => {
  it('defuses HTML, mentions and issue links', () => {
    const out = sanitizeForComment('<img src=x> @maintainer see #12', 200)
    expect(out).not.toContain('<')
    expect(out).not.toMatch(/@maintainer/)
    expect(out).not.toMatch(/#12/)
  })

  it('caps length and flattens lines when asked', () => {
    expect(sanitizeForComment('a\n\nb', 50, { singleLine: true })).toBe('a b')
    expect(sanitizeForComment('x'.repeat(30), 10)).toHaveLength(10)
  })
})

describe('renderReviewComment', () => {
  it('starts with the marker so a re-run edits the same comment', () => {
    const body = renderReviewComment({
      outcomes: [
        { dir: 'alice-news', kind: 'reviewed', review: review(), model: 'm' },
      ],
      refused: [],
      headSha: SHA,
    })
    expect(body.startsWith(AI_REVIEW_COMMENT_MARKER)).toBe(true)
    expect(body).toContain('**Pass.**')
  })

  it('orders findings by severity and keeps model text inert', () => {
    const body = renderReviewComment({
      outcomes: [
        {
          dir: 'alice-news',
          kind: 'reviewed',
          model: 'm',
          review: review({
            verdict: 'block',
            findings: [
              {
                severity: 'low',
                file: 'a.ts',
                line: 1,
                title: 'Low',
                detail: 'd',
              },
              {
                severity: 'high',
                file: 'b`.ts',
                line: 9,
                title: 'Ping @everyone',
                detail: '<script>',
              },
            ],
          }),
        },
      ],
      refused: [],
      headSha: SHA,
    })
    expect(body.indexOf('**High.**')).toBeLessThan(body.indexOf('**Low.**'))
    expect(body).not.toContain('<script>')
    expect(body).not.toMatch(/@everyone/)
    expect(body).toContain("`b'.ts:9`")
  })

  it('never uses a dash that the voice rules forbid', () => {
    const body = renderReviewComment({
      outcomes: [
        { dir: 'a', kind: 'too-large', bytes: 900 * 1024 },
        { dir: 'b', kind: 'declined', category: 'cyber' },
        { dir: 'c', kind: 'failed', reason: 'The review job hit an error.' },
      ],
      refused: ['Bad'],
      headSha: SHA,
    })
    expect(body).not.toMatch(/[\u2013\u2014]/)
  })
})

describe('reviewPassed', () => {
  const ok: ReviewOutcome = {
    dir: 'a',
    kind: 'reviewed',
    review: review(),
    model: 'm',
  }
  it('fails on a block or on anything not reviewed', () => {
    expect(reviewPassed([ok])).toBe(true)
    expect(
      reviewPassed([ok, { ...ok, review: review({ verdict: 'concerns' }) }]),
    ).toBe(true)
    expect(
      reviewPassed([{ ...ok, review: review({ verdict: 'block' }) }]),
    ).toBe(false)
    expect(reviewPassed([{ dir: 'a', kind: 'too-large', bytes: 1 }])).toBe(
      false,
    )
  })
})
