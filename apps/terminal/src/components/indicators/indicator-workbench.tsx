// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Writing an indicator or a strategy: the scripts, the code of one of them,
 * and what it does on real candles.
 *
 * The code is the one place a number lives. Dragging it in the editor, or its
 * tile under the chart or next to a backtest, types the new value into the
 * code, and the picture follows. Nothing is saved until you save or run.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  BookOpen,
  History,
  Library,
  Package,
  Play,
  Save,
  Wand2,
} from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@pairlens/ui/components/ui/resizable'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { BacktestView } from './backtest-view'
import { CodeEditor } from './code-editor'
import { ExportPluginDialog } from './export-plugin-dialog'
import { FileTabs } from './file-tabs'
import { ImportScriptDialog } from './import-script-dialog'
import { IndicatorsAssistantSurface } from './indicators-assistant-surface'
import { IndicatorsEmptyState } from './indicators-empty-state'
import { LibrariesDialog } from './libraries-dialog'
import { ScriptList } from './script-list'
import { ScriptPreview } from './script-preview'
import { SdkReferenceDialog } from './sdk-reference'
import { DEFAULT_BAR_COUNT, TargetChips } from './target-chips'
import { useScriptRun } from './use-script-run'
import { VersionHistoryDialog } from './version-history'

import type { ReactNode } from 'react'
import type { Timeframe } from '@pairlens/fast-financial-charts/types'
import type { RunTarget } from './use-script-run'
import type { RunFrom } from '@/lib/analytics-events'
import type { AssistantWorkbenchBridge } from '@/lib/assistant/assistant-tools'
import type { KnobValue } from '@/lib/indicators/script-knobs'
import type {
  IndicatorFile,
  IndicatorScript,
} from '@/stores/indicator-scripts-store'
import { AiSpotlight } from '@/components/assistant-dock/ai-spotlight'
import {
  HEADER_CHIP,
  HEADER_CHIP_MUTED,
  HEADER_GROUP,
  HEADER_ICON,
  HEADER_TAB,
} from '@/components/chrome/header-chrome'
import { PAGE_COLUMN_FLUSH, PAGE_GROUND } from '@/components/chrome/page-chrome'
import { ShortcutHint } from '@/components/shortcut-hints'
import { usePythonConsole } from '@/hooks/use-python-console'
import { useSearchSelection } from '@/hooks/use-search-selection'
import { track } from '@/lib/analytics-events'
import {
  WORKBENCH_SERVICE_NAME,
  WORKBENCH_SERVICE_OWNER,
} from '@/lib/assistant-core/workbench-service'
import { RUN_KEYS, asksToRun } from '@/lib/indicators/run-keys'
import {
  applyChange,
  knobChange,
  metaWithKnobs,
  numbersBack,
  readKnobs,
} from '@/lib/indicators/script-knobs'
import { useMarketData } from '@/lib/market-data-provider'
import { ABOUT, toast } from '@/lib/messages'
import { flyInto } from '@/lib/motion/fly-into'
import { usePairlens } from '@/lib/pairlens-provider'
import { getPythonRuntime } from '@/lib/python/python-runtime'
import { useServiceRegistry } from '@/lib/service-registry-context'
import { SCRIPT_EDITOR_SPOTLIGHT_ID } from '@/stores/ai-spotlight-store'
import {
  ENTRY_FILE,
  scriptFiles,
  useIndicatorScriptsStore,
} from '@/stores/indicator-scripts-store'

const DEFAULT_TARGET: RunTarget = {
  market: 'okx',
  pair: 'BTC-USDT',
  timeframe: '1h',
  bars: DEFAULT_BAR_COUNT,
}

/** Timeframes the chart engine understands; venue lists are cut to these. */
const CHART_TIMEFRAMES: Array<Timeframe> = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '1d',
  '3d',
  '1w',
  '1M',
]

type View = 'code' | 'test'

/** Drafts are per file, not per script: one editor buffer per open file. */
function draftKey(scriptId: string, path: string): string {
  return `${scriptId}::${path}`
}

const findScript = (id: string | null) =>
  useIndicatorScriptsStore.getState().scripts.find((s) => s.id === id)

