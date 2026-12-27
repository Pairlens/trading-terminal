// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── One turn in the assistant's thread ───────────────────────────────
//
// Role is carried by colour and size, not by avatars or sides: what you
// asked is a solid block in the assistant's colour, set like a title, and
// everything under it is the answer.
//
// The assistant's own text gets no bubble at all. It is the thing being
// read — often several paragraphs with tables and levels in them — and a
// box around every one of them turns a conversation into a stack of
// cards. Yours are short and solid, which is what makes the thread
// scannable.
//
// The parts do not render one-to-one. A message is first folded into
// blocks, because a 28-step run arrives as thirty sibling parts of thinking
// and tool calls that belong together, and because sources and code each
// need their own treatment.
//
// Memoized because useChat's replaceMessage keeps every prior UIMessage
// object. A streaming token must not walk the whole thread and re-parse
// markdown that has not changed.

import {
  isValidElement,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Check, Copy, RefreshCw } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import {
  CopilotCancelOrderCard,
  CopilotPlaceOrderCard,
} from './copilot-order-card'
import { AnswerUsageDetails, useUsageFigure } from './answer-usage'
import type { NormalizedToolPart } from '@/lib/assistant-core/tool-part'
import type {
  CopilotCancelRequest,
  CopilotOrderRequest,
} from './copilot-order-card'
import type { Components } from 'react-markdown'
import type { ReactNode } from 'react'
import type { UIMessage } from 'ai'
import type { WorkItem } from '@/components/assistant-dock/work'
import type { AnswerUsage } from '@/lib/ai/answer-usage'
import type { ToolLabelMap } from '@/lib/copilot/tool-labels'
import { asToolPart } from '@/lib/assistant-core/tool-part'
import { AssistantCodeBlock } from '@/components/assistant-dock/assistant-code-block'
import {
  AssistantSources,
  readSearchSources,
} from '@/components/assistant-dock/assistant-sources'
import { AssistantWork } from '@/components/assistant-dock/assistant-work'
import { ShowWord, shownBy } from '@/components/assistant-dock/show-word'
import { UserTurn } from '@/components/assistant-dock/user-turn'
import { MemoryMark } from '@/components/assistant-memory/memory-mark'
import { readAnswerer } from '@/lib/ai/answered-by'
import { readAnswerUsage } from '@/lib/ai/answer-usage'
import { track } from '@/lib/analytics-events'
import { OPEN_TOOLS } from '@/lib/assistant-core/tool-sets'
import { memoryLinked } from '@/lib/assistant-memory/memory-block'

type CopilotChatMessageProps = {
  message: UIMessage
  /**
   * Tool-id → label table. Defaults to the copilot's; other chats that reuse
   * this component (the builder assistant) pass their own.
   */
  toolLabels?: ToolLabelMap
  /**
   * Render a tool part yourself. Return null to fall through to the standard
   * activity group. The assistant uses it for `ask_user`, whose whole point is
   * a card the user answers rather than a chip they watch.
   */
  renderToolPart?: (tool: NormalizedToolPart) => ReactNode | null
  /** Offered on the last assistant message only. */
  onRegenerate?: () => void
  /** The answer is still being written. Only ever the last message. */
  live?: boolean
  /** The part of what the user wrote that a card asks to remember. */
  quote?: string
}

/** What a message folds down to before anything is rendered. */
type Block =
  | { kind: 'text'; key: string; text: string }
  | { kind: 'image'; key: string; url: string; alt: string }
  | { kind: 'node'; key: string; node: ReactNode }
  | { kind: 'work'; key: string; items: Array<WorkItem> }

