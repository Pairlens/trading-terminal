// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything on this terminal, as one switchboard.
 *
 * A row is a family, and its switch is the family's: turning "Memecoins" off
 * takes the panes, the workspaces and the Discovery page with it. A plugin is
 * its logo; pressing it opens what there is to know and do about it in the
 * line right under, in one shape with the logo. The address holds which one
 * (`?show=`), so a link can point at it.
 */
import './installed.css'

import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowRight,
  ArrowUp,
  FolderOpen,
  Link as LinkIcon,
  Loader2,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  PLUGIN_FAMILY_MAP,
  pluginFamilyOf,
} from '@pairlens/shared/plugin-families'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Input } from '@pairlens/ui/components/ui/input'
import { Switch } from '@pairlens/ui/components/ui/switch'

import { InstalledDetails, pendingAccessOf } from './installed-details'
import { familyDot } from './plugin-field'
import { PluginMark } from './plugin-mark'
import { pluginRowName, pluginShortName } from './plugin-names'
import { usePluginDesk } from './use-plugin-desk'
import { usePluginSideload } from './use-plugin-sideload'
import type { DragEvent, ReactNode } from 'react'
import type { PluginInstance } from '@pairlens/plugin-system'
import type { ThemeDefinition } from '@pairlens/plugins/themes'
import type { PluginFamilyId } from '@pairlens/shared/plugin-families'
import type { PluginSideload } from './use-plugin-sideload'
import type { PluginUpdateInfo } from '@/stores/plugin-updates-store'
import { HEADER_CHIP, HEADER_ICON } from '@/components/chrome/header-chrome'
import { PICK } from '@/components/chrome/picks'
import { FIELD } from '@/components/chrome/secret-input'
import { useFittingColumns } from '@/hooks/use-room'
import { useThemePluginContext } from '@/hooks/use-theme-plugin'
import { toast } from '@/lib/messages'
import { usePairlens } from '@/lib/pairlens-provider'
import { missingConfigHint } from '@/lib/plugins/config-requirements'
import {
  hasLocalPluginStore,
  openLocalPluginsDir,
} from '@/lib/plugins/local-plugin-store'
import { getLedger } from '@/lib/plugins/plugin-ledger'
import { IRREDUCIBLE_PLUGIN_ID } from '@/lib/plugins/uninstall-plugin'
import { loadBundledThemes } from '@/lib/theme/bundled-themes'
import { byWallOrder, shownThemeId } from '@/lib/theme/house-theme'
import { getPendingFullTrust } from '@/stores/plugin-pending-trust-store'
import { getAvailableUpdates } from '@/stores/plugin-updates-store'

const GROUPS: ReadonlyArray<{
  title: string
  line?: string
  families: ReadonlyArray<PluginFamilyId>
}> = [
  {
    title: 'pluginStore.installedGroup.runs',
    line: 'pluginStore.installedGroup.runsLine',
    families: ['core', 'intelligence'],
  },
  {
    title: 'pluginStore.installedGroup.trade',
    line: 'pluginStore.installedGroup.tradeLine',
    families: [
      'cex-spot',
      'equities',
      'cex-futures',
      'dex',
      'predictions',
      'memes',
      'nfts',
    ],
  },
  {
    title: 'pluginStore.installedGroup.looks',
    families: ['ai-byok', 'themes'],
  },
]

const ROW =
  'grid grid-cols-[236px_minmax(0,1fr)_88px] items-start gap-x-3.5 gap-y-3 rounded-board bg-card px-4 pt-3.5 pb-3 @max-[760px]/installed:grid-cols-[minmax(0,1fr)_auto] min-[2200px]:self-stretch min-[2200px]:grid-cols-[200px_minmax(0,1fr)_auto] min-[2200px]:px-5 min-[2200px]:pt-5 min-[2200px]:pb-[18px]'

