// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'
import { Input } from '@pairlens/ui/components/ui/input'
import { Switch } from '@pairlens/ui/components/ui/switch'

import {
  SettingsBlock,
  SettingsButton,
  SettingsNote,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsSay,
  SettingsTitle,
  TWO_UP,
} from './settings-kit'
import { OrdersAlone } from './orders-alone'
import type { AgentApp, ConnectedAgent } from '@/lib/agents/connected'
import type { AgentKey } from '@/lib/agents/door'
import type { Permit } from '@/lib/agents/permits'
import { AgentKeyBlock } from '@/components/agents/agent-key'
import { AgentMark } from '@/components/agents/agent-mark'
import { AgentPermits } from '@/components/agents/agent-permits'
import { useAgentUse, useConnectedAgents } from '@/hooks/use-connected-agents'
import { APP_NAMES } from '@/lib/agents/apps'
import {
  AGENT_APPS,
  askAgain,
  changeAgent,
  disconnectAgent,
  restoreAgent,
  switchAgents,
} from '@/lib/agents/connected'
import {
  newAgent,
  newKeyFor,
  takeAnotherPort,
  useDoorStore,
} from '@/lib/agents/door'
import { FIRST_PERMITS } from '@/lib/agents/permits'
import { letAgentTrade } from '@/lib/agents/trade-alone'
import { track } from '@/lib/analytics-events'
import { formatRelativeTime } from '@/lib/format-time'
import { MESSAGE_UNDO_MS, toast } from '@/lib/messages'

/**
 * The AI agents that may use this terminal from outside: Claude Code, Codex
 * and whatever else speaks MCP on this computer.
 */
export function AgentsSection() {
  const { t } = useTranslation()
  const { on, port, agents } = useConnectedAgents()
  const door = useDoorStore((state) => state.state)

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('agents.settings.title')}
        description={t('agents.settings.description')}
      />
      {agents.length > 0 ? (
        <>
          <SettingsRows>
            <SettingsRow
              title={t('agents.settings.switch')}
              description={t('agents.settings.switchDescription')}
              labelFor="agents-on"
            >
              <Switch
                id="agents-on"
                aria-label={t('agents.settings.switch')}
                checked={on}
                onCheckedChange={switchAgents}
              />
            </SettingsRow>
          </SettingsRows>
          {door === 'taken' ? (
            <SettingsNote icon={TriangleAlert} tone="caution">
              <p>{t('agents.settings.portTaken', { port })}</p>
              <SettingsButton
                className="mt-2.5"
                onClick={() => void takeAnotherPort()}
              >
                {t('agents.settings.otherPort')}
              </SettingsButton>
            </SettingsNote>
          ) : door === 'broken' ? (
            <SettingsNote icon={TriangleAlert} tone="bad">
              {t('agents.settings.broken')}
            </SettingsNote>
          ) : null}
          <SettingsBlock title={t('agents.settings.yours')}>
            <SettingsRows>
              {agents.map((agent) => (
                <AgentRow key={agent.id} agent={agent} />
              ))}
            </SettingsRows>
          </SettingsBlock>
        </>
      ) : null}
      <ConnectAgent />
      <SettingsSay>
        <h3 className="font-display text-[21px] leading-[1.1] font-semibold tracking-[-0.04em]">
          {t('agents.settings.sayTitle')}
        </h3>
        <p className="mt-2 max-w-[640px] text-[15px] leading-[1.42] text-pretty">
          {t('agents.settings.say')}
        </p>
      </SettingsSay>
    </SettingsPage>
  )
}

