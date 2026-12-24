// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { useMemo, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { Layers, Settings } from 'lucide-react'

import type {
  CustomWorkspaceDefinition,
  WorkspaceConfig,
} from '@/lib/layout/types'
import { HEADER_CHIP } from '@/components/chrome/header-chrome'
import { PAGE_FRAME } from '@/components/chrome/page-chrome'
import { MessageAction, PageMessage } from '@/components/chrome/page-message'
import { PageTab } from '@/components/chrome/page-tab'
import { BoardGhost } from '@/components/layout/board-ghost'
import { LayoutShell } from '@/components/layout/layout-shell'
import { LayoutToolbar } from '@/components/layout/layout-toolbar'
import { PageHeader } from '@/components/page-header'
import { EditWorkspaceDialog } from '@/components/workspace/edit-workspace-dialog'
import { WorkspaceAssistantSurface } from '@/components/workspace/workspace-assistant-surface'
import { WorkspaceVariableBar } from '@/components/layout/workspace-variable-bar'
import { useMarketData } from '@/lib/market-data-provider'
import { ActivePairProvider } from '@/lib/active-pair-context'
import { ActiveWalletProvider } from '@/lib/active-wallet-context'
import { ChartTerminalAutoProvider } from '@/lib/chart-terminal-context'
import { LayoutProvider } from '@/lib/layout/context'
import { WorkspaceProvider } from '@/lib/layout/workspace-context'
import { WorkspaceVariablesProvider } from '@/lib/layout/workspace-variables-context'
import { VariableBindingsReconciler } from '@/lib/layout/variable-bindings-reconciler'
import { PaneStreamRegistry } from '@/lib/layout/pane-stream-registry'
import { useCustomWorkspacesStore } from '@/stores/custom-workspaces-store'

export const Route = createFileRoute('/_terminal/workspace/$workspaceId')({
  component: CustomWorkspacePage,
})

function CustomWorkspacePage() {
  const { t } = useTranslation()
  const { workspaceId } = Route.useParams()
  const { status: mdStatus, pluginsReady } = useMarketData()
  const [editOpen, setEditOpen] = useState(false)

  const workspace = useCustomWorkspacesStore((s) =>
    s.workspaces.find((w) => w.id === workspaceId),
  )

  const workspaceConfig = useMemo<WorkspaceConfig | null>(() => {
    if (!workspace) return null
    return {
      id: workspace.id,
      storageKey: `pairlens:workspace.${workspace.id}.layout`,
      defaultPreset: workspace.defaultLayout,
      presets: {},
      variables: workspace.variables,
    }
  }, [workspace])

  if (mdStatus !== 'connected') {
    return pluginsReady ? (
      <PageMessage
        title={t('routes.noConnectors.title')}
        body={t('routes.noConnectors.description')}
      >
        <MessageAction
          nativeButton={false}
          render={<Link to="/plugins" search={{ tab: 'markets' }} />}
        >
          {t('routes.noConnectors.manage')}
        </MessageAction>
      </PageMessage>
    ) : (
      <BoardGhost workspace={workspaceConfig ?? undefined} />
    )
  }

  if (!workspace || !workspaceConfig) {
    return (
      <PageMessage title={t('routes.workspace.notFound')}>
        <MessageAction nativeButton={false} render={<Link to="/" />}>
          {t('routes.goHome')}
        </MessageAction>
      </PageMessage>
    )
  }

  return (
    <ActivePairProvider initial={null}>
      <ActiveWalletProvider initial={null}>
        <ChartTerminalAutoProvider>
          <WorkspaceProvider config={workspaceConfig}>
            <WorkspaceVariablesProvider
              workspaceId={workspace.id}
              variables={workspace.variables}
            >
              <PaneStreamRegistry>
                <LayoutProvider key={workspace.id}>
                  <VariableBindingsReconciler />
                  <WorkspaceAssistantSurface workspace={workspace} />
                  <main className={PAGE_FRAME}>
                    <CustomWorkspaceTopBar
                      workspace={workspace}
                      onEdit={() => setEditOpen(true)}
                    />
                    <WorkspaceVariableBar
                      onManageVariables={() => setEditOpen(true)}
                    />
                    <LayoutShell />
                  </main>
                  <EditWorkspaceDialog
                    workspace={workspace}
                    open={editOpen}
                    onOpenChange={setEditOpen}
                  />
                </LayoutProvider>
              </PaneStreamRegistry>
            </WorkspaceVariablesProvider>
          </WorkspaceProvider>
        </ChartTerminalAutoProvider>
      </ActiveWalletProvider>
    </ActivePairProvider>
  )
}

function CustomWorkspaceTopBar({
  workspace,
  onEdit,
}: {
  workspace: CustomWorkspaceDefinition
  onEdit: () => void
}) {
  const { t } = useTranslation()
  const [workspacesOpen, setWorkspacesOpen] = useState(false)

  return (
    <PageHeader
      actions={
        <>
          <button type="button" className={HEADER_CHIP} onClick={onEdit}>
            <Settings className="size-[15px]" aria-hidden />
            {t('routes.workspace.edit')}
          </button>
          <LayoutToolbar
            open={workspacesOpen}
            onOpenChange={setWorkspacesOpen}
          />
        </>
      }
    >
      <PageTab section="workspaces" icon={Layers}>
        <span className="max-w-[32ch] truncate">{workspace.name}</span>
      </PageTab>
      {workspace.description ? (
        <span className="min-w-0 truncate pl-1 text-[13px] text-muted-foreground">
          {workspace.description}
        </span>
      ) : null}
    </PageHeader>
  )
}
