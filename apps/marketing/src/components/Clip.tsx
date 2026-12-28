// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useRef } from 'react'
import { useOnScreen } from '@/lib/motion'

/** A recording of the real terminal from `public/screens`, without sound. It
 * plays while it is on screen and `playing` is true, and goes back to its first
 * frame when it leaves, so nobody arrives halfway through. Nothing is downloaded before that but the picture. */
export function Clip({
  name,
  label,
  playing,
  className,
  onTime,
  onRefused,
}: {
  /** `trading-wide`: a .webm, an .mp4 for Safari, and a .webp to start from. */
  name: string
  /** What can be seen in it, for people who cannot. */
  label: string
  playing: boolean
  className?: string
  /** The second it is at, on every frame while it plays. */
  onTime?: (seconds: number) => void
  /** It does not play here: a phone that saves power, or no film arrived. */
  onRefused?: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const visible = useOnScreen(video)
  const tell = useRef({ onTime, onRefused })
  tell.current = { onTime, onRefused }

  useEffect(() => {
    const element = video.current
    if (!element) return
    if (!playing || !visible) {
      element.pause()
      if (!visible && element.currentTime > 0) {
        element.currentTime = 0
        tell.current.onTime?.(0)
      }
      return
    }
    // Refused on a phone that saves power: the picture stays.
    element.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'NotAllowedError')
        tell.current.onRefused?.()
    })
    // Each source that fails says so on itself, and only after the last one
    // does the film know that there is none.
    let wait: ReturnType<typeof setTimeout>
    const failed = () => {
      wait = setTimeout(() => {
        if (element.networkState === HTMLMediaElement.NETWORK_NO_SOURCE)
          tell.current.onRefused?.()
      }, 100)
    }
    element.addEventListener('error', failed, true)
    let frame = 0
    const step = () => {
      tell.current.onTime?.(element.currentTime)
      frame = requestAnimationFrame(step)
    }
    if (tell.current.onTime) step()
    return () => {
      element.removeEventListener('error', failed, true)
      clearTimeout(wait)
      cancelAnimationFrame(frame)
    }
  }, [playing, visible])

  return (
    <video
      ref={video}
      className={className}
      poster={`/screens/${name}.webp`}
      preload="none"
      muted
      loop
      playsInline
      aria-label={label}
      draggable={false}
    >
      <source
        src={`/screens/${name}.webm`}
        type='video/webm; codecs="av01.0.08M.08"'
      />
      <source src={`/screens/${name}.mp4`} type="video/mp4" />
    </video>
  )
}
