#!/usr/bin/env bun
// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Automated AI security review of community plugin submissions. Run by the
 * community-ai-review workflow on `pull_request_target`, so it executes the
 * BASE branch's copy of this file with the repository's secrets, against a
 * PR that may come from anyone. Hence the rules in this file:
 *
 * - The PR's files are fetched through the GitHub API as bytes and only ever
 *   pasted into a prompt. Nothing from the PR is checked out, installed,
 *   imported or built here.
 * - The model call carries no tools, so injected instructions can only bend
 *   the verdict (see src/community-ai-review.ts).
 * - The API key lives in this process's env and nowhere else.
 *
 * Env: ANTHROPIC_API_KEY, GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER,
 * HEAD_SHA. Exit code 1 when a submission is blocked or could not be
 * reviewed, so the check goes red for the maintainer.
 */
import Anthropic from '@anthropic-ai/sdk'
import {
  AI_REVIEW_COMMENT_MARKER,
  AI_REVIEW_MAX_SOURCE_BYTES,
  AI_REVIEW_MODEL,
  REVIEW_SCHEMA,
  REVIEW_SYSTEM_PROMPT,
  buildReviewPrompt,
  decodeText,
  parseReview,
  renderReviewComment,
  reviewPassed,
  sourceBytes,
  submissionDirsFromPaths,
} from '../src/community-ai-review'
import type { ReviewOutcome, SubmissionFile } from '../src/community-ai-review'

const API = 'https://api.github.com'
const MAX_FILES = 300
const MAX_DEPTH = 10

function env(name: string): string {
  const value = process.env[name]
  if (!value) {
    console.error(`::error::${name} is not set`)
    process.exit(1)
  }
  return value
}

const repo = env('GITHUB_REPOSITORY')
const token = env('GITHUB_TOKEN')
const prNumber = env('PR_NUMBER')
const headSha = env('HEAD_SHA')

if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^\d+$/.test(prNumber)) {
  console.error('::error::Unexpected GITHUB_REPOSITORY or PR_NUMBER')
  process.exit(1)
}
if (!/^[0-9a-f]{40}$/.test(headSha)) {
  console.error('::error::HEAD_SHA is not a commit sha')
  process.exit(1)
}

async function gh<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
    },
  })
  if (!res.ok) {
    throw new Error(`GitHub ${init.method ?? 'GET'} ${path}: ${res.status}`)
  }
  return (await res.json()) as T
}

interface PrFile {
  filename: string
  previous_filename?: string
  patch?: string
}

async function listPrFiles(): Promise<Array<PrFile>> {
  const files: Array<PrFile> = []
  // The API caps a PR's file list at 3000 entries (30 pages).
  for (let page = 1; page <= 30; page++) {
    const batch = await gh<Array<PrFile>>(
      `/repos/${repo}/pulls/${prNumber}/files?per_page=100&page=${page}`,
    )
    files.push(...batch)
    if (batch.length < 100) break
  }
  return files
}

interface ContentEntry {
  type: 'file' | 'dir' | 'symlink' | 'submodule'
  path: string
  sha: string
  size: number
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}

/** Every file in a folder at the PR head, or null when the folder is gone. */
async function readFolder(dir: string): Promise<Array<SubmissionFile> | null> {
  const files: Array<SubmissionFile> = []
  const walk = async (path: string, depth: number): Promise<boolean> => {
    let entries: Array<ContentEntry>
    try {
      entries = await gh<Array<ContentEntry>>(
        `/repos/${repo}/contents/${encodePath(path)}?ref=${headSha}`,
      )
    } catch (err) {
      if (depth === 0 && String(err).endsWith(': 404')) return false
      throw err
    }
    if (!Array.isArray(entries)) return depth > 0
    for (const entry of entries) {
      if (files.length >= MAX_FILES) {
        throw new Error(`More than ${MAX_FILES} files in the folder.`)
      }
      if (entry.type === 'dir') {
        if (depth + 1 > MAX_DEPTH) throw new Error('Folder nested too deep.')
        await walk(entry.path, depth + 1)
        continue
      }
      if (entry.type !== 'file') {
        // Symlinks and submodules are refused by the validator; name them
        // to the model rather than following them.
        files.push({ path: entry.path, text: null, size: 0 })
        continue
      }
      const blob = await gh<{ content: string; encoding: string }>(
        `/repos/${repo}/git/blobs/${entry.sha}`,
      )
      const bytes = Buffer.from(blob.content, 'base64')
      files.push({
        path: entry.path,
        text: decodeText(bytes),
        size: bytes.byteLength,
      })
    }
    return true
  }
  const exists = await walk(`apps/registry/community/${dir}`, 0)
  return exists ? files : null
}

