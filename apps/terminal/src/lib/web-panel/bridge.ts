// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The desktop app's side of the Web panel (`web_panel.rs`), as functions.
 *
 * Everything a page may or may not do is decided over there. This is the only
 * file that knows the names of the commands.
 */

export type Place = { x: number; y: number; width: number; height: number }

export type FakeAddress = { url: string; brand: string; real: string }

/** What a page did, told by the desktop app. Never by the page. */
export type PageNews = { id: string } & (
  | { kind: 'started'; url: string }
  | { kind: 'finished'; url: string }
  | { kind: 'title'; title: string }
  | { kind: 'tab'; url: string }
  | ({ kind: 'fake' } & FakeAddress)
  | { kind: 'downloadStarted'; name: string }
  | {
      kind: 'downloadFinished'
      name: string
      path: string | null
      ok: boolean
    }
  | { kind: 'windowClosed'; url: string }
)

export type Abilities = {
  /** Sign-ins are kept apart from the app, so they can be forgotten. */
  ownStore: boolean
  /** Pages can be told to be dark. */
  dark: boolean
}

export type Step = 'back' | 'forward' | 'reload' | 'focus' | 'pause'

export type WebBridge = {
  abilities: () => Promise<Abilities>
  open: (page: {
    id: string
    url: string
    place: Place
    visible: boolean
    dark: boolean
    zoom: number
    ground: [number, number, number]
  }) => Promise<void>
  place: (id: string, place: Place | null, visible?: boolean) => Promise<void>
  go: (id: string, url: string) => Promise<void>
  fake: (url: string) => Promise<{ brand: string; real: string } | null>
  trust: (url: string) => Promise<void>
  step: (id: string, step: Step) => Promise<void>
  zoom: (id: string, zoom: number) => Promise<void>
  dark: (dark: boolean) => Promise<void>
  read: (
    id: string,
  ) => Promise<{ back: boolean; forward: boolean; page: string | null }>
  /** Its words, for a question about it. */
  text: (id: string) => Promise<string | null>
  picture: (id: string) => Promise<ArrayBuffer>
  corner: (id: string, on: boolean) => Promise<boolean>
  /** The page in a window of its own. The terminal writes its title. */
  window: (
    id: string,
    url: string,
    title: string,
    dark: boolean,
  ) => Promise<void>
  windowTitle: (id: string, title: string) => Promise<void>
  windowTop: (id: string, on: boolean) => Promise<void>
  /** Answers where it was. */
  windowClose: (id: string) => Promise<string>
  close: (id: string) => Promise<void>
  closeAll: () => Promise<void>
  forget: () => Promise<void>
  listen: (hear: (news: PageNews) => void) => Promise<() => void>
}

const EVENT = 'pairlens://web-page'

async function call<T>(command: string, args?: Record<string, unknown>) {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<T>(command, args)
}

export const desktopBridge: WebBridge = {
  abilities: () => call('web_abilities'),
  open: (page) => call('web_open', { page }),
  place: (id, place, visible) => call('web_place', { id, place, visible }),
  go: (id, url) => call('web_go', { id, url }),
  fake: (url) => call('web_fake', { url }),
  trust: (url) => call('web_trust', { url }),
  step: (id, step) => call('web_step', { id, step }),
  zoom: (id, zoom) => call('web_zoom', { id, zoom }),
  dark: (dark) => call('web_dark', { dark }),
  read: (id) => call('web_read', { id }),
  text: (id) => call('web_text', { id }),
  picture: (id) => call('web_picture', { id }),
  corner: (id, on) => call('web_corner', { id, on }),
  window: (id, url, title, dark) =>
    call('web_window', { id, url, title, dark }),
  windowTitle: (id, title) => call('web_window_title', { id, title }),
  windowTop: (id, on) => call('web_window_top', { id, on }),
  windowClose: (id) => call('web_window_close', { id }),
  close: (id) => call('web_close', { id }),
  closeAll: () => call('web_close_all'),
  forget: () => call('web_forget'),
  listen: async (hear) => {
    // This window's own webview, not the global bus: a second terminal window
    // has pages of its own, with the same names.
    const { getCurrentWebview } = await import('@tauri-apps/api/webview')
    return getCurrentWebview().listen<PageNews>(EVENT, (event) =>
      hear(event.payload),
    )
  },
}
