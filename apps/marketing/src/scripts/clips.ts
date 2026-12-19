// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Player for every Clip.astro on the page.
//  - A clip downloads nothing until it is half a screen away, and then only
//    the cut this viewport shows (landscape, or portrait below 768px).
//  - It plays while at least a third of it is visible and pauses off screen.
//  - A visitor who presses pause is obeyed: scrolling away and back does not
//    restart it.
//  - Reduced motion and Save-Data never autoplay. The poster stays up and the
//    button still plays the clip on request.
// Idempotent and re-armed on every Astro view-transition navigation.

const phone = window.matchMedia('(max-width: 767px)')
const still = window.matchMedia('(prefers-reduced-motion: reduce)')

/** Ask a clip to play as if its own button had been pressed. */
export const CLIP_PLAY_EVENT = 'clip:play'

const VISIBLE = 0.35

function autoplayAllowed() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean }
  }
  return !still.matches && !connection?.saveData
}

let controller: AbortController | undefined

function wire(root: HTMLElement, signal: AbortSignal) {
  const video = root.querySelector('video')
  const button = root.querySelector<HTMLButtonElement>('[data-clip-toggle]')
  if (!video || !button) return

  let stem = ''
  let visible = false
  let held = false

  const label = () => {
    const verb = root.hasAttribute('data-playing') ? 'Pause' : 'Play'
    button.setAttribute('aria-label', `${verb} clip: ${root.dataset.clipTitle}`)
  }

  const load = () => {
    const next =
      (phone.matches && root.dataset.clipPhone) || root.dataset.clip || ''
    if (!next || next === stem) return
    stem = next
    root.removeAttribute('data-live')
    const webm = document.createElement('source')
    webm.src = `${next}.webm`
    // Named in full: Safari plays WebM but AV1 only on recent hardware, and
    // has to be told which one this is to fall through to the MP4.
    webm.type = 'video/webm; codecs="av01.0.08M.08"'
    const mp4 = document.createElement('source')
    mp4.src = `${next}.mp4`
    mp4.type = 'video/mp4'
    video.replaceChildren(webm, mp4)
    video.preload = 'auto'
    video.load()
  }

  // Rejects when the browser refuses autoplay (iOS in Low Power Mode). The
  // poster stays up with the play button on it, which is the right fallback.
  const play = () => {
    load()
    video.play().catch(() => {})
  }

  const autoplay = () => {
    if (visible && !held && autoplayAllowed()) play()
  }

  // The property, not just the attribute: some engines only honour autoplay
  // policy for an element muted from script.
  video.muted = true

  video.addEventListener(
    'playing',
    () => {
      root.setAttribute('data-live', '')
      root.setAttribute('data-playing', '')
      label()
    },
    { signal },
  )
  video.addEventListener(
    'pause',
    () => {
      root.removeAttribute('data-playing')
      label()
    },
    { signal },
  )

  button.addEventListener(
    'click',
    () => {
      held = !video.paused
      if (held) video.pause()
      else play()
    },
    { signal },
  )
  root.addEventListener(
    CLIP_PLAY_EVENT,
    () => {
      held = false
      play()
    },
    { signal },
  )

  phone.addEventListener(
    'change',
    () => {
      if (!stem) return
      load()
      autoplay()
    },
    { signal },
  )
  still.addEventListener(
    'change',
    () => {
      if (still.matches) video.pause()
      else autoplay()
    },
    { signal },
  )

  const near = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      near.disconnect()
      if (autoplayAllowed()) load()
    },
    { rootMargin: '50% 0px' },
  )
  near.observe(root)

  const seen = new IntersectionObserver(
    (entries) => {
      visible = entries[entries.length - 1].intersectionRatio >= VISIBLE
      if (visible) autoplay()
      else video.pause()
    },
    { threshold: [0, VISIBLE] },
  )
  seen.observe(root)

  signal.addEventListener('abort', () => {
    near.disconnect()
    seen.disconnect()
    video.pause()
  })

  label()
  button.hidden = false
}

function release() {
  controller?.abort()
  controller = undefined
}

function arm() {
  if (controller) return
  const clips = document.querySelectorAll<HTMLElement>('[data-clip]')
  if (clips.length === 0) return
  controller = new AbortController()
  for (const clip of clips) wire(clip, controller.signal)
}

arm()
document.addEventListener('astro:page-load', arm)
document.addEventListener('astro:before-swap', release)