function ConnectAgent() {
  const { t } = useTranslation()
  const [app, setApp] = useState<AgentApp | null>(null)
  const [ownName, setOwnName] = useState('')
  const [may, setMay] = useState<ReadonlyArray<Permit>>(FIRST_PERMITS)
  const [made, setMade] = useState<AgentKey | null>(null)
  const [working, setWorking] = useState(false)

  const startOver = () => {
    setApp(null)
    setMade(null)
    setOwnName('')
    setMay(FIRST_PERMITS)
  }
  const name =
    app === null || app === 'other'
      ? ownName.trim() || t('agents.app.other')
      : APP_NAMES[app]

  const connect = async () => {
    if (!app) return
    setWorking(true)
    const key = await newAgent(name, app, may).catch(() => null)
    setWorking(false)
    if (key) setMade(key)
    else toast.error(t('agents.settings.broken'))
  }

  if (made) {
    return (
      <SettingsBlock title={t('agents.setup.title', { name: made.agent.name })}>
        <AgentKeyBlock made={made} onDone={startOver} />
      </SettingsBlock>
    )
  }
  return (
    <SettingsBlock
      title={t('agents.settings.connect')}
      description={t('agents.settings.connectDescription')}
    >
      <div className={`mt-3.5 grid gap-2 ${TWO_UP}`}>
        {AGENT_APPS.map((it) => (
          <button
            key={it}
            type="button"
            aria-pressed={app === it}
            onClick={() => setApp(it)}
            className="flex min-w-0 cursor-pointer items-center gap-3 rounded-board bg-card px-4 py-3.5 text-left font-display text-lg leading-[1.1] font-semibold tracking-[-0.035em] transition-[background-color,color,translate] duration-150 outline-hidden hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover active:translate-y-0.5 aria-pressed:bg-primary aria-pressed:text-primary-foreground motion-reduce:transition-none"
          >
            <AgentMark app={it} size={30} />
            <span className="min-w-0">
              {it === 'other' ? t('agents.app.other') : APP_NAMES[it]}
            </span>
          </button>
        ))}
      </div>
      {app ? (
        <>
          {app === 'other' ? (
            <label className="mt-5 block text-[15px] font-semibold">
              {t('agents.settings.name')}
              <Input
                className="mt-2 block max-w-[340px]"
                maxLength={40}
                value={ownName}
                placeholder={t('agents.app.other')}
                onChange={(event) => setOwnName(event.target.value)}
              />
            </label>
          ) : null}
          <h4 className="mt-6 text-[15px] font-semibold">
            {t('agents.whatItMayDo')}
          </h4>
          <AgentPermits may={may} onChange={setMay} />
          <div className="mt-3 flex flex-wrap gap-2.5">
            <SettingsButton
              variant="default"
              disabled={working}
              onClick={() => void connect()}
            >
              {t('agents.settings.connectName', { name })}
            </SettingsButton>
            <SettingsButton variant="ghost" onClick={startOver}>
              {t('common.cancel')}
            </SettingsButton>
          </div>
        </>
      ) : null}
    </SettingsBlock>
  )
}

function AgentRow({ agent }: { agent: ConnectedAgent }) {
  const { t } = useTranslation()
  const used = useAgentUse()[agent.id]
  const [open, setOpen] = useState(false)
  const [made, setMade] = useState<AgentKey | null>(null)

  const setUpAgain = async () => {
    const key = await newKeyFor(agent.id).catch(() => null)
    if (key) setMade(key)
    else toast.error(t('agents.settings.broken'))
  }
  const remove = () => {
    disconnectAgent(agent.id)
    track('agent_disconnected', { app: agent.app })
    toast(t('agents.settings.removed', { name: agent.name }), {
      duration: MESSAGE_UNDO_MS,
      action: {
        label: t('agents.settings.undo'),
        onClick: () => restoreAgent(agent),
      },
    })
  }

  return (
    <div>
      <SettingsRow
        className="border-t-0"
        title={
          <span className="flex items-center gap-3">
            <AgentMark app={agent.app} size={30} />
            <span className="min-w-0">
              <span className="block truncate">{agent.name}</span>
              <span className="block text-[13.5px] font-normal text-muted-foreground">
                {used === undefined
                  ? t('agents.settings.neverUsed')
                  : t('agents.settings.lastUsed', {
                      when: formatRelativeTime(used),
                    })}
              </span>
            </span>
          </span>
        }
      >
        <SettingsButton
          aria-expanded={open}
          onClick={() => {
            setOpen(!open)
            setMade(null)
          }}
        >
          {t('agents.whatItMayDo')}
        </SettingsButton>
      </SettingsRow>
      {open ? (
        <div className="pb-5 pl-[42px] max-sm:pl-0">
          <AgentPermits
            may={agent.may}
            onChange={(may) => changeAgent(agent.id, { may })}
          />
          {agent.may.includes('orders') ? (
            <>
              <h4 className="mt-5 text-[15px] font-semibold">
                {t('standingOk.title')}
              </h4>
              <SettingsRows className="mt-1">
                <OrdersAlone
                  oks={agent.alone}
                  onAllow={(what, lasts) =>
                    letAgentTrade(agent, what, lasts, 'settings')
                  }
                  onTakeBack={(what) => askAgain(agent.id, what)}
                />
              </SettingsRows>
            </>
          ) : null}
          {made ? (
            <AgentKeyBlock made={made} again onDone={() => setMade(null)} />
          ) : (
            <div className="mt-3 flex flex-wrap gap-2.5">
              <SettingsButton onClick={() => void setUpAgain()}>
                {t('agents.settings.setUpAgain')}
              </SettingsButton>
              <SettingsButton variant="ghost" onClick={remove}>
                {t('agents.settings.remove')}
              </SettingsButton>
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