export const CopilotChatMessage = memo(function CopilotChatMessage({
  message,
  toolLabels,
  renderToolPart,
  onRegenerate,
  live = false,
  quote,
}: CopilotChatMessageProps) {
  const isUser = message.role === 'user'
  const blocks = toMessageBlocks(message, renderToolPart)
  const sources = useMemo(
    () =>
      readSearchSources(
        message.parts
          .map((part) => asToolPart(part))
          .filter((tool): tool is NormalizedToolPart => tool !== null),
      ),
    [message.parts],
  )

  const usage = readAnswerUsage(message)

  // An answer that has not begun takes no room, or the assistant's mark under
  // it would jump up the moment the first part arrives.
  if (blocks.length === 0) return null

  // The whole answer, for the copy control. Tool chatter is not part of it.
  const answerText = blocks
    .filter(
      (block): block is Extract<Block, { kind: 'text' }> =>
        block.kind === 'text',
    )
    .map((block) => block.text)
    .join('\n\n')

  return (
    <div
      className={cn(
        'group/message flex min-w-0 flex-col items-start gap-1.5',
        // Cards reach the window's own inset; words sit a little inside it.
        isUser && 'not-first:mt-3',
      )}
      data-role={message.role}
    >
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'text':
            return isUser ? (
              <UserTurn key={block.key} quote={quote} text={block.text} />
            ) : (
              <div
                key={block.key}
                className="w-full min-w-0 px-1.5 text-[14.5px] leading-[1.42] text-pretty break-words"
              >
                <MarkdownContent text={block.text} />
              </div>
            )
          case 'image':
            return (
              <img
                key={block.key}
                src={block.url}
                alt={block.alt}
                className="max-h-72 w-auto max-w-full min-w-0 rounded-chip"
              />
            )
          case 'node':
            return (
              // A card that was answered may have nothing left to show.
              <div key={block.key} className="w-full min-w-0 empty:hidden">
                {block.node}
              </div>
            )
          case 'work':
            return (
              <AssistantWork
                key={block.key}
                items={block.items}
                toolLabels={toolLabels}
                live={live && index === blocks.length - 1}
              />
            )
        }
      })}

      {!isUser && sources.length > 0 ? (
        <AssistantSources sources={sources} />
      ) : null}

      {!isUser && (answerText || (usage && !live)) ? (
        <MessageActions
          text={answerText}
          onRegenerate={onRegenerate}
          usage={live ? null : usage}
          provider={readAnswerer(message)?.provider ?? ''}
          searched={message.parts.some(looksUpTheWeb)}
        />
      ) : null}
    </div>
  )
})

/**
 * Whether the message ends in work. While the run is going that stretch says
 * what is happening, so the chat needs no second sign that it is busy.
 */
export function endsInWork(
  message: UIMessage,
  renderToolPart?: (tool: NormalizedToolPart) => ReactNode | null,
): boolean {
  return toMessageBlocks(message, renderToolPart).at(-1)?.kind === 'work'
}

/**
 * Fold a message's parts into renderable blocks.
 *
 * The only interesting rule is the stretch of work: consecutive thinking and
 * tool calls are gathered into one, and a tool that claims its own card (an
 * order, a question, a report) breaks it, because it is content rather than
 * progress.
 */
export function toMessageBlocks(
  message: UIMessage,
  renderToolPart?: (tool: NormalizedToolPart) => ReactNode | null,
): Array<Block> {
  const blocks: Array<Block> = []
  // Keyed by the part it starts at, never by where it ends: the end moves with
  // every step, and a new key would close the line under the reader's cursor.
  let work: Extract<Block, { kind: 'work' }> | null = null

  const addWork = (item: WorkItem, index: number) => {
    if (!work) {
      work = { kind: 'work', key: `work-${index}`, items: [] }
      blocks.push(work)
    }
    work.items.push(item)
  }

  message.parts.forEach((part, index) => {
    if (part.type === 'text') {
      // Models emit stray "\n\n" around tool calls, which would otherwise
      // render as empty bubbles.
      if (!part.text.trim()) return
      work = null
      blocks.push({ kind: 'text', key: `text-${index}`, text: part.text })
      return
    }

    if (part.type === 'reasoning') {
      addWork({ kind: 'reasoning', text: part.text }, index)
      return
    }

    if (part.type === 'file') {
      const file = part as {
        mediaType?: string
        url?: string
        filename?: string
      }
      if (!file.url || !file.mediaType?.startsWith('image/')) return
      work = null
      blocks.push({
        kind: 'image',
        key: `file-${index}`,
        url: file.url,
        alt: file.filename ?? '',
      })
      return
    }

    const tool = asToolPart(part)
    // Fetching its own tools is how it works, not something it did for you.
    if (!tool || tool.toolName === OPEN_TOOLS) return

    const custom = renderToolPart?.(tool)
    if (custom) {
      work = null
      blocks.push({ kind: 'node', key: `custom-${index}`, node: custom })
      return
    }

    const { toolName, output } = tool
    // Trading tools render an interactive confirmation card instead of a
    // status chip — the order only executes when the user confirms.
    if (toolName === 'place_order' && output?.order) {
      work = null
      blocks.push({
        kind: 'node',
        key: `order-${index}`,
        node: (
          <CopilotPlaceOrderCard
            order={output.order as CopilotOrderRequest}
            proposalId={
              typeof output.proposalId === 'string'
                ? output.proposalId
                : undefined
            }
            proposedAt={
              typeof output.proposedAt === 'number'
                ? output.proposedAt
                : undefined
            }
            readOutside={
              typeof output.readOutside === 'boolean'
                ? output.readOutside
                : undefined
            }
          />
        ),
      })
      return
    }
    if (toolName === 'cancel_order' && output?.cancel) {
      work = null
      blocks.push({
        kind: 'node',
        key: `cancel-${index}`,
        node: (
          <CopilotCancelOrderCard
            cancel={output.cancel as CopilotCancelRequest}
          />
        ),
      })
      return
    }

    addWork({ kind: 'tool', tool }, index)
  })

  return blocks
}

