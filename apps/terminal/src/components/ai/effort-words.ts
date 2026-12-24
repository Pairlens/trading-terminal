// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an effort level and a model's purpose are called. Whole literals in
 * every branch, so the i18n audit can see them.
 */
import type { AiEffort, AiModel } from '@pairlens/shared/ai-models'
import { isFree, priceOf } from '@/lib/ai/model-rows'

type Translate = (key: string) => string

export function effortWord(effort: AiEffort, t: Translate): string {
  switch (effort) {
    case 'none':
      return t('aiSwitch.effort.none')
    case 'minimal':
      return t('aiSwitch.effort.minimal')
    case 'low':
      return t('aiSwitch.effort.low')
    case 'medium':
      return t('aiSwitch.effort.medium')
    case 'high':
      return t('aiSwitch.effort.high')
    case 'xhigh':
      return t('aiSwitch.effort.xhigh')
    case 'max':
      return t('aiSwitch.effort.max')
  }
}

/** What picking it means for the answer, and for the bill. */
export function effortMeans(effort: AiEffort, t: Translate): string {
  switch (effort) {
    case 'none':
      return t('aiSwitch.effort.noneMeans')
    case 'minimal':
      return t('aiSwitch.effort.minimalMeans')
    case 'low':
      return t('aiSwitch.effort.lowMeans')
    case 'medium':
      return t('aiSwitch.effort.mediumMeans')
    case 'high':
      return t('aiSwitch.effort.highMeans')
    case 'xhigh':
      return t('aiSwitch.effort.xhighMeans')
    case 'max':
      return t('aiSwitch.effort.maxMeans')
  }
}

/** The quiet words at the end of a model's row: its price, or what it is for. */
export function modelAside(
  model: AiModel,
  t: Translate,
): { text: string; price: boolean } | null {
  if (isFree(model)) return { text: t('aiSwitch.free'), price: false }
  const price = priceOf(model)
  if (price) return { text: price, price: true }
  switch (model.hint) {
    case 'most-capable':
      return { text: t('aiSwitch.hint.mostCapable'), price: false }
    case 'hard-work':
      return { text: t('aiSwitch.hint.hardWork'), price: false }
    case 'everyday':
      return { text: t('aiSwitch.hint.everyday'), price: false }
    case 'quick':
      return { text: t('aiSwitch.hint.quick'), price: false }
    case 'fastest':
      return { text: t('aiSwitch.hint.fastest'), price: false }
    case 'cheapest':
      return { text: t('aiSwitch.hint.cheapest'), price: false }
    case 'router':
      return { text: t('aiSwitch.hint.router'), price: false }
    case undefined:
      return null
  }
}