export function IndicatorWorkbench({
  focusScriptId = null,
  slot = null,
}: {
  /**
   * The script the URL names. The workbench writes its selection back, so
   * `?script=` always says which script is open.
   */
  focusScriptId?: string | null
  /** The end of the page's top bar, where the open script's actions go. */
  slot?: HTMLElement | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const scripts = useIndicatorScriptsStore((s) => s.scripts)
  const loaded = useIndicatorScriptsStore((s) => s.loaded)
  const load = useIndicatorScriptsStore((s) => s.load)
  const cacheMeta = useIndicatorScriptsStore((s) => s.cacheMeta)
  const setFileSource = useIndicatorScriptsStore((s) => s.setFileSource)
  const addModule = useIndicatorScriptsStore((s) => s.addModule)
  const renameModule = useIndicatorScriptsStore((s) => s.renameModule)
  const deleteModule = useIndicatorScriptsStore((s) => s.deleteModule)
  const marketData = useMarketData()
  const { pluginsReady } = usePairlens()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [views, setViews] = useState<Record<string, View>>({})
  const [activePaths, setActivePaths] = useState<Record<string, string>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [target, setTarget] = useState(DEFAULT_TARGET)

  const [exportScript, setExportScript] = useState<IndicatorScript | null>(null)
  const [historyScript, setHistoryScript] = useState<IndicatorScript | null>(
    null,
  )
  const [importOpen, setImportOpen] = useState(false)
  const [referenceOpen, setReferenceOpen] = useState(false)
  const [librariesOpen, setLibrariesOpen] = useState(false)
  const [formatting, setFormatting] = useState(false)

  const { lines: consoleLines, clear: clearConsole } =
    usePythonConsole(selectedId)

  useEffect(() => {
    load()
  }, [load])

  const selected = scripts.find((s) => s.id === selectedId) ?? null

  // Open the first script once they are here, and never one that is gone.
  useEffect(() => {
    if (!loaded) return
    if (selectedId && scripts.some((s) => s.id === selectedId)) return
    setSelectedId(scripts[0]?.id ?? null)
  }, [loaded, scripts, selectedId])

  // The URL and the selection are one thing: a link opens that script, and
  // picking another one in the list rewrites the address.
  const selectScriptFromUrl = useCallback((id: string) => {
    if (!findScript(id)) return false
    setSelectedId(id)
    return true
  }, [])
  const writeScriptToUrl = useCallback(
    (id: string | null, { replace }: { replace: boolean }) => {
      void navigate({
        to: '/indicators',
        search: id ? { script: id } : {},
        replace,
      })
    },
    [navigate],
  )
  useSearchSelection({
    param: focusScriptId,
    selected: selectedId,
    select: selectScriptFromUrl,
    write: writeScriptToUrl,
    ready: loaded,
  })

  // A strategy that has run before opens on its result, everything else on
  // its code. Decided once: the first run of a new strategy must not take its
  // code away from whoever is writing it.
  const opensOn: View = selected?.meta?.strategy ? 'test' : 'code'
  const chosen = selected ? views[selected.id] : undefined
  useEffect(() => {
    if (!selectedId || chosen) return
    setViews((before) => ({ ...before, [selectedId]: opensOn }))
  }, [selectedId, chosen, opensOn])
  const showView = useCallback((id: string, view: View) => {
    setViews((before) => ({ ...before, [id]: view }))
  }, [])

  const aim = useCallback((patch: Partial<RunTarget>) => {
    setTarget((before) => ({ ...before, ...patch }))
  }, [])

  // The first venue there is, when the usual one is not installed.
  const marketIds = marketData.availableMarkets.map((m) => m.marketId)
  const hasMarket = marketIds.includes(target.market)
  const firstMarket = marketIds.at(0)
  useEffect(() => {
    if (!hasMarket && firstMarket) aim({ market: firstMarket })
  }, [hasMarket, firstMarket, aim])

  const timeframes = useMemo(() => {
    const supported = marketData.getTimeframes(target.market)
    const usable = CHART_TIMEFRAMES.filter((tf) => supported.includes(tf))
    return usable.length > 0 ? usable : CHART_TIMEFRAMES
  }, [marketData, target.market])
  // One the venue does not have would run on a series other than the one named.
  const hasTimeframe = timeframes.includes(target.timeframe)
  useEffect(() => {
    if (!hasTimeframe) aim({ timeframe: timeframes[0] })
  }, [hasTimeframe, timeframes, aim])

  // The script's files with what is in the editor laid over them.
  const files: Array<IndicatorFile> = useMemo(() => {
    if (!selected) return []
    return scriptFiles(selected).map((file) => ({
      path: file.path,
      source: drafts[draftKey(selected.id, file.path)] ?? file.source,
    }))
  }, [selected, drafts])
  const dirtyPaths = useMemo(() => {
    const saved = selected ? scriptFiles(selected) : []
    return new Set(
      files
        .filter(
          (file) =>
            saved.find((s) => s.path === file.path)?.source !== file.source,
        )
        .map((file) => file.path),
    )
  }, [selected, files])
  const dirty = dirtyPaths.size > 0

  // Back to the entry when the open file was deleted or renamed away.
  const requestedPath = selected ? activePaths[selected.id] : undefined
  const activePath =
    requestedPath && files.some((f) => f.path === requestedPath)
      ? requestedPath
      : ENTRY_FILE
  const sourceOf = (path: string) =>
    files.find((file) => file.path === path)?.source ?? ''

  const selectFile = useCallback(
    (path: string) => {
      if (!selectedId) return
      setActivePaths((paths) => ({ ...paths, [selectedId]: path }))
    },
    [selectedId],
  )
  const writeDraft = useCallback(
    (path: string, source: string) => {
      if (!selectedId) return
      setDrafts((d) => ({ ...d, [draftKey(selectedId, path)]: source }))
    },
    [selectedId],
  )
  /** Drop the buffer of a file that no longer exists under that path. */
  const forgetDraft = useCallback((scriptId: string, path: string) => {
    setDrafts((d) => {
      const next = { ...d }
      delete next[draftKey(scriptId, path)]
      return next
    })
  }, [])

  /** Persist every file whose buffer differs from what is stored. */
  const saveFiles = useCallback(
    (script: IndicatorScript, next: Array<IndicatorFile>) => {
      const saved = scriptFiles(script)
      const changed = next.filter((file) => {
        const before = saved.find((f) => f.path === file.path)
        return before !== undefined && before.source !== file.source
      })
      for (const file of changed) {
        setFileSource(script.id, file.path, file.source)
      }
      return changed.length > 0
    },
    [setFileSource],
  )

  const script = useScriptRun({
    script: selected,
    files,
    target,
    ready: pluginsReady && hasMarket && hasTimeframe,
    onSave: saveFiles,
    onStart: clearConsole,
  })
  const { run } = script

  const handleSave = () => {
    if (!selected || !saveFiles(selected, files)) return
    // Charts and bots read the description of the last run. Its numbers are
    // the only part of it that can be known without running the code.
    if (selected.meta) {
      cacheMeta(selected.id, {
        meta: metaWithKnobs(selected.meta, readKnobs(sourceOf(ENTRY_FILE))),
      })
    }
    track('python_indicator_saved')
  }
  const busy = script.running || script.runtimeBusy
  /** The Run in the bar, and the one on the chart while there is one. */
  const barRun = useRef<HTMLButtonElement | null>(null)
  const chartRun = useRef<HTMLButtonElement | null>(null)
  const handleRun = (from: RunFrom) => {
    if (!selected || busy) return
    // Whichever was pressed, the one on the chart goes up into the bar.
    void flyInto(chartRun.current, () => barRun.current)
    void run(selected, files, { save: true, from })
  }
  const runFromKeys = useRef(() => {})
  runFromKeys.current = () => handleRun('keys')
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!asksToRun(event)) return
      event.preventDefault()
      runFromKeys.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const handleDeploy = async () => {
    if (!selected) return
    // A bot runs what is saved. Code that does not run is nothing to deploy.
    if (
      dirty &&
      !(await run(selected, files, { save: true, from: 'deploy' }))
    ) {
      return
    }
    void navigate({ to: '/bots', search: { create: selected.id } })
  }
  const handleFormat = async () => {
    if (!selected || formatting) return
    const before = sourceOf(activePath)
    setFormatting(true)
    try {
      const formatted = await getPythonRuntime().formatCode(before)
      if (formatted !== before) writeDraft(activePath, formatted)
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : String(error),
        ABOUT.indicators,
      )
    } finally {
      setFormatting(false)
    }
  }

  const setKnob = (id: string, value: KnobValue) => {
    const source = sourceOf(ENTRY_FILE)
    const change = knobChange(source, id, value)
    if (change) writeDraft(ENTRY_FILE, applyChange(source, change))
  }
  const entrySource = sourceOf(ENTRY_FILE)
  const savedSource = selected?.source ?? ''
  const resetSource = useMemo(
    () => numbersBack(entrySource, savedSource),
    [entrySource, savedSource],
  )
  const tried = Object.keys(script.tried ?? {}).length > 0
  const resetNumbers = () => {
    script.forgetTried()
    if (resetSource !== entrySource) writeDraft(ENTRY_FILE, resetSource)
  }

  // ── The assistant's way in ──
  // Its tools read refs, so they always see the editor and the target as they
  // are now and not as they were when the conversation started.
  const now = useRef({ selectedId, drafts, target })
  now.current = { selectedId, drafts, target }

  const overlaidFiles = useCallback((scriptId: string) => {
    const found = findScript(scriptId)
    if (!found) return null
    return scriptFiles(found).map((file) => ({
      path: file.path,
      source: now.current.drafts[draftKey(scriptId, file.path)] ?? file.source,
    }))
  }, [])

  const assistantBridge = useMemo<AssistantWorkbenchBridge>(() => {
    const runNow = (scriptId: string | null, on?: RunTarget) => {
      const found = findScript(scriptId)
      const next = found ? overlaidFiles(found.id) : null
      if (found && next) {
        void run(found, next, { save: true, target: on, from: 'assistant' })
      }
    }
    return {
      getSelectedScriptId: () => now.current.selectedId,
      selectScript: (id) => setSelectedId(id),
      getFiles: overlaidFiles,
      applyEdit: (scriptId, path, source) => {
        // Kept like a save of the user's own, version history included. A
        // buffer from before it would hide it, so that goes, and the code is
        // brought up: the assistant's edits are there to be read.
        useIndicatorScriptsStore
          .getState()
          .setFileSource(scriptId, path, source)
        forgetDraft(scriptId, path)
        showView(scriptId, 'code')
      },
      deleteFile: (scriptId, path) => {
        useIndicatorScriptsStore.getState().deleteModule(scriptId, path)
        forgetDraft(scriptId, path)
      },
      runPreview: (scriptId) => runNow(scriptId),
      getPreviewTarget: () => now.current.target,
      setPreviewTarget: (patch) => {
        const next = { ...now.current.target, ...patch } as RunTarget
        now.current.target = next
        setTarget(next)
        // Handed over: the state still holds the old one.
        runNow(now.current.selectedId, next)
      },
    }
  }, [overlaidFiles, forgetDraft, showView, run])

  // The workbench renders below the outlet, out of reach of the assistant
  // above it, so its handle goes through the registry the chart uses too.
  const serviceRegistry = useServiceRegistry()
  useEffect(
    () =>
      serviceRegistry.register(
        WORKBENCH_SERVICE_OWNER,
        WORKBENCH_SERVICE_NAME,
        assistantBridge,
      ),
    [serviceRegistry, assistantBridge],
  )

  /** Set by the editor once CodeMirror is live; null while it is not. */
  const insertRef = useRef<((text: string) => void) | null>(null)

  const doing =
    script.status === 'booting' || script.status === 'idle'
      ? t('indicatorsPage.runtimeBooting')
      : script.status === 'installing'
        ? t('indicatorsPage.runtimeInstalling')
        : t('indicatorsPage.running')
  // One that runs on its own is already on its way.
  const loading =
    busy || (script.runsItself && !script.current && !script.error)
      ? doing
      : null
  // The chart holds the big one, and there is one loud Run at a time.
  const waits = !loading && !script.current && !script.error

  const { meta } = script
  const view = meta?.strategy ? (chosen ?? opensOn) : 'code'
  // Only once they are loaded: until then "no scripts" is a guess.
  const empty = loaded && scripts.length === 0

  const chips = (
    <TargetChips target={target} timeframes={timeframes} onChange={aim} />
  )
  const numbers = {
    knobs: script.knobs,
    params: script.params,
    onKnob: setKnob,
    onTry: script.tryParam,
    onDragged: () => track('python_indicator_number_dragged', { from: 'tile' }),
  }

  return (
    <div className={PAGE_GROUND}>
      <IndicatorsAssistantSurface
        script={selected}
        activePath={activePath}
        files={files.map((file) => file.path)}
        dirty={dirty}
        count={scripts.length}
        preview={target}
      />
      {slot && selected
        ? createPortal(
            <div className={HEADER_GROUP}>
              {meta?.strategy ? (
                <div
                  role="group"
                  aria-label={t('indicatorsPage.views')}
                  className="mr-1 flex gap-[3px]"
                >
                  {(
                    [
                      ['code', ENTRY_FILE],
                      ['test', t('indicatorsPage.backtest')],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={view === id}
                      onClick={() => showView(selected.id, id)}
                      className={cn(
                        HEADER_TAB,
                        'px-3 font-semibold',
                        view === id &&
                          'bg-raised text-foreground hover:bg-raised',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
              <button
                type="button"
                disabled={!selected.meta}
                onClick={() => setExportScript(selected)}
                aria-label={t('indicatorsPage.export')}
                title={t('indicatorsPage.export')}
                className={cn(HEADER_CHIP_MUTED, OFF)}
              >
                <Package className="size-4" />
                <span className="max-xl:hidden">
                  {t('indicatorsPage.export')}
                </span>
              </button>
              <button
                type="button"
                disabled={!dirty}
                onClick={handleSave}
                className={cn(HEADER_CHIP, OFF)}
              >
                <Save className="size-4" />
                {t('indicatorsPage.save')}
              </button>
              <button
                ref={barRun}
                type="button"
                disabled={loading !== null}
                aria-busy={loading !== null}
                onClick={() => handleRun('bar')}
                className={cn(
                  HEADER_CHIP,
                  'font-semibold disabled:pointer-events-none',
                  !waits &&
                    'bg-primary text-primary-foreground hover:bg-primary hover:brightness-110',
                )}
              >
                {loading ? (
                  <Spinner className="size-[15px]" />
                ) : (
                  <Play className="size-[15px]" strokeWidth={2.5} />
                )}
                {t('indicatorsPage.run')}
                <ShortcutHint keys={RUN_KEYS} />
              </button>
            </div>,
            slot,
          )
        : null}

      {empty ? (
        <IndicatorsEmptyState onImport={() => setImportOpen(true)} />
      ) : (
        <ScriptList
          selectedId={selectedId}
          onSelect={setSelectedId}
          onExport={setExportScript}
          onShowHistory={setHistoryScript}
          onImport={() => setImportOpen(true)}
        />
      )}

      {selected && meta && view === 'test' ? (
        <BacktestView
          key={selected.id}
          name={selected.name}
          chips={chips}
          run={script.current}
          meta={meta}
          result={script.backtest}
          error={script.error}
          loading={loading}
          changed={tried || resetSource !== entrySource}
          onReset={resetNumbers}
          onDeploy={() => void handleDeploy()}
          onOpenCode={() => showView(selected.id, 'code')}
          {...numbers}
        />
      ) : selected ? (
        <ResizablePanelGroup
          orientation="horizontal"
          className="min-h-0 min-w-0 flex-1"
        >
          <ResizablePanel defaultSize={49} minSize={30}>
            {/* The spotlight rides the wrapper: the editor hands its container
                to CodeMirror, which owns everything inside it. */}
            <section
              data-lit-host
              data-lit-panel
              aria-label={activePath}
              className={cn(PAGE_COLUMN_FLUSH, 'relative isolate')}
            >
              <AiSpotlight
                id={SCRIPT_EDITOR_SPOTLIGHT_ID}
                label={t('assistant.spotlight.scriptEditor')}
                description="The script editor in the indicator workbench. Point here after writing or changing code the user should read."
              />
              <FileTabs
                files={files}
                activePath={activePath}
                dirtyPaths={dirtyPaths}
                onSelect={selectFile}
                onAdd={(path) => addModule(selected.id, path)}
                onRename={(from, to) => {
                  // What was typed and not saved moves along with the file.
                  const buffer = drafts[draftKey(selected.id, from)] as
                    string | undefined
                  renameModule(selected.id, from, to)
                  forgetDraft(selected.id, from)
                  if (buffer !== undefined) writeDraft(to, buffer)
                }}
                onDelete={(path) => {
                  deleteModule(selected.id, path)
                  forgetDraft(selected.id, path)
                }}
              >
                <Tool
                  label={t('indicatorsPage.sdkRefTitle')}
                  onClick={() => setReferenceOpen(true)}
                >
                  <BookOpen />
                </Tool>
                <Tool
                  label={t('indicatorsPage.librariesTitle')}
                  onClick={() => setLibrariesOpen(true)}
                >
                  <Library />
                </Tool>
                <Tool
                  label={t('indicatorsPage.formatHint')}
                  disabled={formatting || script.runtimeBusy}
                  onClick={() => void handleFormat()}
                >
                  {formatting ? <Spinner /> : <Wand2 />}
                </Tool>
                <Tool
                  label={t('indicatorsPage.versionHistory')}
                  onClick={() => setHistoryScript(selected)}
                >
                  <History />
                </Tool>
              </FileTabs>
              <CodeEditor
                key={`${selected.id}:${activePath}`}
                value={sourceOf(activePath)}
                filePath={activePath}
                onChange={(value) => writeDraft(activePath, value)}
                onSave={handleSave}
                onRun={() => handleRun('keys')}
                onKnobDragged={() =>
                  track('python_indicator_number_dragged', { from: 'code' })
                }
                onInsertReady={(insert) => {
                  insertRef.current = insert
                }}
                className="min-h-0 flex-1"
              />
            </section>
          </ResizablePanel>
          {/* Ground between two cards, and the whole of it can be dragged. */}
          <ResizableHandle className="w-2.5 bg-transparent after:hidden hover:bg-transparent active:bg-transparent" />
          <ResizablePanel defaultSize={51} minSize={30}>
            <ScriptPreview
              key={selected.id}
              script={selected}
              chips={chips}
              target={target}
              candles={script.candles}
              run={script.current}
              result={script.backtest}
              error={script.error}
              loading={loading}
              edited={script.edited}
              cold={script.status === 'idle'}
              runRef={chartRun}
              lines={consoleLines}
              onRun={handleRun}
              onClearConsole={clearConsole}
              onOpenBacktest={() => showView(selected.id, 'test')}
              {...numbers}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      ) : null}

      <ExportPluginDialog
        script={exportScript}
        onClose={() => setExportScript(null)}
      />
      <SdkReferenceDialog
        open={referenceOpen}
        onOpenChange={setReferenceOpen}
        onInsert={(snippet) => {
          insertRef.current?.(snippet)
          setReferenceOpen(false)
        }}
      />
      <LibrariesDialog
        open={librariesOpen}
        onOpenChange={setLibrariesOpen}
        onInsert={(snippet) => {
          insertRef.current?.(snippet)
          setLibrariesOpen(false)
        }}
      />
      <VersionHistoryDialog
        script={historyScript}
        open={historyScript !== null}
        onOpenChange={(open) => !open && setHistoryScript(null)}
      />
      <ImportScriptDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={(id) => {
          setSelectedId(id)
          setImportOpen(false)
        }}
      />
    </div>
  )
}

/** A chip on the bar with nothing to do yet. */
const OFF = 'disabled:pointer-events-none disabled:opacity-50'

function Tool({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(HEADER_ICON, OFF, 'hover:bg-raised [&_svg]:size-[17px]')}
    >
      {children}
    </button>
  )
}
