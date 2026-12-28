// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Running the open script on real candles, and keeping its picture in step
 * with the numbers in its code.
 *
 * Two different speeds. A run registers the code, fetches candles and works
 * everything out: it happens when you ask, and when the pair, the timeframe or
 * the depth changes. A changed number only computes again on the candles that
 * are already there, one at a time and always for the newest value, so the
 * chart follows the hand. The strategy's own numbers (stops, size, fee) need
 * no Python at all.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { defaultPreviewParams } from './preview-params'

import type { PreviewRun } from './indicator-preview'
import type { PreviewParams } from './preview-params'
import type {
  ChartBar,
  IndicatorValuePoint,
} from '@pairlens/fast-financial-charts/types'
import type { RunFrom } from '@/lib/analytics-events'
import type { PythonRuntimeStatus } from '@/lib/python/python-runtime'
import type { CustomIndicatorMeta } from '@pairlens/shared/plugin-types'
import type {
  IndicatorFile,
  IndicatorScript,
} from '@/stores/indicator-scripts-store'
import type { BacktestResult, BacktestSignals } from '@/lib/indicators/backtest'
import type { CandleTarget } from '@/lib/indicators/script-candles'
import type { ScriptKnobs } from '@/lib/indicators/script-knobs'
import { track } from '@/lib/analytics-events'
import { runBacktest } from '@/lib/indicators/backtest'
import {
  resolveRequestSeries,
  toCandleArrays,
} from '@/lib/indicators/request-data'
import { NoCandlesError, scriptCandles } from '@/lib/indicators/script-candles'
import {
  inputKnob,
  onlyNumbersMoved,
  readKnobs,
  strategyWithKnobs,
} from '@/lib/indicators/script-knobs'
import { useMarketData } from '@/lib/market-data-provider'
import { isExampleScript } from '@/lib/python/examples'
import {
  PythonScriptError,
  getPythonRuntime,
} from '@/lib/python/python-runtime'
import {
  ENTRY_FILE,
  scriptFiles,
  useIndicatorScriptsStore,
} from '@/stores/indicator-scripts-store'

/** What the script is being run on. */
export type RunTarget = CandleTarget

export type RunError = {
  scriptId: string
  /** The code that failed. */
  files: ReadonlyArray<IndicatorFile>
  message: string
  traceback?: string
  /** The input values that caused it; none when the run itself failed. */
  paramsKey?: string
}

const targetKey = (target: RunTarget): string =>
  `${target.market}|${target.pair}|${target.timeframe}|${target.bars}`

const entryOf = (files: ReadonlyArray<IndicatorFile>): string =>
  files.find((file) => file.path === ENTRY_FILE)?.source ?? ''

/** Whether these files would run as `ran` did, whatever their numbers say. */
function sameCode(
  files: ReadonlyArray<IndicatorFile>,
  ran: ReadonlyArray<IndicatorFile>,
): boolean {
  return (
    files.length === ran.length &&
    files.every((file) => {
      const before = ran.find((one) => one.path === file.path)
      if (!before) return false
      return file.path === ENTRY_FILE
        ? onlyNumbersMoved(file.source, before.source)
        : file.source === before.source
    })
  )
}

/**
 * What compute() is given: the defaults in the code as it stands, a value the
 * user tried for the inputs whose default the code works out itself.
 */
export function runParams(
  meta: CustomIndicatorMeta,
  { knobs }: ScriptKnobs,
  tried: PreviewParams | undefined,
): PreviewParams {
  const params = defaultPreviewParams(meta)
  for (const input of meta.inputs) {
    const value = knobs.get(inputKnob(input.key))?.value ?? tried?.[input.key]
    if (value !== undefined && typeof value === typeof input.default) {
      params[input.key] = value
    }
  }
  return params
}

/** Map Python outputs onto chart value points; NaN becomes a gap. */
function buildValuePoints(
  bars: Array<ChartBar>,
  outputs: Record<string, Float64Array>,
): Array<IndicatorValuePoint> {
  const keys = Object.keys(outputs)
  return bars.map((bar, index) => {
    const point: IndicatorValuePoint = { ts: bar.ts }
    for (const key of keys) {
      const value = outputs[key][index]
      if (value !== undefined && Number.isFinite(value)) point[key] = value
    }
    return point
  })
}

/**
 * The part of compute()'s answer the tester reads, or null for a plain
 * indicator and for a strategy that returned none of it.
 */
function readSignals(
  meta: CustomIndicatorMeta,
  outputs: Record<string, Float64Array>,
): BacktestSignals | null {
  if (!meta.strategy) return null
  const signals: BacktestSignals = {
    long: outputs.long,
    short: outputs.short,
    position: outputs.position,
    entries: outputs.entries,
    exits: outputs.exits,
  }
  return Object.values(signals).some((series) => series !== undefined)
    ? signals
    : null
}

