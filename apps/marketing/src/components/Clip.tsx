// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useRef } from 'react'
import { useOnScreen } from '@/lib/motion'

/** A recording of the real terminal from `public/screens`, without sound. It
 * plays while it is on screen and `playing` is true, and shows its first frame
 * the rest of the time. Nothing is downloaded before that but the picture. */
export function Clip({
  name,
  label,
  playing,
  className,
}: {
  /** `trading-wide`: a .webm, an .mp4 for Safari, and a .webp to start from. */
  name: string
  /** What can be seen in it, for people who cannot. */
  label: string
  playing: boolean
  className?: string
}) {
  const video = useRef<HTMLVideoElement>(null)
  const visible = useOnScreen(video, 0.3)

  useEffect(() => {
    const element = video.current
    if (!element) return
    if (!playing || !visible) return element.pause()
    // Refused on a phone that saves power: the picture stays.
    element.play().catch(() => {})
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