export function InstalledPlugins({
  show,
  slot,
}: {
  /** The plugin whose details are open. */
  show?: string
  /** The end of the page's bar, for what acts on the whole list. */
  slot: HTMLElement | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pluginStateVersion } = usePairlens()
  const { activeThemeId } = useThemePluginContext()
  const desk = usePluginDesk()
  const sideload = usePluginSideload()
  const [dragging, setDragging] = useState(false)
  const [confirmCore, setConfirmCore] = useState(false)
  const [familyBusy, setFamilyBusy] = useState(false)

  const updates = useMemo(
    () => new Map(getAvailableUpdates().map((u) => [u.pluginId, u])),
    // pluginStateVersion is the re-run trigger; the store reads are non-reactive
    [pluginStateVersion],
  )

  // What somebody brought here themselves keeps its own row, whatever family it
  // would fit: where it came from is what they are looking for.
  const { byFamily, files, others } = useMemo(() => {
    const ledger = getLedger()
    const families = new Map<PluginFamilyId, Array<PluginInstance>>()
    const own: Array<PluginInstance> = []
    const rest: Array<PluginInstance> = []
    for (const plugin of desk.installed) {
      const source = ledger[plugin.manifest.id]?.source ?? 'bootstrap'
      const family = pluginFamilyOf(plugin.manifest)
      if (source === 'local' || source === 'url') own.push(plugin)
      else if (!family) rest.push(plugin)
      else families.set(family, [...(families.get(family) ?? []), plugin])
    }
    families
      .get('themes')
      ?.sort((a, b) => byWallOrder(a.manifest.id, b.manifest.id))
    return { byFamily: families, files: own, others: rest }
    // pluginStateVersion is the re-run trigger; the ledger read is non-reactive
  }, [desk.installed, pluginStateVersion])

  const open = (pluginId: string) =>
    void navigate({
      to: '/plugins',
      search: {
        tab: 'installed',
        show: show === pluginId ? undefined : pluginId,
      },
      replace: true,
      resetScroll: false,
    })

  /**
   * The family's switch: every member that is not there yet, one by one. One
   * that still needs its key stays off and says so, which is not a failure.
   */
  const flipFamily = async (
    label: string,
    members: Array<PluginInstance>,
    on: boolean,
  ) => {
    setFamilyBusy(true)
    let failed = false
    try {
      for (const plugin of members) {
        if ((plugin.status === 'active') === on) continue
        if (on) {
          const outcome = await desk.turnOn(plugin.manifest, { quiet: true })
          failed ||= outcome === 'failed'
        } else {
          failed ||= !(await desk.turnOff(plugin.manifest, { quiet: true }))
        }
      }
    } finally {
      setFamilyBusy(false)
    }
    if (failed) {
      toast.error(t('pluginStore.familyToggleFailed', { family: label }))
    }
  }

  const row = {
    show,
    updates,
    onOpen: open,
    onUpdate: (update: PluginUpdateInfo) => void sideload.stageUpdate(update),
    onDisableCore: () => setConfirmCore(true),
  }

  const familyRow = (id: PluginFamilyId) => {
    const members = byFamily.get(id)
    if (!members) return null
    const family = PLUGIN_FAMILY_MAP[id]
    const label = t(family.labelKey)
    const on = members.filter((p) => p.status === 'active').length
    const worn = members.find(
      (p) => p.manifest.id === shownThemeId(activeThemeId),
    )

    let end: ReactNode
    if (id === 'themes') {
      end = (
        <Link
          to="/plugins"
          search={{ tab: 'store' }}
          hash="themes"
          className={cn(PICK, '-mt-1.5 -mr-2.5 whitespace-nowrap')}
        >
          {t('pluginStore.tryThem')}
          <ArrowRight className="size-[15px]" />
        </Link>
      )
    } else if (family.required) {
      end =
        on === members.length ? (
          <span className="flex h-7 items-center gap-1.5 text-[12.5px] whitespace-nowrap text-muted-foreground">
            <Lock className="size-3.5" aria-hidden />
            {t('pluginStore.alwaysOn')}
          </span>
        ) : null
    } else {
      end = (
        <Switch
          // On while anything in the row still runs.
          checked={on > 0}
          disabled={
            familyBusy ||
            (on === 0 &&
              members.every((p) => missingConfigHint(p.manifest) !== null))
          }
          onCheckedChange={(next) => void flipFamily(label, members, next)}
          aria-label={t('pluginStore.familyToggleAria', { family: label })}
        />
      )
    }

    return (
      <PluginRow
        key={id}
        {...row}
        label={label}
        dot={family.required || id === 'ai-byok' ? undefined : familyDot(id)}
        members={members}
        end={end}
        palettes={id === 'themes'}
        sub={
          id === 'themes' && worn
            ? t('pluginStore.themesWorn', {
                total: members.length,
                name: pluginShortName(worn.manifest),
              })
            : undefined
        }
      />
    )
  }

  const onDrag = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    setDragging(true)
  }

  return (
    <div
      className="@container/installed relative min-h-full"
      onDragOver={onDrag}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDragging(false)
        }
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(false)
        const file = [...event.dataTransfer.files].find((f) =>
          f.name.endsWith('.zip'),
        )
        if (file) void sideload.importFile(file)
      }}
    >
      {slot ? createPortal(<ListActions sideload={sideload} />, slot) : null}

      <PendingTrust sideload={sideload} />

      <div className="min-[2200px]:grid min-[2200px]:grid-cols-[minmax(0,1fr)_minmax(0,2.1fr)] min-[2200px]:grid-rows-[auto_auto_1fr] min-[2200px]:items-start min-[2200px]:gap-x-[30px]">
        {GROUPS.map(({ title, line, families }, i) => {
          const rows = families.map(familyRow).filter(Boolean)
          if (rows.length === 0) return null
          return (
            <Group
              key={title}
              title={t(title)}
              line={line ? t(line) : undefined}
              className={
                i === 1
                  ? 'min-[2200px]:col-start-2 min-[2200px]:row-span-3 min-[2200px]:row-start-1 min-[2200px]:grid-cols-2 min-[2200px]:[&>header]:col-span-full'
                  : 'min-[2200px]:col-start-1'
              }
            >
              {rows}
            </Group>
          )
        })}
        {files.length > 0 || others.length > 0 ? (
          <Group
            title={t('pluginStore.installedGroup.yours')}
            line={t('pluginStore.installedGroup.yoursLine')}
            className="min-[2200px]:col-start-1"
          >
            {files.length > 0 ? (
              <PluginRow
                {...row}
                label={t('pluginStore.installedGroup.files')}
                members={files}
              />
            ) : null}
            {others.length > 0 ? (
              <PluginRow
                {...row}
                label={t('pluginStore.installedGroup.store')}
                members={others}
              />
            ) : null}
          </Group>
        ) : null}
      </div>

      {desk.installed.length === 0 ? (
        <p className="py-20 text-center text-[15px] text-muted-foreground">
          {t('pluginStore.noInstalledPlugins')}
        </p>
      ) : null}

      {dragging ? (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 bottom-[22px] z-40 flex justify-center"
        >
          <span className="flex h-16 items-center gap-3 rounded-[18px] bg-(--section-plugins) px-6 font-display text-lg font-semibold tracking-[-0.03em] text-ink">
            <Upload className="size-5" />
            {t('pluginStore.dropHere')}
          </span>
        </div>
      ) : null}

      <AlertDialog open={confirmCore} onOpenChange={setConfirmCore}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('pluginStore.disableCoreTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('pluginStore.disableCoreDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const core = desk.instanceOf(IRREDUCIBLE_PLUGIN_ID)
                if (core) void desk.turnOff(core.manifest)
                setConfirmCore(false)
              }}
            >
              {t('pluginStore.disableAnyway')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function Group({
  title,
  line,
  className,
  children,
}: {
  title: string
  line?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn('mb-5 grid gap-2', className)}>
      <header className="mx-1 mt-3 mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-display text-[26px] leading-none font-semibold tracking-[-0.045em]">
          {title}
        </h2>
        {line ? (
          <p className="text-[13px] text-muted-foreground">{line}</p>
        ) : null}
      </header>
      {children}
    </section>
  )
}

