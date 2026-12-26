// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Turning a provider's model list into the one a person picks from.
//
// Every vendor answers `/models` with ids, and only Anthropic and OpenRouter
// say what a model is called and how hard it can think. The rest answer with
// everything they serve (OpenAI: speech, images, embeddings, dated snapshots).
// So each vendor gets a reader here, built on two ideas:
//
//   - RULES OVER LISTS. A list of today's models is wrong the day a new one
//     ships. Vendors name models `family + version`, so the newest of each
//     family is current and the rest are older, whatever the numbers are.
//   - EFFORT IS LOOKED UP, NEVER GUESSED HIGH. Sending a level a model does
//     not take is a 400 on the first question. An unknown model gets the
//     levels its whole line has always had, or none.
import type { AiEffort, AiModel, AiModelHint } from '@pairlens/shared/ai-models'

const LOW_TO_HIGH: Array<AiEffort> = ['low', 'medium', 'high']
const LOW_TO_XHIGH: Array<AiEffort> = [...LOW_TO_HIGH, 'xhigh']
const LOW_TO_MAX: Array<AiEffort> = [...LOW_TO_XHIGH, 'max']

type Thinking = Pick<AiModel, 'efforts' | 'defaultEffort'>

function thinks(efforts: Array<AiEffort>, defaultEffort: AiEffort): Thinking {
  return { efforts: [...efforts], defaultEffort }
}

/** A row of a `/models` answer, before anyone has looked at it. */
export type ModelRow = Record<string, unknown>

export function rowId(row: ModelRow): string {
  const id = row['id']
  return typeof id === 'string' ? id.trim() : ''
}

function createdAt(row: ModelRow): number | undefined {
  const created = row['created']
  if (typeof created === 'number' && created > 0) return created
  const iso = row['created_at']
  const parsed = typeof iso === 'string' ? Date.parse(iso) : NaN
  return Number.isNaN(parsed) ? undefined : Math.floor(parsed / 1000)
}

function capitalized(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

/** "gemini-3.5-flash" said out loud, for a model nobody has named yet. */
function spokenName(id: string): string {
  return id.split('-').map(capitalized).join(' ')
}

type Read = {
  model: AiModel
  /** Which line of models it belongs to: the newest of each is current. */
  family: string
  /** Comparable version. */
  version: number
  /** Where the family sits among the current ones. */
  rank: number
}

function versionOf(major?: string, minor?: string): number {
  return Number(major ?? 0) * 1000 + Number(minor ?? 0)
}

/**
 * Current models first in the vendor's own order of ability, then the older
 * ones, newest first.
 */
function arrange(
  read: Array<Read | null>,
  options: { currentMajorOnly?: boolean } = {},
): Array<AiModel> {
  const rows = read.filter((entry): entry is Read => entry !== null)
  const newest = new Map<string, number>()
  let latest = 0
  for (const { family, version } of rows) {
    newest.set(family, Math.max(newest.get(family) ?? 0, version))
    latest = Math.max(latest, version)
  }
  const isCurrent = ({ family, version, model }: Read) =>
    !model.older &&
    version === newest.get(family) &&
    (!options.currentMajorOnly ||
      Math.floor(version / 1000) === Math.floor(latest / 1000))

  const current = rows
    .filter(isCurrent)
    .sort((a, b) => a.rank - b.rank || b.version - a.version)
    .map(({ model }) => model)
  const older = rows
    .filter((entry) => !isCurrent(entry))
    .sort((a, b) => b.version - a.version || a.rank - b.rank)
    .map(({ model }) => {
      // A hint describes the current range. "The most capable" on a model two
      // versions back would be a false statement.
      const { hint: _hint, ...rest } = model
      return { ...rest, older: true }
    })
  return [...current, ...older]
}

// ── Anthropic ───────────────────────────────────────────────────────

const CLAUDE_FAMILIES = ['fable', 'mythos', 'opus', 'sonnet', 'haiku']
const CLAUDE_HINTS: Record<string, AiModelHint> = {
  fable: 'most-capable',
  opus: 'hard-work',
  sonnet: 'everyday',
  haiku: 'cheapest',
}

/** `claude-opus-5-6`, with or without the date older ids carry. */
export function parseClaudeId(
  id: string,
): { family: string; version: number } | null {
  const match =
    /^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?:-\d{8})?(?:-preview)?$/.exec(
      id,
    )
  if (!match) return null
  return { family: match[1], version: versionOf(match[2], match[3]) }
}

