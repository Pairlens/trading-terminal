// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The Build tab: three steps for whoever writes code, a prompt for whoever has
 * an agent do it, and what it takes to share the result.
 */
import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  Copy,
  FolderOpen,
  GitPullRequest,
  Loader2,
  ScanSearch,
  ShieldCheck,
  Store,
  Upload,
} from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import { Button, cn } from '@pairlens/ui'

import { PluginDropZone } from './plugin-drop-zone'
import { usePluginSideload } from './use-plugin-sideload'
import type { ReactNode } from 'react'
import { sectionFill } from '@/components/chrome/rail-chrome'
import {
  hasLocalPluginStore,
  openLocalPluginsDir,
} from '@/lib/plugins/local-plugin-store'

const DOCS = 'https://pairlens.finance/docs'
const COMMUNITY = 'apps/registry/community'
const REPO = 'github.com/Pairlens/trading-terminal'

const SCAFFOLD = 'npx create-pairlens-plugin my-plugin'
const PACKAGE = 'bun install && bun run build && bun run package'

/** What an agent can be asked for, the page it has to read for it, and the
 * plugin of ours to start from when it is going to the store. */
const KINDS = [
  {
    id: 'panel',
    label: 'pluginStore.build.kind.panel',
    ask: 'pluginStore.build.ask.panel',
    doc: 'build-a-plugin-pane',
    example: 'pairlens-example-panel',
  },
  {
    id: 'indicator',
    label: 'pluginStore.build.kind.indicator',
    ask: 'pluginStore.build.ask.indicator',
    doc: 'custom-python-indicators',
    example: 'pairlens-example-indicators',
  },
  {
    id: 'theme',
    label: 'pluginStore.build.kind.theme',
    ask: 'pluginStore.build.ask.theme',
    doc: null,
    example: 'pairlens-aurora-theme',
  },
  {
    id: 'data',
    label: 'pluginStore.build.kind.data',
    ask: 'pluginStore.build.ask.data',
    doc: 'marketadapter-api',
    example: 'pairlens-example-panel',
  },
] as const

const SHARE = [
  {
    icon: GitPullRequest,
    title: 'pluginStore.build.share.pullRequest',
    text: 'pluginStore.build.share.pullRequestText',
  },
  {
    icon: ScanSearch,
    title: 'pluginStore.build.share.checked',
    text: 'pluginStore.build.share.checkedText',
  },
  {
    icon: ShieldCheck,
    title: 'pluginStore.build.share.signed',
    text: 'pluginStore.build.share.signedText',
  },
  {
    icon: Store,
    title: 'pluginStore.build.share.listed',
    text: 'pluginStore.build.share.listedText',
  },
] as const

const PAGES = [
  {
    slug: 'create-a-plugin',
    title: 'pluginStore.build.docs.create',
    text: 'pluginStore.build.docs.createText',
  },
  {
    slug: 'build-a-plugin-pane',
    title: 'pluginStore.build.docs.panel',
    text: 'pluginStore.build.docs.panelText',
  },
  {
    slug: 'plugin-sdk',
    title: 'pluginStore.build.docs.sdk',
    text: 'pluginStore.build.docs.sdkText',
  },
  {
    slug: 'community-plugin-security',
    title: 'pluginStore.build.docs.security',
    text: 'pluginStore.build.docs.securityText',
  },
] as const

const BIG_TITLE =
  'font-display text-[clamp(32px,3.2vw,46px)] leading-[0.92] font-bold tracking-[-0.06em]'

/** Copies, and says so for a moment. */
function useCopy(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return [
    copied,
    (text) => {
      void navigator.clipboard?.writeText(text)
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1800)
    },
  ]
}