function PluginRow({
  label,
  dot,
  sub,
  members,
  end,
  palettes = false,
  show,
  updates,
  onOpen,
  onUpdate,
  onDisableCore,
}: {
  label: string
  dot?: string
  sub?: string
  members: Array<PluginInstance>
  /** What stands at the end of the row: its switch, or why it has none. */
  end?: ReactNode
  /** Themes are their colours, side by side, and need no logo. */
  palettes?: boolean
  show?: string
  updates: Map<string, PluginUpdateInfo>
  onOpen: (pluginId: string) => void
  onUpdate: (update: PluginUpdateInfo) => void
  onDisableCore: () => void
}) {
  const { t } = useTranslation()
  const [grid, columns] = useFittingColumns(palettes ? 50 : 82, 0)
  const looks = useThemeColors(palettes)
  const ledger = getLedger()
  const on = members.filter((p) => p.status === 'active').length

  const openAt = members.findIndex((p) => p.manifest.id === show)
  const opened = openAt === -1 ? undefined : members[openAt]
  // The details open in the line right under the one that was pressed.
  const after =
    openAt === -1
      ? -1
      : Math.min(
          members.length - 1,
          (Math.floor(openAt / columns) + 1) * columns - 1,
        )
  const place = openAt % columns
  const edge =
    place === 0 ? 'first' : place === columns - 1 ? 'last' : undefined

  const waiting = members.some(
    (p) => p.status !== 'active' && missingConfigHint(p.manifest) !== null,
  )
  const asks = members.some((p) => pendingAccessOf(p) !== null)
  const newer = members.some((p) => updates.has(p.manifest.id))

  return (
    <section className={ROW} aria-label={label}>
      <div className="min-w-0">
        <h3 className="mt-[7px] flex items-center font-display text-[21px] leading-[1.05] font-semibold tracking-[-0.04em]">
          {dot ? (
            <i
              aria-hidden
              className={cn('mr-[9px] size-2.5 shrink-0 rounded-full', dot)}
            />
          ) : null}
          {label}
        </h3>
        <p className="mt-[5px] flex flex-wrap items-center gap-x-3 text-[13px] text-muted-foreground">
          {sub ?? t('pluginStore.onOf', { on, total: members.length })}
          {waiting ? (
            <Remark className="bg-field-gold">
              {t('pluginStore.needsAKey')}
            </Remark>
          ) : null}
          {asks ? (
            <Remark className="bg-solid">{t('pluginStore.needsALook')}</Remark>
          ) : null}
          {newer ? (
            <Remark className="bg-primary">
              {t('pluginStore.newVersion')}
            </Remark>
          ) : null}
        </p>
      </div>

      <div
        ref={grid}
        className={cn(
          'grid gap-y-1 @max-[760px]/installed:order-last @max-[760px]/installed:col-span-full',
          palettes
            ? 'grid-cols-[repeat(auto-fill,minmax(50px,1fr))]'
            : 'grid-cols-[repeat(auto-fill,minmax(82px,1fr))]',
        )}
      >
        {members.map((plugin, i) => {
          const { manifest } = plugin
          const { id } = manifest
          const active = plugin.status === 'active'
          const selected = i === openAt
          const key = !active && missingConfigHint(manifest) !== null
          const update = updates.has(id)
          return (
            <Fragment key={id}>
              <button
                type="button"
                aria-expanded={selected}
                title={pluginShortName(manifest)}
                data-end={selected ? edge : undefined}
                onClick={() => onOpen(id)}
                className={cn(
                  'group/mark relative flex min-w-0 cursor-pointer flex-col items-center rounded-board text-xs leading-[1.1] font-medium transition-colors duration-150 outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                  palettes
                    ? 'px-[2.5px] py-[7px]'
                    : 'gap-[7px] px-0.5 pt-[7px] pb-2',
                  selected ? 'installed-open' : 'hover:bg-well',
                  !active && !selected && 'text-muted-foreground',
                )}
              >
                {palettes ? (
                  <Stripe plugin={plugin} active={active} looks={looks} />
                ) : (
                  <PluginMark
                    id={id}
                    icon={manifest.icon}
                    themeColors={manifest.theme?.previewColors}
                    size={46}
                    className={cn(
                      'transition-[filter,opacity,translate] duration-300 ease-settle group-hover/mark:-translate-y-0.5 motion-reduce:transition-none ring-1 ring-(--pane-rule) dark:ring-0',
                      !active && !selected && 'opacity-40 grayscale',
                    )}
                  />
                )}
                <span
                  className={cn(palettes ? 'sr-only' : 'max-w-[78px] truncate')}
                >
                  {pluginRowName(manifest)}
                </span>
                {update ? (
                  <i className="absolute top-[3px] right-[calc(50%-30px)] flex size-[18px] items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <ArrowUp className="size-3" strokeWidth={3} aria-hidden />
                  </i>
                ) : key ? (
                  <i className="absolute top-[3px] right-[calc(50%-25px)] size-3.5 rounded-full bg-field-gold" />
                ) : null}
              </button>
              {i === after && opened ? (
                <InstalledDetails
                  key={`${opened.manifest.id}:details`}
                  plugin={opened}
                  source={ledger[opened.manifest.id]?.source ?? 'bootstrap'}
                  update={updates.get(opened.manifest.id)}
                  end={edge}
                  onUpdate={onUpdate}
                  onDisableCore={onDisableCore}
                />
              ) : null}
            </Fragment>
          )
        })}
      </div>

      <div className="flex justify-end pt-[9px]">{end}</div>
    </section>
  )
}

