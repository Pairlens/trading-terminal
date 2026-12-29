// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import * as React from 'react'
import { AlertTriangle, Plus, RotateCcw, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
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
import { Input } from '@pairlens/ui/components/ui/input'
import { Kbd } from '@pairlens/ui/components/ui/kbd'
import { Switch } from '@pairlens/ui/components/ui/switch'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'

import {
  Choice,
  Choices,
  SettingsButton,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsSay,
  SettingsTitle,
  THREE_UP,
} from './settings-kit'
import type { KeybindingCommand, KeymapId } from '@/lib/keybindings'
import { useKeybindingsVersion } from '@/hooks/use-keybindings'
import {
  KEYBINDING_CATEGORIES,
  KEYMAPS,
  availableCommands,
  chordFromEvent,
  chordLabel,
  commandsUsingChord,
  formatChord,
  getCommandChords,
  getKeybindingsState,
  isCommandCustomized,
  isRiskyChord,
  labelForSerializedChord,
  listConflicts,
  parseChord,
  removeCommandChord,
  resetAllCommands,
  resetCommand,
  setCommandChords,
  setKeymap,
} from '@/lib/keybindings'
import { track } from '@/lib/analytics-events'
import { orderKeys } from '@/lib/orders/order-keys'
import { useOrderKeysOn } from '@/hooks/use-order-keys'
import { OrderKeysQuestion } from '@/components/terminal/order-keys/order-keys-question'

/**
 * The keyboard settings surface: pick a preset, rebind anything, see what
 * collides.
 *
 * Recording is deliberately literal: the very next chord you press is what
 * gets assigned, Escape and Enter included, because a terminal power user who
 * wants Escape on a command should be able to have it. That means the recorder
 * has to take the keyboard away from everything else while it's armed (capture
 * phase + stopPropagation), and that leaving it is a mouse action.
 */

export function KeyboardSection() {
  const { t } = useTranslation()
  // Every read below goes through the store; this is what re-renders the
  // section when a binding changes (including from another window).
  useKeybindingsVersion()

  const [query, setQuery] = React.useState('')
  const [recordingId, setRecordingId] = React.useState<string | null>(null)
  const [resetAllOpen, setResetAllOpen] = React.useState(false)

  const state = getKeybindingsState()
  const commands = availableCommands()
  const conflicts = listConflicts()

  const normalizedQuery = query.trim().toLowerCase()
  const matches = React.useCallback(
    (command: KeybindingCommand) => {
      if (!normalizedQuery) return true
      const haystack = [
        t(command.labelKey),
        command.id,
        ...getCommandChords(command.id).map(labelForSerializedChord),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(normalizedQuery)
    },
    [normalizedQuery, t],
  )

  const groups = KEYBINDING_CATEGORIES.map((category) => ({
    category,
    commands: commands.filter(
      (command) => command.categoryId === category.id && matches(command),
    ),
  })).filter((group) => group.commands.length > 0)

  const handleKeymapChange = (keymap: KeymapId) => {
    setKeymap(keymap)
    track('settings_section_viewed', { section: `keyboard:${keymap}` })
  }

  const handleRecorded = (commandId: string, serialized: string) => {
    setCommandChords(commandId, [
      ...getCommandChords(commandId).filter((c) => c !== serialized),
      serialized,
    ])
    setRecordingId(null)
  }

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.keyboard.title')}
        description={t('settings.keyboard.description')}
      />
      <Choices
        label={t('settings.keyboard.presetTitle')}
        className={cn('mt-[18px]', THREE_UP)}
        value={state.keymap}
        onChange={handleKeymapChange}
      >
        {KEYMAPS.map((keymap) => (
          <Choice
            key={keymap.id}
            value={keymap.id}
            title={t(keymap.labelKey)}
            description={t(keymap.descriptionKey)}
          />
        ))}
      </Choices>
      <p className="mt-2.5 text-[13.5px] leading-[1.42] text-muted-foreground">
        {t('settings.keyboard.presetDescription')}
      </p>

      <SettingsRows>
        <OrderKeysRow />
      </SettingsRows>

      {conflicts.length > 0 ? (
        <SettingsSay>
          <h3 className="flex items-center gap-2.5 font-display text-[21px] leading-[1.1] font-semibold tracking-[-0.04em]">
            <AlertTriangle aria-hidden className="size-5" />
            {t('settings.keyboard.conflictsTitle')}
          </h3>
          <p className="mt-1.5 text-sm leading-[1.4]">
            {t('settings.keyboard.conflictsDescription')}
          </p>
          <ul className="mt-3.5 space-y-2">
            {conflicts.map(({ chord, commandIds }) => (
              <li
                key={chord}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium"
              >
                <span className="text-foreground">
                  <Kbd>{labelForSerializedChord(chord)}</Kbd>
                </span>
                {commandIds.map((id) => commandLabel(id, t)).join(', ')}
              </li>
            ))}
          </ul>
        </SettingsSay>
      ) : null}

      <div className="mt-4 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('settings.keyboard.searchPlaceholder')}
            aria-label={t('settings.keyboard.searchPlaceholder')}
            className="h-[38px] rounded-[11px] pl-10 text-sm"
          />
        </div>
        <SettingsButton onClick={() => setResetAllOpen(true)}>
          <RotateCcw className="size-4" />
          {t('settings.keyboard.resetAll')}
        </SettingsButton>
      </div>

      {groups.length === 0 ? (
        <p className="py-12 text-center text-[15px] font-semibold">
          {t('settings.keyboard.noResults')}
        </p>
      ) : (
        <div className="mt-1.5 gap-x-10 @[760px]/set:columns-2">
          {groups.map(({ category, commands: rows }) => (
            <section key={category.id} className="break-inside-avoid pt-5">
              <h3 className="mb-1.5 font-display text-[17px] leading-none font-semibold tracking-[-0.035em]">
                {t(category.labelKey)}
              </h3>
              <ul>
                {rows.map((command) => (
                  <CommandRow
                    key={command.id}
                    command={command}
                    isRecording={recordingId === command.id}
                    onStartRecording={() => setRecordingId(command.id)}
                    onStopRecording={() => setRecordingId(null)}
                    onRecorded={(serialized) =>
                      handleRecorded(command.id, serialized)
                    }
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <AlertDialog open={resetAllOpen} onOpenChange={setResetAllOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.keyboard.resetAllTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.keyboard.resetAllDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                resetAllCommands()
                setResetAllOpen(false)
              }}
            >
              {t('settings.keyboard.resetAll')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsPage>
  )
}

/** Whether a key may send an order. On goes through the question, off is off. */
function OrderKeysRow() {
  const { t } = useTranslation()
  const on = useOrderKeysOn()
  const [asking, setAsking] = React.useState(false)
  return (
    <>
      <SettingsRow
        title={t('orderKeys.settingsTitle')}
        description={t('orderKeys.settingsText')}
        labelFor="order-keys"
      >
        <Switch
          id="order-keys"
          aria-label={t('orderKeys.settingsTitle')}
          checked={on}
          onCheckedChange={(next) => {
            if (next) {
              setAsking(true)
              return
            }
            orderKeys.set(false)
            track('order_keys_off')
          }}
        />
      </SettingsRow>
      {asking && (
        <OrderKeysQuestion from="settings" onClose={() => setAsking(false)} />
      )}
    </>
  )
}

/** Command display name, falling back to the raw id for anything untranslated. */
function commandLabel(commandId: string, t: (key: string) => string): string {
  const command = availableCommands().find((c) => c.id === commandId)
  return command ? t(command.labelKey) : commandId
}

function CommandRow({
  command,
  isRecording,
  onStartRecording,
  onStopRecording,
  onRecorded,
}: {
  command: KeybindingCommand
  isRecording: boolean
  onStartRecording: () => void
  onStopRecording: () => void
  onRecorded: (serialized: string) => void
}) {
  const { t } = useTranslation()
  const chords = getCommandChords(command.id)
  const customized = isCommandCustomized(command.id)

  const conflictLabels = chords
    .flatMap((chord) => commandsUsingChord(chord, command.id))
    .map((id) => commandLabel(id, t))
  const risky = chords.some((chord) => {
    const parsed = parseChord(chord)
    return parsed ? isRiskyChord(parsed) : false
  })

  const name = t(command.labelKey)

  if (isRecording) {
    return (
      <li className="-mx-3 flex min-h-[34px] items-center gap-3 rounded-[9px] bg-primary px-3 text-sm font-semibold text-primary-foreground">
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <ChordRecorder
          onRecorded={onRecorded}
          prompt={t('settings.keyboard.recording')}
        />
        {/* Escape is a key like any other here, so the way out is a press. */}
        <button
          type="button"
          onClick={onStopRecording}
          className="-mr-1.5 cursor-pointer rounded-[7px] px-1.5 py-0.5 underline underline-offset-4 outline-hidden focus-visible:ring-2 focus-visible:ring-current"
        >
          {t('settings.keyboard.stopRecording')}
        </button>
      </li>
    )
  }

  return (
    // Row actions stay out of the way until you reach for them: the list is
    // more than 40 rows long, and three buttons on each would be noise.
    <li className="group/row border-t border-key py-[5px] text-sm">
      <div className="flex min-h-6 items-center gap-3">
        <button
          type="button"
          onClick={onStartRecording}
          title={t('settings.keyboard.addBinding')}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="truncate">{name}</span>
          {command.scope === 'chart' ? (
            <span className="shrink-0 text-[12.5px] text-muted-foreground">
              {t('settings.keyboard.chartScope')}
            </span>
          ) : null}
          <Plus
            aria-hidden
            className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100"
          />
        </button>
        {chords.length === 0 ? (
          <span className="shrink-0 text-[13px] text-muted-foreground">
            {t('settings.keyboard.unbound')}
          </span>
        ) : (
          chords.map((chord) => (
            <span key={chord} className="group/chord relative flex shrink-0">
              <Kbd>{labelForSerializedChord(chord)}</Kbd>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label={t('settings.keyboard.removeBinding')}
                      onClick={() => removeCommandChord(command.id, chord)}
                      className="absolute -top-1.5 -right-1.5 flex size-4 cursor-pointer items-center justify-center rounded-full bg-foreground text-background opacity-0 outline-hidden transition-opacity group-hover/chord:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  }
                >
                  <X className="size-2.5" strokeWidth={3} />
                </TooltipTrigger>
                <TooltipContent>
                  {t('settings.keyboard.removeBinding')}
                </TooltipContent>
              </Tooltip>
            </span>
          ))
        )}
        {/* Only there once there is something to restore, and then it stays:
            an edited row always shows its way back. */}
        {customized ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={t('settings.keyboard.restoreDefault')}
                  onClick={() => resetCommand(command.id)}
                  className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-[7px] text-muted-foreground outline-hidden hover:bg-key hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                />
              }
            >
              <RotateCcw className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent>
              {t('settings.keyboard.restoreDefault')}
            </TooltipContent>
          </Tooltip>
        ) : null}
      </div>
      {conflictLabels.length > 0 ? (
        <p className="text-[12.5px] leading-[1.35] text-caution">
          {t('settings.keyboard.conflictWith', {
            commands: [...new Set(conflictLabels)].join(', '),
          })}
        </p>
      ) : null}
      {risky ? (
        <p className="text-[12.5px] leading-[1.35] text-muted-foreground">
          {t('settings.keyboard.risky')}
        </p>
      ) : null}
    </li>
  )
}

/**
 * Swallows the keyboard while armed and reports the first real chord.
 *
 * The listener sits in the capture phase on `window` and stops propagation, so
 * nothing downstream — the app's own shortcuts, the chart pane router, or the
 * dialog's own Escape-to-close — sees the keystroke. That is what lets Escape,
 * Enter and Delete be recordable like any other key.
 */
function ChordRecorder({
  onRecorded,
  prompt,
}: {
  onRecorded: (serialized: string) => void
  prompt: string
}) {
  const [preview, setPreview] = React.useState<string>('')
  const onRecordedRef = React.useRef(onRecorded)
  onRecordedRef.current = onRecorded

  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      e.preventDefault()
      // Immediate, not just `stopPropagation`: listeners registered on `window`
      // itself are same-node listeners, and plain stopPropagation would still
      // let them run for an event whose target is the window.
      e.stopImmediatePropagation()
      const chord = chordFromEvent(e)
      // Bare modifier presses just update the preview: holding ⌘ then hitting P
      // should read as ⌘P, not as two separate attempts.
      if (!chord) {
        setPreview(
          `${e.ctrlKey ? '⌃' : ''}${e.altKey ? '⌥' : ''}${
            e.shiftKey ? '⇧' : ''
          }${e.metaKey ? '⌘' : ''}`,
        )
        return
      }
      setPreview(chordLabel(chord))
      onRecordedRef.current(formatChord(chord))
    }
    // `keyup` is swallowed too, so a released modifier can't leak out as a
    // stray shortcut somewhere else.
    const swallow = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', handler, true)
    window.addEventListener('keyup', swallow, true)
    return () => {
      window.removeEventListener('keydown', handler, true)
      window.removeEventListener('keyup', swallow, true)
    }
  }, [])

  return (
    <span role="status" className="shrink-0">
      {preview || prompt}
    </span>
  )
}
