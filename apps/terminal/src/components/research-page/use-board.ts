// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback } from 'react'
import { useNavigate } from '@tanstack/react-router'

import type { AskInstrument } from '@/lib/research/ask'
import { uniqueWorkspaceName } from '@/lib/layout/save-workspace'
import { boardOf } from '@/lib/research/board'
import { useCustomWorkspacesStore } from '@/stores/custom-workspaces-store'

/** A workspace of its own with a chart for each, opened right away. */
export function useLayoutBoard() {
  const navigate = useNavigate()
  return useCallback(
    (name: string, members: ReadonlyArray<AskInstrument>) => {
      useCustomWorkspacesStore.getState().load()
      const { workspaces, createWorkspace } =
        useCustomWorkspacesStore.getState()
      const id = createWorkspace({
        name: uniqueWorkspaceName(
          name,
          workspaces.map((workspace) => workspace.name),
        ),
        variables: [],
        defaultLayout: boardOf(members),
      })
      void navigate({
        to: '/workspace/$workspaceId',
        params: { workspaceId: id },
      })
    },
    [navigate],
  )
}