/** The API says which levels a model takes, but not the one it starts on. */
function claudeDefaultEffort(family: string, version: number): AiEffort {
  if (family === 'haiku') return 'medium'
  if (family === 'opus' && version >= versionOf('5', '5')) return 'medium'
  if (family === 'sonnet' && version >= versionOf('5', '6')) return 'medium'
  return 'high'
}

function claudeEfforts(row: ModelRow): Array<AiEffort> {
  const effort = (row['capabilities'] as ModelRow | null | undefined)?.[
    'effort'
  ] as Record<string, { supported?: unknown } | undefined> | null | undefined
  if (!effort) return []
  return LOW_TO_MAX.filter((level) => effort[level]?.supported === true)
}

export function anthropicModels(rows: Array<ModelRow>): Array<AiModel> {
  return arrange(
    rows.map((row) => {
      const id = rowId(row)
      const parsed = parseClaudeId(id)
      if (!parsed) return null
      const { family, version } = parsed
      const display = row['display_name']
      const name =
        typeof display === 'string' && display ? display : spokenName(id)
      const efforts = claudeEfforts(row)
      const rank = CLAUDE_FAMILIES.indexOf(family)
      return {
        family,
        version,
        rank: rank === -1 ? CLAUDE_FAMILIES.length : rank,
        model: {
          id,
          name,
          shortName: name.replace(/^Claude /, ''),
          hint: CLAUDE_HINTS[family],
          createdAt: createdAt(row),
          ...(efforts.length > 0
            ? thinks(efforts, claudeDefaultEffort(family, version))
            : {}),
        },
      }
    }),
  )
}

// ── OpenAI ──────────────────────────────────────────────────────────

const GPT_LINES = ['astra', 'sol', 'terra', 'luna']
const GPT_HINTS: Record<string, AiModelHint> = {
  astra: 'most-capable',
  sol: 'everyday',
  terra: 'quick',
  luna: 'cheapest',
}

/** Served by the same API, but not something you can hold a chat with. */
const GPT_OTHER_JOBS =
  /audio|realtime|image|transcribe|tts|search|embedding|moderation|cyber|instruct|codex|computer|research|chat/
/** `gpt-5-2025-08-07`, `gpt-4-0613`: a pinned copy of a model already listed. */
const SNAPSHOT = /-(?:\d{4}-\d{2}-\d{2}|\d{4})$/

function gptThinking(line: string, version: number): Thinking {
  const from = (major: string, minor = '0') =>
    version >= versionOf(major, minor)
  if (!from('5')) return {}
  if (/\bpro$/.test(line)) {
    return from('5', '6')
      ? thinks(LOW_TO_MAX, 'medium')
      : thinks(['medium', 'high', 'xhigh'], 'medium')
  }
  if (from('5', '6')) {
    if (!GPT_LINES.includes(line)) return thinks(LOW_TO_HIGH, 'medium')
    // The lighter ones could be told not to think at all, up to a version.
    const last = {
      sol: versionOf('6'),
      terra: versionOf('6', '1'),
      luna: versionOf('6'),
    }[line]
    return thinks(
      last !== undefined && version <= last
        ? ['none', ...LOW_TO_MAX]
        : LOW_TO_MAX,
      'medium',
    )
  }
  if (from('5', '2')) return thinks(['none', ...LOW_TO_XHIGH], 'medium')
  if (from('5', '1')) return thinks(['none', ...LOW_TO_HIGH], 'medium')
  return thinks(['minimal', ...LOW_TO_HIGH], 'medium')
}

