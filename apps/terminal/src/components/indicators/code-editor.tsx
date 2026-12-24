// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { codeKnobs } from './code-knobs'

import type { SdkCompletion } from '@/lib/python/sdk-completions'
import type {
  Completion,
  CompletionContext,
  CompletionResult,
} from '@codemirror/autocomplete'
import type { Diagnostic } from '@codemirror/lint'
import type { EditorView } from '@codemirror/view'
import { importChunk } from '@/lib/lazy-chunk'
import {
  MEMBER_COMPLETIONS,
  PAIRLENS_COMPLETIONS,
  TA_COMPLETIONS,
  lookupSdkSymbol,
} from '@/lib/python/sdk-completions'

/** The entry module of a script — the only file the meta/compute contract applies to. */
const ENTRY_FILE = 'main.py'

/** Past this many parse errors the file is broken enough that more noise doesn't help. */
const MAX_SYNTAX_DIAGNOSTICS = 40

type CodeEditorProps = {
  value: string
  onChange: (value: string) => void
  /** Invoked on Cmd/Ctrl+S inside the editor. */
  onSave?: () => void
  /** Invoked on Cmd/Ctrl+Enter inside the editor. */
  onRun?: () => void
  /**
   * Path of the file being edited, e.g. `main.py` or `helpers/ema.py`. The
   * `meta`/`compute` contract warnings only fire for the entry module, so they
   * stay off until the editor is told which file it is showing.
   */
  filePath?: string
  /**
   * Receives an "insert this text at the cursor" function once the editor is
   * live, and null on unmount. Lets the SDK reference drop a snippet into the
   * buffer without the workbench reaching into CodeMirror itself.
   */
  onInsertReady?: (insert: ((text: string) => void) | null) => void
  /** A number in the code was dragged to another value. */
  onKnobDragged?: () => void
  className?: string
}

// ── SDK autocompletion ───────────────────────────────────────────────────────
// Pure helpers: they run inside CodeMirror callbacks but import nothing from
// it, so they can live at module scope alongside the SSR-safe lazy imports.

function toCompletion(entry: SdkCompletion): Completion {
  return {
    label: entry.label,
    type: entry.type,
    detail: entry.detail,
    info: entry.info,
    apply: entry.apply,
  }
}

const IDENTIFIER = /[A-Za-z0-9_]/
const FROM_PAIRLENS_IMPORT = /^\s*from\s+pairlens(\.ta)?\s+import\s+([\w\s,]*)$/
const MEMBER_ACCESS = /([A-Za-z_]\w*)\.([A-Za-z_]\w*)?$/
const TRAILING_WORD = /[A-Za-z_]\w*$/

const TOP_LEVEL_OPTIONS: Array<Completion> = [
  ...PAIRLENS_COMPLETIONS,
  ...TA_COMPLETIONS,
].map(toCompletion)
const PAIRLENS_OPTIONS: Array<Completion> =
  PAIRLENS_COMPLETIONS.map(toCompletion)
const TA_OPTIONS: Array<Completion> = TA_COMPLETIONS.map(toCompletion)
const MEMBER_OPTIONS: Record<string, Array<Completion>> = Object.fromEntries(
  Object.entries(MEMBER_COMPLETIONS).map(([name, entries]) => [
    name,
    entries.map(toCompletion),
  ]),
)

/**
 * Completes the Pairlens Python SDK: `from pairlens import ...` lists, members
 * of the namespace objects (`input.`, `ctx.`, `ta.`, ...) and bare SDK names.
 * Registered as language data rather than an `override`, so CodeMirror keeps
 * running lang-python's own local/global sources for the user's identifiers.
 */
function sdkCompletionSource(
  context: CompletionContext,
): CompletionResult | null {
  const line = context.state.doc.lineAt(context.pos)
  const before = line.text.slice(0, context.pos - line.from)

  const fromImport = FROM_PAIRLENS_IMPORT.exec(before)
  if (fromImport) {
    const typed = TRAILING_WORD.exec(fromImport[2] ?? '')?.[0] ?? ''
    return {
      from: context.pos - typed.length,
      options: fromImport[1] ? TA_OPTIONS : PAIRLENS_OPTIONS,
      validFor: /^\w*$/,
    }
  }

  const member = MEMBER_ACCESS.exec(before)
  if (member) {
    const options =
      member[1] === 'pairlens' ? PAIRLENS_OPTIONS : MEMBER_OPTIONS[member[1]]
    if (!options) return null
    const typed = member[2] ?? ''
    return {
      from: context.pos - typed.length,
      options,
      validFor: /^\w*$/,
    }
  }

  const word = context.matchBefore(/\w*/)
  if (!word || (word.from === word.to && !context.explicit)) return null
  return { from: word.from, options: TOP_LEVEL_OPTIONS, validFor: /^\w*$/ }
}

