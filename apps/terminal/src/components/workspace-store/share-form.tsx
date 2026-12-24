// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What you say about a workspace before other people can copy it. */
import { useId, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import { Input } from '@pairlens/ui/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'
import { Textarea } from '@pairlens/ui/components/ui/textarea'

import { NameCircle } from './desk-maker'
import type { ReactNode } from 'react'
import type {
  AssetClass,
  ScreenSize,
  TraderType,
  WorkspaceTemplate,
} from '@/lib/workspace-store/types'
import type {
  CustomWorkspaceDefinition,
  TerminalLayout,
} from '@/lib/layout/types'
import { WorkspaceIconPicker } from '@/components/workspace/workspace-icon-picker'
import { AccountTooNewError, queryKeys } from '@/lib/api'
import { authClient } from '@/lib/auth-client'
import { ABOUT, toast } from '@/lib/messages'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import {
  ASSET_CLASSES,
  SCREEN_SIZES,
  TRADER_TYPES,
} from '@/lib/workspace-store/catalog'
import {
  PUBLIC_NAME_LENGTH,
  posesAsPairlens,
} from '@/lib/workspace-store/public-name'
import {
  assetClassLabel,
  screenSizeLabel,
  traderTypeLabel,
} from '@/lib/workspace-store/template-labels'
import { useWorkspaceTemplates } from '@/lib/workspace-store/use-workspace-templates'

export type ShareDraft = {
  name: string
  tagline: string
  description: string
  icon: string
  traderTypes: Array<TraderType>
  assetClasses: Array<AssetClass>
  screenSizes: Array<ScreenSize>
  tags: string
  /** The name people see on it. */
  author: string
}

/** Guess a screen-size facet from a layout's column count. */
function screenOf(layout: TerminalLayout): ScreenSize {
  const columns = layout.columns.length
  if (columns <= 1) return 'compact'
  if (columns === 2) return 'standard'
  if (columns === 3) return 'wide'
  return 'multi'
}

export function emptyShareDraft(
  workspace: CustomWorkspaceDefinition | null,
  author = '',
): ShareDraft {
  return {
    name: workspace?.name ?? '',
    tagline: '',
    description: workspace?.description ?? '',
    icon: workspace?.icon ?? 'Layers',
    traderTypes: [],
    assetClasses: [],
    screenSizes: workspace ? [screenOf(workspace.defaultLayout)] : [],
    tags: '',
    author,
  }
}

const FIELD = 'h-11 rounded-xl px-3.5 text-[15px] md:text-[15px]'

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string
  htmlFor?: string
  children: ReactNode
}) {
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label
        className="text-[13px] font-medium text-muted-foreground"
        {...(htmlFor ? { htmlFor } : {})}
      >
        {label}
      </label>
      {children}
    </div>
  )
}