const asError = (error: unknown): Pick<RunError, 'message' | 'traceback'> => ({
  message: error instanceof Error ? error.message : String(error),
  traceback: error instanceof PythonScriptError ? error.traceback : undefined,
})

export function usePythonRuntimeStatus(): PythonRuntimeStatus {
  return useSyncExternalStore(
    (onChange) => getPythonRuntime().subscribe(onChange),
    () => getPythonRuntime().status,
    () => 'idle' as const,
  )
}

export function useScriptRun({
  script,
  files,
  target,
  ready,
  onSave,
  onStart,
}: {
  script: IndicatorScript | null
  /** Its files with what is in the editor laid over them. */
  files: Array<IndicatorFile>
  target: RunTarget
  /** Whether the target is settled: the venue exists and serves this. */
  ready: boolean
  onSave: (script: IndicatorScript, files: Array<IndicatorFile>) => void
  onStart: () => void
}) {
  const { t } = useTranslation()
  const { fetchHistory } = useMarketData()
  const queryClient = useQueryClient()
  const cacheMeta = useIndicatorScriptsStore((s) => s.cacheMeta)
  const status = usePythonRuntimeStatus()

  const [running, setRunning] = useState(false)
  // One picture per script, so going back to one does not start over.
  const [runs, setRuns] = useState<Record<string, PreviewRun>>({})
  const [error, setError] = useState<RunError | null>(null)
  const [tried, setTried] = useState<Record<string, PreviewParams>>({})

  const triedRef = useRef(tried)
  triedRef.current = tried
  const targetRef = useRef(target)
  targetRef.current = target
  const busy = useRef(false)
  const failed = useRef<string | null>(null)

  const run = useCallback(
    async (
      which: IndicatorScript,
      next: Array<IndicatorFile>,
      options: {
        /** Keep what is in the editor. A preview of it does not. */
        save?: boolean
        /** Run on a target the state has not caught up with yet. */
        target?: RunTarget
        /** Where it was asked for. Nobody asked when a picture draws itself. */
        from?: RunFrom
      } = {},
    ): Promise<boolean> => {
      if (busy.current) return false
      busy.current = true
      setRunning(true)
      setError(null)
      const { target: on = targetRef.current, from = 'self' } = options
      onStart()
      try {
        if (options.save) onSave(which, next)
        const saved = useIndicatorScriptsStore
          .getState()
          .scripts.find((s) => s.id === which.id)
        // Charts read the cached description, so it may only ever describe
        // code that is saved.
        const isSaved =
          saved !== undefined &&
          scriptFiles(saved).every(
            (file) =>
              next.find((n) => n.path === file.path)?.source === file.source,
          )

        const source = entryOf(next)
        const runtime = getPythonRuntime()
        let meta: CustomIndicatorMeta
        try {
          meta = await runtime.registerScript(
            which.id,
            source,
            next.filter((file) => file.path !== ENTRY_FILE),
          )
        } catch (cause) {
          if (isSaved && cause instanceof PythonScriptError) {
            cacheMeta(which.id, { metaError: cause.message })
          }
          throw cause
        }
        if (isSaved) cacheMeta(which.id, { meta, metaError: null })

        const [bars, requested] = await Promise.all([
          queryClient
            .fetchQuery(scriptCandles(fetchHistory, on))
            .catch((cause: unknown) => {
              if (!(cause instanceof NoCandlesError)) throw cause
              throw new Error(
                t('indicatorsPage.noCandles', {
                  pair: on.pair,
                  market: on.market,
                }),
              )
            }),
          resolveRequestSeries(meta.requests, on),
        ])

        const params = runParams(
          meta,
          readKnobs(source),
          triedRef.current[which.id],
        )
        let result
        try {
          result = await runtime.compute(
            which.id,
            toCandleArrays(bars),
            params,
            on.pair,
            on.timeframe,
            requested,
          )
        } catch (cause) {
          // Only the script's own mistakes count against it. No candles or a
          // runtime that timed out say nothing about the code.
          if (isSaved && cause instanceof PythonScriptError) {
            cacheMeta(which.id, { metaError: cause.message })
          }
          throw cause
        }
        setRuns((before) => ({
          ...before,
          [which.id]: {
            scriptId: which.id,
            files: next,
            target: on,
            paramsKey: JSON.stringify(params),
            bars,
            points: buildValuePoints(bars, result.outputs),
            signals: readSignals(meta, result.outputs),
            meta,
            timeframe: on.timeframe,
            palettes: result.palettes,
            durationMs: result.durationMs,
            nonce: (before[which.id]?.nonce ?? 0) + 1,
            round: (before[which.id]?.round ?? 0) + 1,
          },
        }))
        failed.current = null
        track('python_indicator_run', { outcome: 'success', from })
        return true
      } catch (cause) {
        failed.current = `${which.id}|${targetKey(on)}`
        setError({ scriptId: which.id, files: next, ...asError(cause) })
        track('python_indicator_run', { outcome: 'error', from })
        return false
      } finally {
        busy.current = false
        setRunning(false)
      }
    },
    [fetchHistory, queryClient, t, cacheMeta, onSave, onStart],
  )

  const current = script ? (runs[script.id] ?? null) : null
  const source = entryOf(files)
  const knobs = useMemo(() => readKnobs(source), [source])
  const meta = current?.meta ?? script?.meta ?? null
  const params = useMemo(
    () => (meta ? runParams(meta, knobs, script ? tried[script.id] : {}) : {}),
    [meta, knobs, script, tried],
  )
  const paramsKey = JSON.stringify(params)

  // A script that has run before shows its picture on its own, and so does a
  // template: it is finished, and its picture is what it was picked for. A
  // picture of another pair is redrawn on this one. What somebody wrote or
  // brought along waits for Run, and so does one that failed.
  const runsItself = useMemo(
    () => script !== null && (script.meta !== null || isExampleScript(script)),
    [script],
  )
  const stale = current && targetKey(current.target) !== targetKey(target)
  useEffect(() => {
    if (!script || running || !ready) return
    if (current ? !stale : !runsItself) return
    if (failed.current === `${script.id}|${targetKey(target)}`) return
    void run(script, files)
  }, [script, files, running, ready, current, stale, runsItself, target, run])

  // What it will be drawn on is there before it is, and before Python is.
  const { data: candles } = useQuery({
    ...scriptCandles(fetchHistory, target),
    enabled: ready && script !== null && !current,
  })

  // The numbers changed: work it out again on the same candles.
  const [round, setRound] = useState(0)
  const computing = useRef(false)
  useEffect(() => {
    if (!current || running || stale || computing.current) return
    if (current.paramsKey === paramsKey) return
    // Code that does not load has no numbers to try, and values that failed
    // once are not tried again until they change.
    if (
      error?.scriptId === current.scriptId &&
      (error.paramsKey === undefined || error.paramsKey === paramsKey)
    ) {
      return
    }
    computing.current = true
    const { market, pair, timeframe } = current.target
    void (async () => {
      try {
        const requested = await resolveRequestSeries(current.meta.requests, {
          market,
          pair,
          timeframe,
        })
        const result = await getPythonRuntime().compute(
          current.scriptId,
          toCandleArrays(current.bars),
          params,
          pair,
          timeframe,
          requested,
        )
        setRuns((before) => {
          const held = before[current.scriptId] as PreviewRun | undefined
          // A full run overtook this one while it was being worked out.
          if (held?.bars !== current.bars) return before
          return {
            ...before,
            [current.scriptId]: {
              ...held,
              paramsKey,
              points: buildValuePoints(held.bars, result.outputs),
              signals: readSignals(held.meta, result.outputs),
              palettes: result.palettes,
              durationMs: result.durationMs,
              nonce: held.nonce + 1,
            },
          }
        })
      } catch (cause) {
        setError({
          scriptId: current.scriptId,
          files: current.files,
          paramsKey,
          ...asError(cause),
        })
      } finally {
        computing.current = false
        // The number may have moved on while this one was being worked out.
        setRound((n) => n + 1)
      }
    })()
  }, [current, running, stale, params, paramsKey, error, round])

  const backtest = useMemo((): BacktestResult | null => {
    if (!current?.signals || !current.meta.strategy) return null
    return runBacktest(
      current.bars,
      current.signals,
      strategyWithKnobs(current.meta.strategy, knobs),
    )
  }, [current, knobs])

  const tryParam = useCallback(
    (key: string, value: number | boolean | string) => {
      if (!script) return
      setTried((before) => ({
        ...before,
        [script.id]: { ...before[script.id], [key]: value },
      }))
    },
    [script],
  )
  const forgetTried = useCallback(() => {
    if (!script) return
    setTried((before) => ({ ...before, [script.id]: {} }))
  }, [script])

  const shownError =
    error?.scriptId === script?.id &&
    (error?.paramsKey === undefined || error.paramsKey === paramsKey)
      ? error
      : null

  // Numbers are followed as they move. Any other edit shows after a run.
  const ran = shownError?.files ?? current?.files
  const edited = useMemo(
    () => ran !== undefined && !sameCode(files, ran),
    [files, ran],
  )

  return {
    run,
    running,
    status,
    /** Nobody has to press anything for the first picture of this script. */
    runsItself,
    /** The candles it will be drawn on, while there is no picture yet. */
    candles: candles ?? null,
    /** The code is not the one that ran last. */
    edited,
    /** The runtime is still starting or fetching packages. */
    runtimeBusy: status === 'booting' || status === 'installing',
    current,
    meta,
    knobs,
    params,
    /** Values that only live in the preview: the code works them out. */
    tried: script ? tried[script.id] : undefined,
    tryParam,
    forgetTried,
    backtest,
    error: shownError,
  }
}