/** One OpenAI model by id, or null when it is not one to chat with. */
function readGpt(id: string, created?: number): Read | null {
  if (GPT_OTHER_JOBS.test(id) || SNAPSHOT.test(id)) return null

  const reasoner = /^o(\d)((?:-[a-z]+)*)$/.exec(id)
  if (reasoner) {
    return {
      family: `o${reasoner[2]}`,
      version: 0,
      rank: GPT_LINES.length + 1,
      model: {
        id,
        name: id,
        createdAt: created,
        ...thinks(LOW_TO_HIGH, 'medium'),
      },
    }
  }

  const match = /^gpt-(\d+)(?:\.(\d+))?(o)?((?:-[a-z0-9]+)*)$/.exec(id)
  if (!match) return null
  const [, major, minor, omni = '', tail] = match
  const line = tail.slice(1).replace(/-/g, ' ')
  const version = versionOf(major, minor)
  const rank = GPT_LINES.indexOf(line)
  const number = `${major}${minor ? `.${minor}` : ''}${omni}`
  return {
    family: `gpt ${line}`,
    version,
    rank: rank === -1 ? GPT_LINES.length : rank,
    model: {
      id,
      name: [
        'GPT-' + number,
        ...line.split(' ').filter(Boolean).map(capitalized),
      ].join(' '),
      hint: GPT_HINTS[line],
      createdAt: created,
      // `pro` is the same model given longer to work, at many times the price.
      // It is there for whoever wants it, one tap further away.
      ...(line.endsWith('pro') ? { older: true } : {}),
      ...gptThinking(line, version),
    },
  }
}

export function openAiModels(rows: Array<ModelRow>): Array<AiModel> {
  return arrange(
    rows.map((row) => readGpt(rowId(row), createdAt(row))),
    { currentMajorOnly: true },
  )
}

/**
 * The models a ChatGPT plan offers, in OpenAI's own order: that order is the
 * plan's, so nothing is moved or folded away.
 */
export function chatGptModels(
  listed: Array<{ slug: string; name: string }>,
): Array<AiModel> {
  return listed.map(({ slug, name }) => {
    const known = readGpt(slug)?.model
    return {
      id: slug,
      name,
      // Nothing is billed per answer on a plan, so "costs least" says nothing.
      hint:
        known?.hint === 'cheapest'
          ? 'fastest'
          : known?.hint === 'quick'
            ? undefined
            : known?.hint,
      efforts: known?.efforts,
      defaultEffort: known?.defaultEffort,
    }
  })
}

// ── Google Gemini ───────────────────────────────────────────────────

const GEMINI_LINES = [
  'argon',
  'carbon',
  'neon',
  'hydrogen',
  'pro',
  'flash',
  'flash lite',
]
const GEMINI_HINTS: Record<string, AiModelHint> = {
  argon: 'most-capable',
  carbon: 'hard-work',
  flash: 'everyday',
  'flash lite': 'cheapest',
}
const GEMINI_OTHER_JOBS =
  /embedding|image|banana|tts|audio|live|omni|robotics|computer|research|customtools|latest|exp\b|-\d{2}-\d{2,4}$|-\d{3}$/

function geminiThinking(line: string, version: number): Thinking {
  const from = (major: string, minor = '0') =>
    version >= versionOf(major, minor)
  if (!from('3')) return {}
  if (line === 'flash lite') {
    return thinks(['minimal', ...LOW_TO_HIGH], 'minimal')
  }
  if (line === 'flash' && !from('3', '7')) {
    return thinks(
      ['minimal', ...LOW_TO_HIGH],
      from('3', '5') ? 'medium' : 'high',
    )
  }
  return thinks(LOW_TO_HIGH, 'medium')
}