// ── Message actions ──────────────────────────────────────────────────

/**
 * Lifts an answer out of the chat, or asks for another one. The assistant
 * writes levels, sizes and whole reports; retyping any of that into a ticket
 * or a note is the one friction a chat can remove outright, and an answer
 * that missed the point should cost a click rather than a re-typed prompt.
 *
 * Hidden until the message is hovered or a control is focused, so a quiet
 * thread stays quiet — but reachable by keyboard at all times, which is why
 * it is opacity and not `hidden`.
 */
function MessageActions({
  text,
  onRegenerate,
  usage,
  provider,
  searched,
}: {
  /** '' for an answer without words, which has nothing to copy. */
  text: string
  onRegenerate?: () => void
  usage: AnswerUsage | null
  provider: string
  searched: boolean
}) {
  const { t } = useTranslation()
  const figure = useUsageFigure(usage)
  const [showsUsage, setShowsUsage] = useState(false)
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    },
    [],
  )

  const copy = useCallback(() => {
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        track('assistant_answer_copied')
        setCopied(true)
        if (timerRef.current) clearTimeout(timerRef.current)
        timerRef.current = setTimeout(() => setCopied(false), 1600)
      })
      .catch(() => {
        // No clipboard permission. Nothing useful to say about it here.
      })
  }, [text])

  const buttonClass = cn(
    'text-muted-foreground hover:text-foreground flex size-[30px] cursor-pointer items-center justify-center rounded-[9px] opacity-0 transition-opacity hover:bg-(--ai-tile) focus-visible:opacity-100 group-hover/message:opacity-100',
    // A finger cannot hover, so the newest answer has them on show there.
    onRegenerate && 'pointer-coarse:opacity-100',
  )

  const actions = (
    <div className="-my-1.5 flex items-center gap-0.5">
      {figure ? (
        <button
          type="button"
          aria-expanded={showsUsage}
          aria-label={`${t('copilot.usage.open')}: ${figure}`}
          onClick={() => {
            if (!showsUsage)
              track('assistant_usage_opened', {
                provider,
                priced: usage?.usd !== null,
              })
            setShowsUsage(!showsUsage)
          }}
          className={cn(
            'h-[30px] cursor-pointer rounded-[9px] px-1.5 text-[13px] text-quiet tabular-nums transition-opacity hover:text-foreground',
            // On show under the newest answer, and with the rest of the row
            // under the older ones.
            !onRegenerate &&
              !showsUsage &&
              'opacity-0 group-hover/message:opacity-100 focus-visible:opacity-100',
          )}
        >
          {figure}
        </button>
      ) : null}
      {text ? (
        <button
          type="button"
          onClick={copy}
          aria-label={
            copied ? t('copilot.messageCopied') : t('copilot.copyMessage')
          }
          className={buttonClass}
        >
          {copied ? (
            <Check className="size-[15px]" />
          ) : (
            <Copy className="size-[15px]" />
          )}
        </button>
      ) : null}
      {onRegenerate ? (
        <button
          type="button"
          onClick={onRegenerate}
          aria-label={t('copilot.regenerate')}
          className={buttonClass}
        >
          <RefreshCw className="size-[15px]" />
        </button>
      ) : null}
    </div>
  )
  return (
    <>
      {actions}
      {usage && showsUsage ? (
        <AnswerUsageDetails
          usage={usage}
          provider={provider}
          searched={searched}
        />
      ) : null}
    </>
  )
}