/** A field that takes several answers out of a short list. */
function PickMany<T extends string>({
  label,
  values,
  labelOf,
  picked,
  onPick,
}: {
  label: string
  values: ReadonlyArray<T>
  labelOf: (value: T) => string
  picked: Array<T>
  onPick: (picked: Array<T>) => void
}) {
  const { t } = useTranslation()
  return (
    <Field label={label}>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={label}
          className="flex h-11 w-full cursor-pointer items-center gap-2 rounded-xl bg-well px-3.5 text-left text-[15px] outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            className={cn(
              'min-w-0 flex-1 truncate',
              picked.length === 0 && 'text-muted-foreground',
            )}
          >
            {values
              .filter((v) => picked.includes(v))
              .map(labelOf)
              .join(', ') || t('workspaceStore.share.choose')}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {values.map((value) => (
            <DropdownMenuCheckboxItem
              key={value}
              checked={picked.includes(value)}
              onCheckedChange={(on: boolean) =>
                onPick(
                  on ? [...picked, value] : picked.filter((v) => v !== value),
                )
              }
            >
              {labelOf(value)}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </Field>
  )
}

export function ShareForm({
  workspace,
  workspaces,
  onPick,
  accountName,
  draft,
  onDraft,
  onCancel,
  onTooNew,
  onShared,
}: {
  workspace: CustomWorkspaceDefinition | null
  /** Set when the dialog was opened without choosing a workspace first. */
  workspaces?: Array<CustomWorkspaceDefinition>
  onPick?: (id: string) => void
  /** The account's display name. Empty until somebody first gives one. */
  accountName: string
  draft: ShareDraft
  onDraft: (patch: Partial<ShareDraft>) => void
  onCancel: () => void
  /** The store refused: this account may share from then on. */
  onTooNew: (from: number) => void
  onShared: (template: WorkspaceTemplate) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { templates, registry } = useWorkspaceTemplates()
  const ids = useId()

  // Which store to publish to. Only asked when more than one takes desks.
  const stores = registry.submitProviders
  const [storeId, setStoreId] = useState<string | null>(null)
  const store = stores.find((s) => s.id === storeId) ?? stores.at(0) ?? null

  const alreadyShared = templates.filter((x) => x.community?.mine).length
  const [renaming, setRenaming] = useState(false)
  // Saving the name fills it in on the account at once; the question stays up
  // until the dialog closes.
  const [asked, setAsked] = useState(false)
  const asksName = !accountName.trim() || renaming || asked
  const author = draft.author.trim()
  const poses = posesAsPairlens(author)
  const nameField = useRef<HTMLDivElement>(null)

  const share = useMutation({
    mutationFn: async () => {
      if (!workspace) throw new Error(t('workspaceStore.share.pickWorkspace'))
      if (!store?.submit) throw new Error(t('workspaceStore.share.noProvider'))
      if (asksName && author !== accountName) {
        const named = await authClient.updateUser({ name: author })
        if (named.error) {
          throw new Error(
            named.error.message ?? t('settings.profile.nameUpdateFailed'),
          )
        }
        void queryClient.invalidateQueries({
          queryKey: queryKeys.currentUser(),
        })
      }
      const template = await store.submit({
        name: draft.name.trim(),
        tagline: draft.tagline.trim() || undefined,
        description: draft.description.trim() || undefined,
        icon: draft.icon,
        facets: {
          traderTypes: draft.traderTypes,
          assetClasses: draft.assetClasses,
          screenSizes: draft.screenSizes,
        },
        tags: draft.tags
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 12),
        // Never share the account a wallet variable was pointed at.
        variables: workspace.variables.map((variable) =>
          variable.type === 'wallet'
            ? { ...variable, defaultValue: undefined }
            : variable,
        ),
        layout: workspace.defaultLayout,
        requiredPlugins: [],
      })
      // Wait for the store's own list, so the desk is on the wall when the
      // dialog leaves.
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workspaceStore(),
      })
      return template
    },
    onSuccess: (template) => {
      toast.success(
        t('workspaceStore.share.success', { name: draft.name.trim() }),
        ABOUT.workspaceStore,
      )
      onShared(template)
    },
    onError: (error) => {
      if (error instanceof AccountTooNewError && error.availableAt !== null) {
        onTooNew(error.availableAt)
        return
      }
      toast.error(t('workspaceStore.share.error'), {
        description: error.message,
      })
    },
  })

  const missingName = asksName && (!author || poses)
  const submit = () => {
    if (missingName) {
      const field = nameField.current
      field?.scrollIntoView({ block: 'nearest' })
      field?.querySelector('input')?.focus()
      if (!prefersReducedMotion()) {
        field?.animate(
          ['0', '-7px', '6px', '-3px', '0'].map((translate) => ({ translate })),
          { duration: 300 },
        )
      }
      return
    }
    setAsked(asksName)
    share.mutate()
  }

  return (
    <form
      className="flex min-h-0 w-[520px] max-w-full shrink flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto p-7 pb-3">
        <DialogTitle className="pr-8 font-display text-[38px] leading-none font-bold tracking-[-0.05em]">
          {t('workspaceStore.share.title')}
        </DialogTitle>
        <DialogDescription className="mt-2.5 text-[14.5px] leading-[1.4] text-muted-foreground">
          {t('workspaceStore.share.subtitle')}
        </DialogDescription>

        <div className="mt-4 grid gap-4">
          <div className="grid grid-cols-2 gap-2.5">
            {workspaces ? (
              <Field label={t('workspaceStore.share.workspace')}>
                <Select
                  value={workspace?.id ?? null}
                  items={workspaces.map((w) => ({
                    value: w.id,
                    label: w.name,
                  }))}
                  onValueChange={(id: string | null) => {
                    if (id) onPick?.(id)
                  }}
                >
                  <SelectTrigger
                    aria-label={t('workspaceStore.share.workspace')}
                    className="w-full rounded-xl px-3.5 text-[15px] data-[size=default]:h-11"
                  >
                    <SelectValue
                      placeholder={t('workspaceStore.share.pickWorkspace')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {workspaces.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
            <div className={cn(!workspaces && 'col-span-2')}>
              <Field
                label={t('workspaceStore.share.name')}
                htmlFor={`${ids}-name`}
              >
                <div className="flex gap-2">
                  <WorkspaceIconPicker
                    value={draft.icon}
                    onChange={(icon) => onDraft({ icon })}
                    className="size-11 rounded-xl"
                  />
                  <Input
                    id={`${ids}-name`}
                    className={FIELD}
                    value={draft.name}
                    maxLength={80}
                    onChange={(e) => onDraft({ name: e.target.value })}
                    placeholder={t('workspaceStore.share.namePlaceholder')}
                  />
                </div>
              </Field>
            </div>
          </div>

          {stores.length > 1 ? (
            <Field label={t('workspaceStore.share.publishTo')}>
              <Select
                value={store?.id ?? null}
                items={stores.map((s) => ({ value: s.id, label: s.label }))}
                onValueChange={(id: string | null) => setStoreId(id)}
              >
                <SelectTrigger
                  aria-label={t('workspaceStore.share.publishTo')}
                  className="w-full rounded-xl px-3.5 text-[15px] data-[size=default]:h-11"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {stores.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}

          <Field
            label={t('workspaceStore.share.tagline')}
            htmlFor={`${ids}-tagline`}
          >
            <Input
              id={`${ids}-tagline`}
              className={FIELD}
              value={draft.tagline}
              maxLength={160}
              onChange={(e) => onDraft({ tagline: e.target.value })}
              placeholder={t('workspaceStore.share.taglinePlaceholder')}
            />
          </Field>
          <Field
            label={t('workspaceStore.share.description')}
            htmlFor={`${ids}-description`}
          >
            <Textarea
              id={`${ids}-description`}
              className="min-h-[62px] rounded-xl px-3.5 py-2.5 text-[15px] md:text-[15px]"
              rows={2}
              value={draft.description}
              maxLength={4000}
              onChange={(e) => onDraft({ description: e.target.value })}
              placeholder={t('workspaceStore.share.descriptionPlaceholder')}
            />
          </Field>

          <div className="grid grid-cols-3 gap-2.5">
            <PickMany
              label={t('workspaceStore.share.trades')}
              values={ASSET_CLASSES}
              labelOf={(value) => assetClassLabel(t, value)}
              picked={draft.assetClasses}
              onPick={(assetClasses) => onDraft({ assetClasses })}
            />
            <PickMany
              label={t('workspaceStore.share.goodFor')}
              values={TRADER_TYPES}
              labelOf={(value) => traderTypeLabel(t, value)}
              picked={draft.traderTypes}
              onPick={(traderTypes) => onDraft({ traderTypes })}
            />
            <PickMany
              label={t('workspaceStore.facet.screen')}
              values={SCREEN_SIZES}
              labelOf={(value) => screenSizeLabel(t, value)}
              picked={draft.screenSizes}
              onPick={(screenSizes) => onDraft({ screenSizes })}
            />
          </div>

          <Field label={t('workspaceStore.share.tags')} htmlFor={`${ids}-tags`}>
            <Input
              id={`${ids}-tags`}
              className={FIELD}
              value={draft.tags}
              onChange={(e) => onDraft({ tags: e.target.value })}
              placeholder={t('workspaceStore.share.tagsPlaceholder')}
            />
          </Field>

          {asksName ? (
            <div
              ref={nameField}
              className="-mx-3 rounded-board bg-raised px-3 py-3"
            >
              <label
                htmlFor={`${ids}-author`}
                className="block font-display text-[19px] leading-[1.15] font-semibold tracking-[-0.035em]"
              >
                {renaming
                  ? t('workspaceStore.share.askNameAgain')
                  : t('workspaceStore.share.askName')}
              </label>
              <p
                id={`${ids}-author-note`}
                className={cn(
                  'mt-1 text-[13px] leading-[1.4]',
                  poses ? 'text-caution' : 'text-muted-foreground',
                )}
              >
                {poses
                  ? t('workspaceStore.share.onlyPairlens')
                  : renaming
                    ? t('workspaceStore.share.nameChanges')
                    : t('workspaceStore.share.nameOnce')}
              </p>
              <div className="mt-2.5 flex h-[52px] items-center gap-2.5 rounded-xl bg-well px-2.5 focus-within:ring-2 focus-within:ring-ring">
                <NameCircle
                  name={draft.author}
                  className="size-8 text-[16px]"
                />
                <input
                  id={`${ids}-author`}
                  aria-describedby={`${ids}-author-note`}
                  aria-invalid={poses}
                  value={draft.author}
                  maxLength={PUBLIC_NAME_LENGTH}
                  autoComplete="off"
                  onChange={(e) => onDraft({ author: e.target.value })}
                  placeholder={t('workspaceStore.share.nameOrNickname')}
                  className="h-full min-w-0 flex-1 bg-transparent font-display text-[19px] font-semibold tracking-[-0.035em] outline-hidden placeholder:text-muted-foreground"
                />
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <NameCircle name={accountName} className="size-8 text-[16px]" />
              <p className="min-w-0 flex-1">
                {alreadyShared > 0
                  ? t('workspaceStore.share.sharedByToo', {
                      name: accountName,
                      count: alreadyShared,
                    })
                  : t('workspaceStore.share.sharedBy', { name: accountName })}
              </p>
              <button
                type="button"
                onClick={() => setRenaming(true)}
                className="shrink-0 cursor-pointer rounded-pick font-semibold text-foreground underline underline-offset-4 outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('workspaceStore.share.changeName')}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 gap-2 px-7 pt-3 pb-6">
        <Button
          type="submit"
          size="lg"
          variant={missingName ? 'secondary' : 'default'}
          disabled={share.isPending || !workspace || !draft.name.trim()}
        >
          {share.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
          {t('workspaceStore.share.submit')}
        </Button>
        <Button size="lg" variant="secondary" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}