export function geminiModels(rows: Array<ModelRow>): Array<AiModel> {
  return arrange(
    rows.map((row) => {
      // The compatibility endpoint prefixes the ids it lists and takes them
      // without the prefix.
      const id = rowId(row).replace(/^models\//, '')
      if (GEMINI_OTHER_JOBS.test(id)) return null
      const match = /^gemini-(\d+)(?:\.(\d+))?((?:-[a-z]+)+)$/.exec(id)
      if (!match) return null
      const line = match[3]
        .slice(1)
        .replace(/-preview$/, '')
        .replace(/-/g, ' ')
      const version = versionOf(match[1], match[2])
      const rank = GEMINI_LINES.indexOf(line)
      const shortName = [
        `${match[1]}${match[2] ? `.${match[2]}` : ''}`,
        line === 'flash lite'
          ? 'Flash-Lite'
          : line.split(' ').map(capitalized).join(' '),
      ].join(' ')
      return {
        family: line,
        version,
        rank: rank === -1 ? GEMINI_LINES.length : rank,
        model: {
          id,
          name: `Gemini ${shortName}`,
          shortName,
          hint: GEMINI_HINTS[line],
          createdAt: createdAt(row),
          // Gemini 4 has no Pro: its place was taken by two named models.
          ...(line === 'pro' ? { older: true } : {}),
          ...geminiThinking(line, version),
        },
      }
    }),
  )
}

// ── xAI ─────────────────────────────────────────────────────────────

/** Grok's own versions count up in single steps, so two stay current. */
const GROK_CURRENT = 2

export function xaiModels(rows: Array<ModelRow>): Array<AiModel> {
  const read = rows.flatMap((row) => {
    const id = rowId(row)
    const match = /^grok-(\d+)(?:\.(\d+))?$/.exec(id)
    if (!match) return []
    // 4.20 came before 4.3: the minor is a decimal here, not a count.
    const version = Number(`${match[1]}.${match[2] ?? 0}`)
    const thinking: Thinking =
      version >= 4.6
        ? thinks(LOW_TO_XHIGH, 'high')
        : version >= 4.5
          ? thinks(LOW_TO_HIGH, 'high')
          : version >= 4.3
            ? thinks(['none', ...LOW_TO_HIGH], 'low')
            : {}
    const model: AiModel = {
      id,
      name: spokenName(id),
      createdAt: createdAt(row),
      ...thinking,
    }
    return [{ version, model }]
  })
  return read
    .sort((a, b) => b.version - a.version)
    .map(({ model }, at) =>
      at < GROK_CURRENT ? model : { ...model, older: true },
    )
}

// ── Groq ────────────────────────────────────────────────────────────

const GROQ_KNOWN: Record<string, Omit<AiModel, 'id'>> = {
  'llama-3.3-70b-versatile': { name: 'Llama 3.3 70B' },
  'openai/gpt-oss-120b': {
    name: 'GPT-OSS 120B',
    ...thinks(LOW_TO_HIGH, 'medium'),
  },
  'openai/gpt-oss-20b': {
    name: 'GPT-OSS 20B',
    ...thinks(LOW_TO_HIGH, 'medium'),
  },
  'qwen/qwen3.8-27b': {
    name: 'Qwen3.8 27B',
    ...thinks(['none', ...LOW_TO_HIGH], 'medium'),
  },
  'meta-models/muse-spark-open': {
    name: 'Muse Spark Open',
    ...thinks(LOW_TO_XHIGH, 'xhigh'),
  },
  'llama-3.1-8b-instant': { name: 'Llama 3.1 8B' },
}
const GROQ_OTHER_JOBS = /whisper|tts|orpheus|guard|playai|compound|embed/

export function groqModels(rows: Array<ModelRow>): Array<AiModel> {
  const served = new Map(rows.map((row) => [rowId(row), row]))
  const known = Object.entries(GROQ_KNOWN).flatMap(([id, model]) =>
    served.has(id) ? [{ id, ...model }] : [],
  )
  const others = rows.flatMap((row): Array<AiModel> => {
    const id = rowId(row)
    if (!id || id in GROQ_KNOWN || GROQ_OTHER_JOBS.test(id)) return []
    if (row['active'] === false) return []
    // Its publisher is in the id, and the name reads better without it.
    return [{ id, name: id.slice(id.indexOf('/') + 1) }]
  })
  return [...known, ...others]
}

// ── DeepSeek ────────────────────────────────────────────────────────

const DEEPSEEK_EFFORTS: Array<AiEffort> = ['none', 'low', 'high', 'max']
const DEEPSEEK_KNOWN: Record<string, Omit<AiModel, 'id'>> = {
  'deepseek-flash': {
    name: 'DeepSeek V4.1 Flash',
    shortName: 'V4.1 Flash',
    hint: 'quick',
    ...thinks(DEEPSEEK_EFFORTS, 'high'),
  },
  'deepseek-v4-pro': {
    name: 'DeepSeek V4 Pro',
    shortName: 'V4 Pro',
    hint: 'most-capable',
    ...thinks(DEEPSEEK_EFFORTS, 'high'),
  },
  // The name the flash model had before it stopped carrying a version. It
  // still answers, and is what everyone who connected before has saved.
  'deepseek-v4-flash': {
    name: 'DeepSeek V4.1 Flash',
    shortName: 'V4.1 Flash',
    hint: 'quick',
    ...thinks(DEEPSEEK_EFFORTS, 'high'),
  },
}

export function deepseekModels(rows: Array<ModelRow>): Array<AiModel> {
  const ids = rows.map(rowId).filter(Boolean)
  return ids
    .filter(
      (id) => !(id === 'deepseek-v4-flash' && ids.includes('deepseek-flash')),
    )
    .map((id) => ({
      id,
      ...(DEEPSEEK_KNOWN[id] ?? { name: spokenName(id) }),
    }))
}

// ── OpenRouter ──────────────────────────────────────────────────────

/** Dollars per token, as text, to dollars per million. */
function perMillion(value: unknown): number | null {
  const price = Number(value)
  if (value == null || !Number.isFinite(price) || price < 0) return null
  return Math.round(price * 1e6 * 1e4) / 1e4
}

/**
 * OpenRouter says everything itself. Left out: variants of a model that are
 * already listed (`:batch` answers within a day), `~` aliases that point at
 * one, and models that cannot call tools, because the assistant works by
 * calling them.
 */
export function openRouterModels(rows: Array<ModelRow>): Array<AiModel> {
  return rows.flatMap((row): Array<AiModel> => {
    const id = rowId(row)
    if (!id || id.startsWith('~') || /:(?!free$)/.test(id)) return []
    const parameters = row['supported_parameters']
    if (Array.isArray(parameters) && !parameters.includes('tools')) return []

    const reasoning = (row['reasoning'] ?? {}) as ModelRow
    const levels = Array.isArray(reasoning['supported_efforts'])
      ? (reasoning['supported_efforts'] as Array<unknown>)
      : []
    const order: Array<AiEffort> = ['none', 'minimal', ...LOW_TO_MAX]
    const efforts = order.filter((level) => levels.includes(level))
    const pricing = (row['pricing'] ?? {}) as ModelRow
    const input = perMillion(pricing['prompt'])
    const output = perMillion(pricing['completion'])
    const fallback = reasoning['default_effort'] as AiEffort | undefined

    const full =
      typeof row['name'] === 'string' && row['name'] ? row['name'] : id
    const name = full.includes(': ') ? full.slice(full.indexOf(': ') + 2) : full
    return [
      {
        id,
        name,
        createdAt: createdAt(row),
        ...(id === 'openrouter/auto' ? { hint: 'router' as const } : {}),
        ...(input !== null && output !== null
          ? { price: { input, output } }
          : {}),
        ...(efforts.length > 0
          ? {
              efforts,
              defaultEffort:
                fallback && efforts.includes(fallback) ? fallback : undefined,
            }
          : {}),
      },
    ]
  })
}

/** Whatever a server lists, as it lists it. For servers nobody wrote a reader for. */
export function plainModels(rows: Array<ModelRow>): Array<AiModel> {
  return rows.flatMap((row) => {
    const id = rowId(row)
    return id ? [{ id, name: id }] : []
  })
}