export function DevelopGuide() {
  const { t } = useTranslation()
  const sideload = usePluginSideload()
  const file = useRef<HTMLInputElement>(null)

  return (
    <PluginDropZone
      className="@container/build"
      onFile={(zip) => void sideload.importFile(zip)}
    >
      <input
        ref={file}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={(event) => {
          const picked = event.target.files?.[0]
          if (picked) void sideload.importFile(picked)
          event.target.value = ''
        }}
      />
      <div className="grid gap-2.5">
        <section
          className={cn(
            'grid grid-cols-[minmax(0,1fr)_400px] items-end gap-10 rounded-board px-9 pt-7 pb-[30px] @max-[960px]/build:grid-cols-[minmax(0,1fr)] @max-[960px]/build:gap-4',
            sectionFill('plugins'),
          )}
        >
          <h1 className="font-display text-[clamp(44px,5.3vw,76px)] leading-[0.86] font-bold tracking-[-0.065em]">
            {t('pluginStore.buildOwnTitle')}
          </h1>
          <p className="text-[16.5px] leading-[1.4] font-medium">
            {t('pluginStore.buildOwnDescription')}
          </p>
        </section>

        <div className="grid grid-cols-3 gap-2.5 @max-[960px]/build:grid-cols-1">
          <Step
            n={1}
            title={t('pluginStore.buildStepScaffold')}
            text={t('pluginStore.build.scaffold')}
          >
            <Command command={SCAFFOLD} />
          </Step>
          <Step
            n={2}
            title={t('pluginStore.buildStepBuild')}
            text={t('pluginStore.build.package')}
          >
            <Command command={PACKAGE} />
          </Step>
          <Step
            n={3}
            title={t('pluginStore.buildStepInstall')}
            text={t(
              hasLocalPluginStore()
                ? 'pluginStore.build.installDesktop'
                : 'pluginStore.build.install',
            )}
          >
            <div className="flex gap-2.5">
              <Button
                className="h-[58px] flex-1 rounded-[13px] text-[15px]"
                disabled={sideload.sideloading}
                onClick={() => file.current?.click()}
              >
                {sideload.sideloading ? (
                  <Loader2 className="size-[18px] animate-spin" />
                ) : (
                  <Upload className="size-[18px]" />
                )}
                {t('pluginStore.importPlugin')}
              </Button>
              {hasLocalPluginStore() ? (
                <Button
                  variant="outline"
                  className="h-[58px] rounded-[13px] px-4 text-[15px]"
                  onClick={() => void openLocalPluginsDir()}
                >
                  <FolderOpen className="size-[18px]" />
                  {t('pluginStore.openFolder')}
                </Button>
              ) : null}
            </div>
          </Step>
        </div>

        <div className="grid grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)] gap-2.5 @max-[960px]/build:grid-cols-[minmax(0,1fr)]">
          <AskAnAgent />
          <section className="flex flex-col rounded-board bg-card px-7 pt-[26px] pb-7">
            <h2 className={BIG_TITLE}>{t('pluginStore.build.share.title')}</h2>
            <ol className="mt-3.5">
              {SHARE.map(({ icon: Icon, title, text }, i) => (
                <li
                  key={title}
                  className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-3.5 border-t border-(--pane-rule) py-[11px] text-[14.5px] leading-[1.35] first:border-0"
                >
                  <span
                    className={cn(
                      'flex size-10 items-center justify-center rounded-xl',
                      i === SHARE.length - 1
                        ? 'bg-field-green text-ink'
                        : 'bg-raised',
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="text-muted-foreground">
                    <b className="block font-display text-lg leading-[1.15] font-semibold tracking-[-0.035em] text-foreground">
                      {t(title)}
                    </b>
                    {t(text)}
                  </span>
                </li>
              ))}
            </ol>
            <Button
              className="mt-auto h-[50px] rounded-xl text-[15px]"
              nativeButton={false}
              render={
                <a
                  href={`${DOCS}/submit-a-community-plugin`}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
            >
              {t('pluginStore.build.share.how')}
              <ArrowUpRight className="size-[18px]" aria-hidden />
            </Button>
          </section>
        </div>

        <div className="grid grid-cols-4 gap-2.5 @max-[960px]/build:grid-cols-2">
          {PAGES.map(({ slug, title, text }) => (
            <a
              key={slug}
              href={`${DOCS}/${slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="relative flex min-h-32 flex-col justify-between rounded-board bg-card px-5 py-[18px] transition-colors outline-none hover:bg-well focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowUpRight
                className="absolute top-4 right-4 size-[18px] text-muted-foreground"
                aria-hidden
              />
              <b className="pr-7 font-display text-xl leading-[1.05] font-semibold tracking-[-0.04em]">
                {t(title)}
              </b>
              <span className="mt-1.5 text-[13px] leading-[1.35] text-muted-foreground">
                {t(text)}
              </span>
            </a>
          ))}
        </div>
      </div>
    </PluginDropZone>
  )
}

function Step({
  n,
  title,
  text,
  children,
}: {
  n: number
  title: string
  text: string
  children: ReactNode
}) {
  return (
    <section className="grid grid-cols-[62px_minmax(0,1fr)] grid-rows-[auto_1fr_auto] gap-x-3.5 rounded-board bg-card px-6 pt-[22px] pb-6">
      <span
        className="row-span-2 font-display text-[92px] leading-[0.78] font-bold tracking-[-0.07em] text-raised select-none"
        aria-hidden
      >
        {n}
      </span>
      <h2 className="font-display text-[28px] leading-none font-semibold tracking-[-0.05em]">
        {title}
      </h2>
      <p className="mt-2.5 text-[15px] leading-[1.42] text-muted-foreground">
        {text}
      </p>
      <div className="col-span-2 mt-[18px]">{children}</div>
    </section>
  )
}

function Command({ command }: { command: string }) {
  const { t } = useTranslation()
  const [copied, copy] = useCopy()
  return (
    <div className="flex min-h-[58px] items-center gap-2.5 rounded-[13px] bg-well py-2 pr-2 pl-4 font-mono text-[13.5px] leading-[1.45] font-medium">
      <code className="min-w-0 break-words">{command}</code>
      <button
        type="button"
        onClick={() => copy(command)}
        aria-label={t('pluginStore.copyCommand')}
        title={t('pluginStore.copyCommand')}
        className="ml-auto flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-chip text-muted-foreground transition-colors outline-none hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        {copied ? (
          <Check className="size-[17px]" strokeWidth={2.75} />
        ) : (
          <Copy className="size-[17px]" />
        )}
      </button>
    </div>
  )
}

/**
 * A prompt to take to a coding agent. The first line is a sentence and its end
 * is the reader's: type over it here, and what is copied is what is on screen.
 */
function AskAnAgent() {
  const { t } = useTranslation()
  const [at, setAt] = useState(0)
  const [shared, setShared] = useState(false)
  const [copied, copy] = useCopy()
  const prompt = useRef<HTMLDivElement>(null)
  const { id, ask, doc, example } = KINDS[at]

  const read = [
    `${DOCS}/${shared ? 'submit-a-community-plugin' : 'create-a-plugin'}`,
    ...(doc ? [`${DOCS}/${doc}`] : []),
  ].join('  ')
  const steps = shared
    ? [
        t('pluginStore.build.prompt.read', { pages: read }),
        t('pluginStore.build.prompt.fork', {
          repo: REPO,
          folder: `${COMMUNITY}/${example}`,
        }),
        t('pluginStore.build.prompt.askFirst'),
        t('pluginStore.build.prompt.checks'),
        t('pluginStore.build.prompt.showMe'),
      ]
    : [
        t('pluginStore.build.prompt.read', { pages: read }),
        t('pluginStore.build.prompt.start', { command: SCAFFOLD }),
        t('pluginStore.build.prompt.askFirst'),
        t('pluginStore.build.prompt.finish', {
          command: 'bun run build && bun run package',
        }),
        t('pluginStore.build.prompt.zip'),
      ]

  const kindPick =
    'h-[38px] cursor-pointer rounded-[11px] px-3.5 font-display text-[15px] leading-none font-semibold tracking-[-0.025em] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ink'

  return (
    <section className="flex flex-col rounded-board bg-field-iris px-7 pt-[26px] pb-7 text-ink">
      <h2 className={BIG_TITLE}>{t('pluginStore.build.agent')}</h2>
      <p className="mt-3 text-[15.5px] leading-[1.42] font-medium">
        {t('pluginStore.build.agentText')}
      </p>
      <div className="mt-[18px] flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div
          role="group"
          aria-label={t('pluginStore.build.what')}
          className="flex flex-wrap gap-[5px]"
        >
          {KINDS.map((kind, i) => (
            <button
              key={kind.id}
              type="button"
              aria-pressed={i === at}
              onClick={() => setAt(i)}
              className={cn(
                kindPick,
                i === at ? 'bg-ink text-cream' : 'bg-ink/12 hover:bg-ink/20',
              )}
            >
              {t(kind.label)}
            </button>
          ))}
        </div>
        <div
          role="group"
          aria-label={t('pluginStore.build.who')}
          className="flex rounded-[13px] bg-ink/12 p-[3px]"
        >
          {[false, true].map((everyone) => (
            <button
              key={String(everyone)}
              type="button"
              aria-pressed={everyone === shared}
              onClick={() => setShared(everyone)}
              className={cn(
                kindPick,
                'h-8 px-[11px] text-sm',
                everyone === shared && 'bg-cream',
              )}
            >
              {t(
                everyone
                  ? 'pluginStore.build.forEveryone'
                  : 'pluginStore.build.forMe',
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mt-3 flex-1 rounded-board bg-ink px-5 pt-[18px] pb-[74px] font-mono text-sm leading-[1.62] font-medium text-cream">
        <div ref={prompt}>
          <p>
            <Trans
              key={id}
              i18nKey={ask}
              components={{
                yours: (
                  <span
                    contentEditable
                    suppressContentEditableWarning
                    spellCheck={false}
                    role="textbox"
                    aria-label={t('pluginStore.build.yours')}
                    className="rounded-[4px] text-field-gold underline decoration-field-gold/40 decoration-dotted underline-offset-4 outline-none focus:bg-cream/10 focus:decoration-transparent"
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        event.currentTarget.blur()
                      }
                    }}
                    onPaste={(event) => {
                      event.preventDefault()
                      document.execCommand(
                        'insertText',
                        false,
                        event.clipboardData
                          .getData('text/plain')
                          .replace(/\s+/g, ' '),
                      )
                    }}
                  />
                ),
              }}
            />
          </p>
          <br />
          <ol>
            {steps.map((step, i) => (
              <li key={step} className="break-words">
                {i + 1}. {step}
              </li>
            ))}
          </ol>
        </div>
        <button
          type="button"
          onClick={() =>
            copy(
              (prompt.current?.innerText ?? '')
                .trim()
                .replace(/\n{3,}/g, '\n\n'),
            )
          }
          className="absolute right-3.5 bottom-3.5 flex h-[46px] cursor-pointer items-center gap-[9px] rounded-xl bg-cream px-[17px] font-display text-base leading-none font-semibold tracking-[-0.03em] text-ink transition-transform outline-none focus-visible:ring-2 focus-visible:ring-field-gold active:translate-y-0.5"
        >
          {copied ? (
            <Check className="size-[18px]" strokeWidth={2.75} aria-hidden />
          ) : (
            <Copy className="size-[18px]" aria-hidden />
          )}
          <span aria-live="polite">
            {t(copied ? 'common.copied' : 'pluginStore.build.copyPrompt')}
          </span>
        </button>
      </div>
    </section>
  )
}
