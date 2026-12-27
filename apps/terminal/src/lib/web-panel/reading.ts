// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What `read.js` brought back from a page, checked field by field.
 *
 * A page can redefine every function that script calls, so this is a letter
 * from a stranger: text, numbers and times, each one bounded, and nothing in
 * it is ever run, opened or ordered.
 */

export type Post = {
  /** When it was written, in milliseconds. */
  at: number
  top: number
  bottom: number
  text: string
}

export type Video = {
  playing: boolean
  muted: boolean
  /** Width over height, for the frame in the corner. */
  shape: number
}

export type PageReading = {
  url: string
  title: string
  icon: string
  ready: boolean
  height: number
  text: string
  posts: ReadonlyArray<Post>
  video: Video | null
}

function text(value: unknown, most: number): string {
  return typeof value === 'string' ? value.slice(0, most) : ''
}

function number(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null
}

/** Posts from before there was a coin to talk about, or from next year. */
function when(value: unknown, now: number): number | null {
  if (typeof value !== 'string') return null
  const at = /^\d{10,13}$/.test(value)
    ? Number(value) * (value.length === 10 ? 1000 : 1)
    : Date.parse(value)
  return Number.isFinite(at) && at > 1_230_000_000_000 && at <= now + 60_000
    ? at
    : null
}

export function readPage(raw: string | null, now: number): PageReading | null {
  if (!raw) return null
  let said: Record<string, unknown> | null
  try {
    said = record(JSON.parse(raw))
  } catch {
    return null
  }
  if (!said) return null
  const url = text(said['href'], 4096)
  if (!/^https?:\/\//.test(url)) return null
  const icon = text(said['icon'], 2000)
  const posts = Array.isArray(said['posts']) ? said['posts'].slice(0, 40) : []
  const video = record(said['video'])
  const width = number(video?.['width'])
  const height = number(video?.['height'])

  return {
    url,
    title: text(said['title'], 300),
    icon: icon.startsWith('https://') ? icon : '',
    ready: said['ready'] === 'complete' || said['ready'] === 'interactive',
    height: number(said['height']),
    text: text(said['text'], 14_000),
    posts: posts.flatMap((entry): Array<Post> => {
      const post = record(entry)
      const at = when(post?.['at'], now)
      return post && at !== null
        ? [
            {
              at,
              top: number(post['top']),
              bottom: number(post['bottom']),
              text: text(post['text'], 400),
            },
          ]
        : []
    }),
    video: video
      ? {
          playing: video['playing'] === true,
          muted: video['muted'] === true,
          shape:
            width > 0 && height > 0
              ? Math.min(2.4, Math.max(0.5, width / height))
              : 16 / 9,
        }
      : null,
  }
}

export type PageWords = {
  address: string
  title: string
  text: string
  /** There was more than anybody would send to a model. */
  cut: boolean
}

/** What `text.js` brought back, checked the same way. */
export function readWords(raw: string | null): PageWords | null {
  if (!raw) return null
  let said: Record<string, unknown> | null
  try {
    said = record(JSON.parse(raw))
  } catch {
    return null
  }
  const address = text(said?.['href'], 4096)
  const words = text(said?.['text'], 24_000)
  if (!/^https?:\/\//.test(address) || !words) return null
  return {
    address,
    title: text(said?.['title'], 300),
    text: words,
    cut: said?.['cut'] === true,
  }
}

/** How far down the page your eyes are, when you read a feed. */
const READING_LINE = 0.35

/** The post being read: the one across the reading line, or nearest to it. */
export function postBeingRead(reading: PageReading): Post | null {
  const line = reading.height * READING_LINE
  let best: Post | null = null
  let distance = Infinity
  for (const post of reading.posts) {
    const away =
      post.top > line
        ? post.top - line
        : post.bottom < line
          ? line - post.bottom
          : 0
    if (away < distance) {
      best = post
      distance = away
    }
  }
  return best
}