function patchFor(dir: string, prFiles: ReadonlyArray<PrFile>): string {
  const prefix = `apps/registry/community/${dir}/`
  return prFiles
    .filter(
      (f) =>
        f.filename.startsWith(prefix) ||
        f.previous_filename?.startsWith(prefix),
    )
    .map((f) => `--- ${f.filename}\n${f.patch ?? '(no textual diff)'}`)
    .join('\n')
}

async function reviewFolder(
  client: Anthropic,
  dir: string,
  files: ReadonlyArray<SubmissionFile>,
  patch: string,
): Promise<ReviewOutcome> {
  const bytes = sourceBytes(files) + patch.length
  if (bytes > AI_REVIEW_MAX_SOURCE_BYTES) {
    return { dir, kind: 'too-large', bytes }
  }
  const nonce = crypto.randomUUID().replace(/-/g, '')
  const stream = client.beta.messages.stream({
    model: AI_REVIEW_MODEL,
    max_tokens: 64000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: {
      effort: 'high',
      format: { type: 'json_schema', schema: REVIEW_SCHEMA },
    },
    system: REVIEW_SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: buildReviewPrompt({ dir, files, patch, nonce }),
      },
    ],
  })
  const message = await stream.finalMessage()
  if (message.stop_reason === 'refusal') {
    return {
      dir,
      kind: 'declined',
      category: message.stop_details?.category ?? null,
    }
  }
  if (message.stop_reason !== 'end_turn') {
    return {
      dir,
      kind: 'failed',
      reason: `The model stopped early (${message.stop_reason}).`,
    }
  }
  // A fallback leaves the declined model's partial text before its marker
  // block; only the text after the last switch is the answer.
  const lastSwitch = message.content.map((b) => b.type).lastIndexOf('fallback')
  const text = message.content
    .slice(lastSwitch + 1)
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join('')
  const review = parseReview(text)
  if (!review) {
    return { dir, kind: 'failed', reason: 'The reply was not a valid review.' }
  }
  return { dir, kind: 'reviewed', review, model: message.model }
}

async function upsertComment(body: string): Promise<void> {
  for (let page = 1; page <= 30; page++) {
    const comments = await gh<
      Array<{ id: number; body?: string; user: { login: string } | null }>
    >(`/repos/${repo}/issues/${prNumber}/comments?per_page=100&page=${page}`)
    const ours = comments.find(
      (c) =>
        c.user?.login === 'github-actions[bot]' &&
        c.body?.startsWith(AI_REVIEW_COMMENT_MARKER),
    )
    if (ours) {
      await gh(`/repos/${repo}/issues/comments/${ours.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ body }),
      })
      return
    }
    if (comments.length < 100) break
  }
  await gh(`/repos/${repo}/issues/${prNumber}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  })
}

async function main(): Promise<void> {
  const prFiles = await listPrFiles()
  const { dirs, refused } = submissionDirsFromPaths(
    prFiles.flatMap((f) =>
      f.previous_filename ? [f.filename, f.previous_filename] : [f.filename],
    ),
  )

  const folders: Array<{ dir: string; files: Array<SubmissionFile> }> = []
  for (const dir of dirs) {
    const files = await readFolder(dir)
    // A folder the PR removed is a delisting: nothing left to review.
    if (files) folders.push({ dir, files })
  }
  // Odd folder names alone are the validator's to refuse.
  if (folders.length === 0) {
    console.log('No community plugin source to review.')
    return
  }

  // Checked only now, so a README-only PR never needs the key.
  const apiKey = env('ANTHROPIC_API_KEY')
  const client = new Anthropic({ apiKey })

  const outcomes: Array<ReviewOutcome> = []
  for (const { dir, files } of folders) {
    try {
      outcomes.push(
        await reviewFolder(client, dir, files, patchFor(dir, prFiles)),
      )
    } catch (err) {
      console.error(`Review of ${dir} failed:`, err)
      const reason =
        err instanceof Anthropic.APIError
          ? `The Claude API returned ${err.status ?? 'an error'}.`
          : 'The review job hit an error.'
      outcomes.push({ dir, kind: 'failed', reason })
    }
  }

  await upsertComment(renderReviewComment({ outcomes, refused, headSha }))
  for (const o of outcomes) {
    console.log(
      `${o.dir}: ${o.kind === 'reviewed' ? o.review.verdict : o.kind}`,
    )
  }
  if (!reviewPassed(outcomes)) {
    console.error(
      '::error::The automated review blocked a submission or could not finish. See the PR comment.',
    )
    process.exit(1)
  }
}

await main()