/**
 * The SDK symbol under `offset` in `text`, plus the exact range it spans.
 * A leading `object.` qualifies the lookup so `input.int` resolves to the
 * builder and not to Python's `int`.
 */
function sdkSymbolAt(
  text: string,
  offset: number,
): { entry: SdkCompletion; start: number; end: number } | null {
  let start = offset
  let end = offset
  while (start > 0 && IDENTIFIER.test(text[start - 1])) start--
  while (end < text.length && IDENTIFIER.test(text[end])) end++
  if (start === end) return null

  let qualifier: string | null = null
  if (start > 0 && text[start - 1] === '.') {
    let qualifierStart = start - 1
    while (qualifierStart > 0 && IDENTIFIER.test(text[qualifierStart - 1])) {
      qualifierStart--
    }
    qualifier = text.slice(qualifierStart, start - 1) || null
  }

  const entry = lookupSdkSymbol(text.slice(start, end), qualifier)
  return entry ? { entry, start, end } : null
}

/** The one stretch where two texts differ, or null when they are the same. */
export function smallestChange(
  before: string,
  after: string,
): { from: number; to: number; insert: string } | null {
  if (before === after) return null
  const most = Math.min(before.length, after.length)
  let from = 0
  while (from < most && before[from] === after[from]) from += 1
  let tail = 0
  while (
    tail < most - from &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail += 1
  }
  return {
    from,
    to: before.length - tail,
    insert: after.slice(from, after.length - tail),
  }
}

/**
 * Minimal CodeMirror 6 wrapper (Python). The editor is created imperatively in
 * an effect — CodeMirror is browser-only, and the route module may still be
 * evaluated during SSR, so every `@codemirror/*` import stays inside the
 * effect (same lazy-import pattern as the plugin sandbox worker).
 *
 * On top of syntax highlighting it teaches the editor the indicator SDK:
 * completions and hover docs sourced from `lib/python/sdk-completions`, plus a
 * Lezer-tree linter that surfaces Python syntax errors as you type without
 * paying for a Pyodide round trip.
 *
 * Until it is ready, and if it never is, the same code stands there as plain
 * text that can be edited: a workbench with nothing in it reads as lost work.
 *
 * Styling uses the app's CSS variables so the editor follows the active theme
 * (light/dark and theme plugins) without a bundled CodeMirror theme.
 */