/** A theme in the row of themes: its surface, and its colour under it. */
function Stripe({
  plugin,
  active,
  looks,
}: {
  plugin: PluginInstance
  active: boolean
  looks: ReadonlyMap<string, ThemeDefinition>
}) {
  const { resolvedTheme } = useTheme()
  const mode = resolvedTheme === 'light' ? 'light' : 'dark'
  const { id, theme } = plugin.manifest
  const look = looks.get(id)?.[mode]
  // One that did not come with the app says its colours in its manifest.
  const colors = look
    ? [look['--card'], look['--primary']]
    : (theme?.previewColors?.[mode] ?? []).slice(0, 2)
  return (
    <span
      aria-hidden
      className={cn(
        'grid h-[46px] w-full grid-rows-[2fr_1fr] overflow-hidden rounded-[9px] ring-1 ring-(--pane-rule) transition-[opacity,translate] dark:ring-0 duration-300 ease-settle group-hover/mark:-translate-y-0.5 motion-reduce:transition-none',
        !active && 'opacity-40',
      )}
    >
      {colors.map((color, i) => (
        <i key={i} style={{ background: color }} />
      ))}
    </span>
  )
}

/** The bundled themes' real colours, once their code is here. */
function useThemeColors(wanted: boolean): ReadonlyMap<string, ThemeDefinition> {
  const [looks, setLooks] = useState<ReadonlyMap<string, ThemeDefinition>>(
    () => new Map(),
  )
  useEffect(() => {
    if (!wanted) return
    let current = true
    void loadBundledThemes()
      .then((themes) => {
        if (current) setLooks(new Map(themes.map((x) => [x.id, x.definition])))
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [wanted])
  return looks
}

function Remark({
  className,
  children,
}: {
  className: string
  children: ReactNode
}) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <i aria-hidden className={cn('size-2 rounded-full', className)} />
      {children}
    </span>
  )
}

/** What cannot run in the sandbox and waits for a yes. */
function PendingTrust({ sideload }: { sideload: PluginSideload }) {
  const { t } = useTranslation()
  const desk = usePluginDesk()
  const { pluginStateVersion } = usePairlens()
  const pending = useMemo(
    () => getPendingFullTrust(),
    // pluginStateVersion is the re-run trigger; the store read is non-reactive
    [pluginStateVersion],
  )
  if (pending.length === 0) return null
  return (
    <section className="mb-2 rounded-board bg-solid p-5 text-solid-foreground">
      <h2 className="flex items-center gap-2.5 font-display text-[21px] leading-none font-semibold tracking-[-0.04em]">
        <ShieldAlert className="size-5" aria-hidden />
        {t('pluginStore.needsFullTrustToRun')}
      </h2>
      <p className="mt-2 max-w-[70ch] text-[15px] leading-snug">
        {t('pluginStore.pendingTrustDescription')}
      </p>
      <ul className="mt-4 space-y-2">
        {pending.map((entry) => (
          <li
            key={entry.pluginId}
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <b className="min-w-0 truncate text-[15px] font-semibold">
              {entry.pluginId}
            </b>
            <span className="flex gap-2">
              <Button
                variant="secondary"
                className="h-10 rounded-xl px-4 text-[15px] font-semibold"
                disabled={desk.busyId === entry.pluginId}
                onClick={() => void sideload.grantPending(entry)}
              >
                <ShieldCheck className="size-4" />
                {t('pluginStore.fullTrust.grant')}
              </Button>
              <Button
                variant="ghost"
                className="h-10 rounded-xl px-4 text-[15px] font-semibold text-current hover:bg-current/10 hover:text-current"
                disabled={desk.busyId === entry.pluginId}
                onClick={() => sideload.dropPending(entry)}
              >
                <Trash2 className="size-4" />
                {t('pluginStore.remove')}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** What acts on the whole list, at the end of the page's bar. */
function ListActions({ sideload }: { sideload: PluginSideload }) {
  const { t } = useTranslation()
  const file = useRef<HTMLInputElement>(null)
  const [asking, setAsking] = useState(false)
  const [url, setUrl] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)
  const { sideloading, resetting } = sideload

  const install = async () => {
    if (await sideload.installFromUrl(url)) {
      setAsking(false)
      setUrl('')
    }
  }

  return (
    <>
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
      <button
        type="button"
        className={HEADER_CHIP}
        disabled={sideloading}
        onClick={() => file.current?.click()}
      >
        {sideloading ? (
          <Loader2 className="size-[15px] animate-spin" />
        ) : (
          <Upload className="size-[15px]" />
        )}
        {t('pluginStore.importPlugin')}
      </button>
      <button
        type="button"
        className={HEADER_CHIP}
        onClick={() => setAsking(true)}
      >
        <LinkIcon className="size-[15px]" />
        {t('pluginStore.installFromUrl')}
      </button>
      {hasLocalPluginStore() ? (
        <button
          type="button"
          className={HEADER_CHIP}
          onClick={() => void openLocalPluginsDir()}
        >
          <FolderOpen className="size-[15px]" />
          {t('pluginStore.openFolder')}
        </button>
      ) : null}
      <button
        type="button"
        className={HEADER_ICON}
        disabled={resetting}
        onClick={() => setConfirmReset(true)}
        aria-label={t('pluginStore.resetToDefaults')}
        title={t('pluginStore.resetToDefaults')}
      >
        <RotateCcw className={cn('size-[15px]', resetting && 'animate-spin')} />
      </button>

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('pluginStore.resetDefaultsTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('pluginStore.resetDefaultsDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmReset(false)
                void sideload.reset()
              }}
            >
              {t('pluginStore.reset')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={asking}
        onOpenChange={(next) => {
          if (next || sideloading) return
          setAsking(false)
          setUrl('')
        }}
      >
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>
              {t('pluginStore.installFromUrlDialogTitle')}
            </DialogTitle>
            <DialogDescription>
              {t('pluginStore.installFromUrlDialogDescription')}
            </DialogDescription>
          </DialogHeader>
          <Input
            type="url"
            autoFocus
            aria-label={t('pluginStore.installFromUrlDialogTitle')}
            placeholder="https://example.com/my-plugin.js"
            className={FIELD}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            disabled={sideloading}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void install()
            }}
          />
          <div className="flex gap-3 rounded-xl bg-solid p-4 text-[15px] leading-snug text-solid-foreground">
            <ShieldAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p>
              <b className="block font-semibold">
                {t('pluginStore.unverifiedPluginTitle')}
              </b>
              {t('pluginStore.unverifiedPluginBody')}
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={sideloading}
              onClick={() => {
                setAsking(false)
                setUrl('')
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              disabled={sideloading || !url.trim()}
              onClick={() => void install()}
            >
              {sideloading ? <Loader2 className="size-4 animate-spin" /> : null}
              {t(
                sideloading
                  ? 'pluginStore.installing'
                  : 'pluginStore.installAnyway',
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
