// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The message that a prediction venue is not answering.
 *
 * Without it a board that lost Polymarket looks like a board on which
 * Polymarket has nothing: the other venue fills the cards, and the gap is a
 * line in the rail. It is said once when a venue goes quiet. The board asks
 * again every minute, and a message every minute would be noise.
 */
import i18n from '@/lib/i18n'
import { toast } from '@/lib/messages'

const MESSAGE = 'prediction-venues-silent'

type Heard = { market: string; label: string; silent?: boolean }

export class SilentVenues {
  private told = new Set<string>()

  constructor(
    private readonly say: (names: Array<string>) => void,
    private readonly takeBack: () => void,
  ) {}

  hear(results: ReadonlyArray<Heard>): void {
    const silent = results.filter((venue) => venue.silent)
    const news = silent.some((venue) => !this.told.has(venue.market))
    const wasSilent = this.told.size > 0
    // A venue that answers comes off the list, so its next silence is news.
    this.told = new Set(silent.map((venue) => venue.market))
    if (news) this.say(silent.map((venue) => venue.label))
    else if (wasSilent && silent.length === 0) this.takeBack()
  }
}

export const silentVenues = new SilentVenues(
  (names) =>
    toast.warning(
      i18n.t('events.silent.title', {
        names: new Intl.ListFormat(i18n.language, {
          type: 'conjunction',
        }).format(names),
      }),
      {
        id: MESSAGE,
        description: i18n.t('events.silent.body'),
        home: 'pane:categories',
      },
    ),
  () => toast.dismiss(MESSAGE),
)
