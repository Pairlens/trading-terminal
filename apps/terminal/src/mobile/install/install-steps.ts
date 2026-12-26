// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What to press, per kind of browser, and the picture that goes with it.
 *
 * The labels are the ones Apple and Google use in each language, copied from
 * their own guides, because the reader is looking for exactly those words:
 *   https://support.apple.com/guide/iphone/iphea86e5236/ios
 *   https://support.google.com/chrome/answer/9658361
 */
import type { InstallWay } from './install-way'

export type StepIcon =
  | 'menu'
  | 'dots'
  | 'dots-upright'
  | 'share'
  | 'plus'
  | 'install'
  /** Our own icon: the step that puts it there. */
  | 'pairlens'

/** What the drawn phone shows while a step is the current one. */
export type Scene = 'page' | 'menu' | 'share' | 'add' | 'ask' | 'home'

export type Step = {
  icon: StepIcon
  scene: Scene
  /** A whole sentence, or the name of a button to put into "Tap …". */
  text: { sentence: string } | { button: string }
  /** For when it looks different, small, under it. */
  hint?: string
}

const SHARE = 'mobile.install.buttons.share'

const TAP_SHARE: Step = {
  icon: 'share',
  scene: 'menu',
  text: { button: SHARE },
}
const TAP_ADD_TO_HOME: Step = {
  icon: 'plus',
  scene: 'share',
  text: { button: 'mobile.install.buttons.addToHome' },
  hint: 'mobile.install.hints.further',
}
const TAP_ADD: Step = {
  icon: 'pairlens',
  scene: 'add',
  text: { button: 'mobile.install.buttons.add' },
}
/** The switch came with iOS 26. Off, it is a bookmark. */
const TAP_ADD_AS_APP: Step = {
  ...TAP_ADD,
  hint: 'mobile.install.hints.openAsApp',
}

export const INSTALL_STEPS: Record<InstallWay, Array<Step>> = {
  'safari-menu': [
    {
      icon: 'menu',
      scene: 'page',
      text: { sentence: 'mobile.install.steps.menuLeft' },
      hint: 'mobile.install.hints.shareInBar',
    },
    TAP_SHARE,
    TAP_ADD_TO_HOME,
    TAP_ADD_AS_APP,
  ],
  'safari-dots': [
    {
      icon: 'dots',
      scene: 'page',
      text: { sentence: 'mobile.install.steps.dotsRight' },
      hint: 'mobile.install.hints.shareInBar',
    },
    TAP_SHARE,
    TAP_ADD_TO_HOME,
    TAP_ADD_AS_APP,
  ],
  'safari-share': [
    {
      icon: 'share',
      scene: 'page',
      text: { sentence: 'mobile.install.steps.shareInSafari' },
    },
    TAP_ADD_TO_HOME,
    TAP_ADD,
  ],
  'ios-share': [
    {
      icon: 'share',
      scene: 'page',
      text: { sentence: 'mobile.install.steps.shareInAddress' },
    },
    TAP_ADD_TO_HOME,
    TAP_ADD,
  ],
  'ios-menu': [
    {
      icon: 'dots',
      scene: 'page',
      text: { sentence: 'mobile.install.steps.browserMenu' },
    },
    TAP_SHARE,
    TAP_ADD_TO_HOME,
    TAP_ADD,
  ],
  'android-menu': [
    {
      icon: 'dots-upright',
      scene: 'page',
      text: { sentence: 'mobile.install.steps.browserMenu' },
    },
    {
      icon: 'install',
      scene: 'menu',
      text: { button: 'mobile.install.buttons.installAndShortcut' },
      hint: 'mobile.install.hints.otherBrowsers',
    },
    {
      icon: 'pairlens',
      scene: 'ask',
      text: { button: 'mobile.install.buttons.install' },
    },
  ],
  // One button on the screen does it, so there is nothing to explain.
  'android-prompt': [],
  'in-app': [],
}

/** The pictures of a way, in order. The last one is always the icon landing. */
export function scenesOf(way: InstallWay): Array<Scene> {
  const steps = INSTALL_STEPS[way]
  return [...steps.map((step) => step.scene), 'home']
}
