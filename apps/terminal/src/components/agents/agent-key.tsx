// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What to give an agent so that it finds Pairlens. The token in it is on the
 * screen this once and is kept nowhere.
 */
import { useEffect, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Check, Copy, KeyRound } from 'lucide-react'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import type { AgentKey } from '@/lib/agents/door'
import {
  SettingsButton,
  SettingsNote,
} from '@/components/settings/settings-kit'
import { useAgentUse } from '@/hooks/use-connected-agents'
import { agentSetup } from '@/lib/agents/apps'

export function AgentKeyBlock({
  made: { agent, token, port },
  again = false,
  onDone,
}: {
  made: AgentKey
  /** It was connected before, so it has an older token to forget. */
  again?: boolean
  onDone: () => void
}) {
  const { t } = useTranslation()
  const setup = agentSetup(agent.app, port, token, again)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])

  const used = useAgentUse()[agent.id]
  // One that was here before has to come again to be back.
  const [before] = useState(used)
  const here = used !== undefined && used !== before

  const how = {
    name: agent.name,
    file: setup.file ?? '',
  }
  return (
    <div className="mt-3.5">
      <p className="max-w-[640px] text-[15px] leading-[1.42] text-pretty">
        {setup.file ? (
          <Trans
            i18nKey="agents.setup.file"
            values={how}
            components={{ code: <code className="font-mono text-[13.5px]" /> }}
          />
        ) : agent.app === 'claude-code' ? (
          t('agents.setup.terminal', how)
        ) : (
          t('agents.setup.other', how)
        )}
      </p>
      <pre
        tabIndex={0}
        className="mt-3 max-h-60 overflow-auto rounded-board bg-card px-4 py-3.5 font-mono text-[12.5px] leading-[1.6] [overflow-wrap:anywhere] whitespace-pre-wrap select-text"
      >
        {setup.text}
      </pre>
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <SettingsButton
          variant="default"
          onClick={() =>
            void navigator.clipboard.writeText(setup.text).then(
              () => setCopied(true),
              () => undefined,
            )
          }
        >
          {copied ? <Check /> : <Copy />}
          {copied ? t('common.copied') : t('agents.setup.copy')}
        </SettingsButton>
        <SettingsButton variant="ghost" onClick={onDone}>
          {t('common.done')}
        </SettingsButton>
        <p
          role="status"
          className="flex items-center gap-2 text-[13.5px] font-medium"
        >
          {here ? <Check className="size-4" /> : <Spinner className="size-4" />}
          {here
            ? t('agents.connected', { name: agent.name })
            : t('agents.setup.waiting')}
        </p>
      </div>
      <SettingsNote icon={KeyRound}>{t('agents.setup.once')}</SettingsNote>
    </div>
  )
}
