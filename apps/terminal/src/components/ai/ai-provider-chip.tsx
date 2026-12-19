// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Which AI is answering": the chip in the assistant's header.
 *
 * Once the AI is the user's own, which one is on the other end is something
 * they are owed at a glance: it is their bill and their data policy. The chip
 * names the provider, and its menu is where they switch between the ones they
 * have connected or go and connect another.
 *
 * With nothing connected it is the way in: the same dialog the connect card
 * opens, reachable before a question has been typed.
 */
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, Gauge, Plug, Settings2 } from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import { cn } from '@pairlens/ui'

import { openChatGptUsage } from './use-chatgpt'
import {
  useActiveAiProvider,
  useAiProviders,
  useConfiguredModel,
} from './use-ai-connect'
import type { AiConnectSurface } from '@/lib/analytics-events'
import { PluginBrandTile } from '@/components/plugins/plugin-icon'
import { track } from '@/lib/analytics-events'
import { useLocalized } from '@/lib/plugin-text'
import { setPreferredAiProvider } from '@/lib/ai/preferred-provider'
import { CHATGPT_PLUGIN_ID } from '@/lib/ai/provider-catalog'
import { useAiSetupStore } from '@/stores/ai-setup-store'

const CHIP =
  'text-muted-foreground hover:text-foreground hover:bg-muted/60 flex h-[26px] max-w-[168px] shrink-0 items-center gap-1.5 rounded-[10px] px-2 text-[11px] transition-colors'

export function AiProviderChip({
  surface = 'header',
  className,
}: {
  surface?: AiConnectSurface
  className?: string
}) {
  const { t } = useTranslation()
  const { pluginTitle } = useLocalized()
  const open = useAiSetupStore((s) => s.open)
  const active = useActiveAiProvider()
  const connected = useAiProviders('ai:inference').filter((p) => p.connected)
  const model = useConfiguredModel(active)

  if (!active) {
    return (
      <button
        type="button"
        data-testid="ai-provider-chip"
        className={cn(CHIP, className)}
        onClick={() => {
          track('ai_connect_prompt_shown', { surface, trigger: 'manual' })
          open({ target: 'home', surface })
        }}
      >
        <Plug className="size-3 shrink-0" />
        <span className="truncate">{t('aiConnect.chip.none')}</span>
      </button>
    )
  }

  const name = pluginTitle(active)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            data-testid="ai-provider-chip"
            aria-label={t('aiConnect.chip.label', { provider: name })}
            title={model ? `${name} · ${model}` : name}
            className={cn(CHIP, className)}
          />
        }
      >
        <PluginBrandTile
          id={active.id}
          name={active.name}
          src={active.icon}
          size={14}
          iconSize={10}
          className="rounded-[3px]"
        />
        <span className="truncate">{name}</span>
        <ChevronDown className="size-3 shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('aiConnect.chip.switch')}</DropdownMenuLabel>
          {connected.map((row) => {
            const current = row.manifest.id === active.id
            return (
              <DropdownMenuItem
                key={row.manifest.id}
                onClick={() => {
                  if (current) return
                  setPreferredAiProvider(row.manifest.id)
                  track('ai_provider_selected', {
                    capability: 'ai:inference',
                    plugin_id: row.manifest.id,
                  })
                }}
              >
                <PluginBrandTile
                  id={row.manifest.id}
                  name={row.manifest.name}
                  src={row.manifest.icon}
                  size={16}
                  iconSize={11}
                  className="rounded-[3px]"
                />
                <span className="min-w-0 flex-1 truncate">
                  {pluginTitle(row.manifest)}
                </span>
                {current ? <Check className="size-3.5" /> : null}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuGroup>
        {active.id === CHATGPT_PLUGIN_ID ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                {t('aiConnect.chatgpt.usingPlan')}
              </DropdownMenuLabel>
              <DropdownMenuItem onClick={openChatGptUsage}>
                <Gauge className="size-3.5" />
                {t('aiConnect.chatgpt.manageUsage')}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => open({ target: 'home', surface })}>
          <Settings2 className="size-3.5" />
          {t('aiProviders.manage')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