/** A finished search, its own or a report's: billed apart from the answer. */
function looksUpTheWeb(part: UIMessage['parts'][number]): boolean {
  const tool = asToolPart(part)
  if (tool?.state !== 'output-available') return false
  const found =
    tool.toolName === 'web_search'
      ? tool.output?.results
      : tool.toolName === 'deep_research'
        ? tool.output?.sources
        : null
  return Array.isArray(found) && found.length > 0
}

// ── Markdown ─────────────────────────────────────────────────────────
//
// Plugins and the component map are module-level on purpose. A fresh
// `components` object is a documented ReactMarkdown gotcha: it remounts
// the whole tree even when the text did not change. The last answer
// streams one token at a time, so this has to be stable there too.

const MARKDOWN_PLUGINS = [remarkGfm]

const MARKDOWN_COMPONENTS: Components = {
  p: ({ children }) => (
    <p className="[&:not(:last-child)]:mb-2.5">{children}</p>
  ),
  h1: ({ children }) => (
    <h1 className="mt-4 mb-1.5 font-display text-[19px] leading-tight font-semibold tracking-[-0.03em] first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-4 mb-1.5 font-display text-[19px] leading-tight font-semibold tracking-[-0.03em] first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-3 mb-1 text-[14.5px] leading-snug font-semibold first:mt-0">
      {children}
    </h3>
  ),
  ul: ({ children }) => (
    <ul className="marker:text-muted-foreground mb-2.5 list-disc space-y-1 pl-4">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="marker:text-muted-foreground mb-2.5 list-decimal space-y-1 pl-4">
      {children}
    </ol>
  ),
  li: ({ children }) => <li>{children}</li>,
  strong: ({ children }) => (
    <strong className="font-semibold">{children}</strong>
  ),
  // An answer loads nothing from the web by itself: a picture's address is
  // written by the model, and it would be fetched without anybody asking.
  img: ({ alt }) => <>{alt}</>,
  code: ({ children, className }) => {
    // Fenced blocks are handled by `pre` below, which owns the chrome.
    // This only ever sees inline spans and the block's inner text.
    if (className?.includes('language-')) return <>{children}</>
    return (
      <code className="rounded-[5px] bg-(--ai-tile) px-1 py-0.5 font-mono text-[13px]">
        {children}
      </code>
    )
  },
  // The fence, not the inner <code>: a block needs a header with the
  // language and its actions, and a <div> is not valid inside <pre>.
  pre: ({ children }) => {
    const fence = readFence(children)
    if (!fence) return null
    return <AssistantCodeBlock code={fence.code} language={fence.language} />
  },
  table: ({ children }) => (
    <div className="assistant-tile -mx-1.5 my-2.5 overflow-x-auto px-3.5 py-2">
      <table className="w-full border-collapse text-[13px]">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="text-muted-foreground py-1.5 pr-3 text-left text-[12px] font-medium last:pr-0">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="py-1.5 pr-3 tabular-nums last:pr-0">{children}</td>
  ),
  blockquote: ({ children }) => (
    <blockquote className="text-muted-foreground my-2.5 border-l-2 border-current pl-3">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-3 border-(--pane-rule)" />,
  a: ({ children, href }) => {
    const shown = shownBy(href)
    if (shown) return <ShowWord target={shown}>{children}</ShowWord>
    const remembered = memoryLinked(href)
    if (remembered) return <MemoryMark id={remembered} />
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold decoration-from-font underline underline-offset-2"
      >
        {children}
      </a>
    )
  },
}

const MarkdownContent = memo(function MarkdownContent({
  text,
}: {
  text: string
}) {
  return (
    <ReactMarkdown
      remarkPlugins={MARKDOWN_PLUGINS}
      components={MARKDOWN_COMPONENTS}
    >
      {text}
    </ReactMarkdown>
  )
})

/** Read the source and the language out of a markdown fence's children. */
function readFence(
  children: ReactNode,
): { code: string; language: string | null } | null {
  const node = Array.isArray(children) ? children[0] : children
  if (!isValidElement(node)) return null
  const props = node.props as { className?: string; children?: ReactNode }
  const code = flattenText(props.children)
  if (!code.trim()) return null
  const match = props.className?.match(/language-([\w+-]+)/)
  return {
    code: code.replace(/\n$/, ''),
    language: match ? match[1].toLowerCase() : null,
  }
}

function flattenText(node: ReactNode): string {
  if (typeof node === 'string') return node
  if (typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(flattenText).join('')
  if (isValidElement(node)) {
    return flattenText((node.props as { children?: ReactNode }).children)
  }
  return ''
}
