// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useMemo } from 'react'

import { usePersistedState } from './use-persisted-state'
import type { TraderNotes } from '@/lib/ai/trader-notes'
import {
  NO_NOTES,
  TRADER_NOTES_KEY,
  readTraderNotes,
} from '@/lib/ai/trader-notes'

/** The two notes, live: Settings writes them and the chat says they exist. */
export function useTraderNotes(): [
  TraderNotes,
  (change: Partial<TraderNotes>) => void,
] {
  const [stored, setStored] = usePersistedState<TraderNotes>(
    TRADER_NOTES_KEY,
    NO_NOTES,
  )
  const notes = useMemo(() => readTraderNotes(stored), [stored])
  const change = useCallback(
    (part: Partial<TraderNotes>) =>
      setStored((now) => readTraderNotes({ ...readTraderNotes(now), ...part })),
    [setStored],
  )
  return [notes, change]
}