export function CodeEditor({
  value,
  onChange,
  onSave,
  onRun,
  filePath,
  onInsertReady,
  onKnobDragged,
  className,
}: CodeEditorProps) {
  const { t } = useTranslation()
  const [live, setLive] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const plainRef = useRef<HTMLTextAreaElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  const onSaveRef = useRef(onSave)
  const onRunRef = useRef(onRun)
  const filePathRef = useRef(filePath)
  const onInsertReadyRef = useRef(onInsertReady)
  const onKnobDraggedRef = useRef(onKnobDragged)
  const tRef = useRef(t)
  onChangeRef.current = onChange
  onSaveRef.current = onSave
  onRunRef.current = onRun
  filePathRef.current = filePath
  onInsertReadyRef.current = onInsertReady
  onKnobDraggedRef.current = onKnobDragged
  tRef.current = t

  useEffect(() => {
    // Read once, here: a panel that is hidden for a moment while this loads
    // must not leave the editor unmade.
    const host = containerRef.current
    if (!host) return
    let cancelled = false
    let view: EditorView | null = null

    const start = async () => {
      const [
        { basicSetup },
        viewModule,
        stateModule,
        { python, pythonLanguage },
        { HighlightStyle, indentUnit, syntaxHighlighting, syntaxTree },
        { linter },
        { tags },
      ] = await Promise.all([
        importChunk(() => import('codemirror')),
        importChunk(() => import('@codemirror/view')),
        importChunk(() => import('@codemirror/state')),
        importChunk(() => import('@codemirror/lang-python')),
        importChunk(() => import('@codemirror/language')),
        importChunk(() => import('@codemirror/lint')),
        importChunk(() => import('@lezer/highlight')),
      ])
      if (cancelled) return
      const { EditorView: View, keymap, hoverTooltip } = viewModule
      const { Prec } = stateModule

      const theme = View.theme({
        '&': {
          height: '100%',
          fontSize: '12px',
          backgroundColor: 'transparent',
          color: 'var(--foreground)',
        },
        '&.cm-focused': { outline: 'none' },
        '.cm-scroller': {
          fontFamily: 'var(--font-mono)',
          lineHeight: '19.6px',
          scrollbarWidth: 'thin',
          scrollbarColor: 'var(--key) transparent',
        },
        '.cm-content': {
          caretColor: 'var(--foreground)',
          padding: '4px 0 14px',
        },
        '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--foreground)' },
        '.cm-gutters': {
          backgroundColor: 'transparent',
          color: 'color-mix(in oklab, var(--quiet) 62%, transparent)',
          border: 'none',
        },
        '.cm-activeLine': {
          backgroundColor: 'color-mix(in oklab, var(--well) 70%, transparent)',
        },
        '.cm-activeLineGutter': {
          backgroundColor: 'transparent',
          color: 'var(--foreground)',
        },
        '.cm-foldPlaceholder': {
          backgroundColor: 'var(--raised)',
          color: 'var(--quiet)',
          border: 'none',
        },
        // A number you can drag: a solid block in the section's gold.
        '.cm-knob': {
          display: 'inline-block',
          margin: '0 1px',
          padding: '0 6px',
          borderRadius: '6px',
          backgroundColor: 'var(--section-indicators)',
          color: 'var(--ink)',
          fontWeight: '600',
          cursor: 'ew-resize',
          touchAction: 'none',
          transition: 'transform .12s',
        },
        '.cm-knob *': { color: 'var(--ink)' },
        '.cm-knob:hover': { transform: 'scale(1.12)' },
        '.cm-knob:active': { transform: 'scale(1.2)' },
        '&.cm-focused > .cm-scroller .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection':
          {
            backgroundColor:
              'color-mix(in oklch, var(--primary) 22%, transparent)',
          },
        '.cm-selectionMatch': {
          backgroundColor:
            'color-mix(in oklch, var(--primary) 14%, transparent)',
        },
        '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
          backgroundColor:
            'color-mix(in oklch, var(--primary) 18%, transparent)',
          outline: 'none',
        },
        '.cm-tooltip': {
          backgroundColor: 'var(--float)',
          color: 'var(--foreground)',
          border: 'none',
          borderRadius: '10px',
          overflow: 'hidden',
          boxShadow: '0 12px 32px -8px rgb(0 0 0 / .45)',
        },
        '.cm-tooltip.cm-tooltip-autocomplete > ul': {
          fontFamily: 'var(--font-mono)',
          fontSize: '12px',
          padding: '4px',
        },
        '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
          padding: '3px 8px',
          borderRadius: '6px',
        },
        '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
          backgroundColor: 'var(--raised)',
          color: 'var(--foreground)',
        },
        // Signature + prose for SDK symbols, shared by the completion tooltip
        // and the hover card so both read the same way.
        '.cm-completionInfo, .cm-sdk-doc': {
          maxWidth: '380px',
          padding: '8px 10px',
          fontFamily: 'var(--font-sans)',
          fontSize: '12px',
          lineHeight: '1.55',
          color: 'var(--foreground)',
        },
        '.cm-sdk-doc-signature': {
          display: 'block',
          fontFamily: 'var(--font-mono)',
          fontSize: '12px',
          color: 'var(--asset-dex-text)',
          marginBottom: '5px',
          overflowWrap: 'anywhere',
        },
        '.cm-sdk-doc-info': {
          display: 'block',
          color: 'var(--quiet)',
        },
        '.cm-panels': {
          backgroundColor: 'var(--well)',
          color: 'var(--foreground)',
        },
        '.cm-panels.cm-panels-bottom': { borderTop: 'none' },
        '.cm-panels.cm-panels-top': { borderBottom: 'none' },
        '.cm-panel.cm-search': { fontFamily: 'var(--font-text)' },
        '.cm-textfield': {
          backgroundColor: 'var(--raised)',
          border: 'none',
          borderRadius: '8px',
          padding: '5px 8px',
        },
        '.cm-button': {
          backgroundImage: 'none',
          backgroundColor: 'var(--raised)',
          border: 'none',
          borderRadius: '8px',
          padding: '5px 10px',
        },
      })

      // The code speaks in the class colours' readable variants: they are the
      // one set of hues that is legible on every theme, light and dark.
      const highlight = HighlightStyle.define([
        { tag: tags.keyword, color: 'var(--asset-dex-text)' },
        {
          tag: [tags.string, tags.special(tags.string)],
          color: 'var(--asset-prediction-text)',
        },
        {
          tag: [tags.number, tags.bool, tags.null],
          color: 'var(--asset-spot-text)',
        },
        { tag: tags.comment, color: 'var(--quiet)', fontStyle: 'italic' },
        {
          tag: [
            tags.function(tags.variableName),
            tags.function(tags.propertyName),
            tags.className,
            tags.typeName,
          ],
          color: 'var(--asset-memecoin-text)',
        },
        { tag: tags.propertyName, color: 'var(--foreground)' },
        {
          tag: [tags.operator, tags.punctuation],
          color: 'var(--foreground)',
        },
        { tag: tags.definition(tags.variableName), color: 'var(--foreground)' },
      ])

      // Hover docs for any SDK symbol under the pointer, rendered with the
      // same signature/prose pair the completion tooltip shows.
      const sdkHover = hoverTooltip((hoverView, pos, side) => {
        const line = hoverView.state.doc.lineAt(pos)
        const offset = pos - line.from
        const hit = sdkSymbolAt(line.text, offset)
        if (!hit) return null
        if (
          (hit.start === offset && side < 0) ||
          (hit.end === offset && side > 0)
        ) {
          return null
        }
        return {
          pos: line.from + hit.start,
          end: line.from + hit.end,
          above: true,
          create: () => {
            const dom = document.createElement('div')
            dom.className = 'cm-sdk-doc'
            const signature = document.createElement('span')
            signature.className = 'cm-sdk-doc-signature'
            signature.textContent = `${hit.entry.label}${hit.entry.detail ? ` ${hit.entry.detail}` : ''}`
            dom.appendChild(signature)
            if (hit.entry.info) {
              const info = document.createElement('span')
              info.className = 'cm-sdk-doc-info'
              info.textContent = hit.entry.info
              dom.appendChild(info)
            }
            return { dom }
          },
        }
      })

      // Diagnostics straight off the Lezer tree — no Python round trip, so it
      // can run while the user types. Error nodes become syntax errors; the
      // entry module additionally has to declare `meta` and `compute`.
      const sdkLinter = linter(
        (lintView) => {
          const state = lintView.state
          if (state.doc.length === 0) return []
          const diagnostics: Array<Diagnostic> = []
          const tree = syntaxTree(state)
          const seen = new Set<number>()

          tree.iterate({
            enter: (node) => {
              if (!node.type.isError) return
              if (diagnostics.length >= MAX_SYNTAX_DIAGNOSTICS) return false
              if (seen.has(node.from)) return
              seen.add(node.from)
              let from = node.from
              let to = node.to
              if (to <= from) {
                if (from < state.doc.length) to = from + 1
                else if (from > 0) from -= 1
                else return
              }
              diagnostics.push({
                from,
                to,
                severity: 'error',
                message: tRef.current('indicatorsPage.syntaxErrorDiagnostic', {
                  defaultValue: 'Syntax error',
                }),
              })
            },
          })

          if (filePathRef.current === ENTRY_FILE) {
            let hasMeta = false
            let hasCompute = false
            const cursor = tree.cursor()
            if (cursor.firstChild()) {
              do {
                if (cursor.name === 'AssignStatement') {
                  const target = cursor.node.firstChild
                  if (
                    target &&
                    state.doc.sliceString(target.from, target.to) === 'meta'
                  ) {
                    hasMeta = true
                  }
                } else if (cursor.name === 'FunctionDefinition') {
                  const name = cursor.node.getChild('VariableName')
                  if (
                    name &&
                    state.doc.sliceString(name.from, name.to) === 'compute'
                  ) {
                    hasCompute = true
                  }
                }
              } while (cursor.nextSibling())
            }
            const first = state.doc.line(1)
            if (!hasMeta) {
              diagnostics.push({
                from: first.from,
                to: first.to,
                severity: 'warning',
                message: tRef.current('indicatorsPage.missingMetaDiagnostic', {
                  defaultValue:
                    'main.py defines no top-level `meta = indicator(...)` — the chart has nothing to draw.',
                }),
              })
            }
            if (!hasCompute) {
              diagnostics.push({
                from: first.from,
                to: first.to,
                severity: 'warning',
                message: tRef.current(
                  'indicatorsPage.missingComputeDiagnostic',
                  {
                    defaultValue:
                      'main.py defines no top-level `def compute(ctx)` — the script will fail to load.',
                  },
                ),
              })
            }
          }

          return diagnostics
        },
        { delay: 400 },
      )

      view = new View({
        parent: host,
        doc: valueRef.current,
        extensions: [
          // Cmd/Ctrl+S and Cmd/Ctrl+Enter must win over the default keymap in
          // basicSetup (Mod-Enter is otherwise a plain newline).
          Prec.highest(
            keymap.of([
              {
                key: 'Mod-s',
                run: () => {
                  onSaveRef.current?.()
                  return true
                },
              },
              {
                key: 'Mod-Enter',
                run: () => {
                  if (!onRunRef.current) return false
                  onRunRef.current()
                  return true
                },
              },
            ]),
          ),
          basicSetup,
          python(),
          pythonLanguage.data.of({ autocomplete: sdkCompletionSource }),
          sdkHover,
          sdkLinter,
          indentUnit.of('    '),
          theme,
          syntaxHighlighting(highlight),
          // Only the entry module declares inputs, so only it has blocks.
          ...(filePathRef.current === ENTRY_FILE
            ? [
                codeKnobs(
                  { view: viewModule, state: stateModule },
                  {
                    title: () => tRef.current('indicatorsPage.dragToChange'),
                    onDragged: () => onKnobDraggedRef.current?.(),
                  },
                ),
              ]
            : []),
          View.updateListener.of((update) => {
            if (update.docChanged) {
              const doc = update.state.doc.toString()
              valueRef.current = doc
              onChangeRef.current(doc)
            }
          }),
        ],
      })
      viewRef.current = view
      // Somebody who started typing in the plain text keeps their place.
      const plain = plainRef.current
      if (plain && document.activeElement === plain) {
        view.dispatch({
          selection: { anchor: plain.selectionStart, head: plain.selectionEnd },
        })
        view.focus()
      }
      setLive(true)
      // Hand the workbench a way to drop text at the cursor (SDK reference
      // snippets). Replaces the selection if there is one, then focuses back.
      onInsertReadyRef.current?.((text: string) => {
        const target = viewRef.current
        if (!target) return
        const { from, to } = target.state.selection.main
        target.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
        })
        target.focus()
      })
    }

    // The code is on screen either way, see the plain text below.
    start().catch((error: unknown) => {
      console.error('[code-editor] could not start', error)
    })

    return () => {
      cancelled = true
      setLive(false)
      onInsertReadyRef.current?.(null)
      view?.destroy()
      viewRef.current = null
    }
  }, [])

  // A value that changed outside the editor: a tile that was dragged, the
  // assistant, a formatter. Only the part that differs is replaced, so the
  // cursor and the scroll stay where they are.
  useEffect(() => {
    valueRef.current = value
    const view = viewRef.current
    if (!view) return
    const change = smallestChange(view.state.doc.toString(), value)
    if (change) view.dispatch({ changes: change })
  }, [value])

  return (
    <div
      className={cn(
        'relative h-full min-h-0 overflow-hidden text-left',
        className,
      )}
    >
      <div className="h-full" ref={containerRef} />
      {live ? null : (
        // The code itself, from the first frame, on the lines the editor is
        // about to put it on. If the editor never comes (a dropped connection,
        // a stale tab), this is still the code and can still be edited.
        <textarea
          aria-label={filePath}
          autoCapitalize="off"
          autoCorrect="off"
          className="absolute inset-0 resize-none overflow-auto bg-transparent pt-1 pb-3.5 font-mono text-[12px] leading-[19.6px] whitespace-pre text-foreground outline-none"
          onChange={(event) => {
            valueRef.current = event.target.value
            onChange(event.target.value)
          }}
          onKeyDown={(event) => {
            if (!(event.metaKey || event.ctrlKey)) return
            if (event.key === 's') onSave?.()
            else if (event.key === 'Enter') onRun?.()
            else return
            event.preventDefault()
          }}
          ref={plainRef}
          spellCheck={false}
          style={{ paddingLeft: `calc(${gutterDigits(value)}ch + 28px)` }}
          value={value}
        />
      )}
    </div>
  )
}

/** How wide the line numbers will be, so the text does not step aside. */
function gutterDigits(text: string): number {
  return String(text.split('\n').length).length
}
