// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Key, Keys } from '@pairlens/design-system'
import { useRef } from 'react'
import type { ReactNode } from 'react'
import { Clip } from '@/components/Clip'
import { PauseToggle } from '@/components/PauseToggle'
import { useAutoplay } from '@/lib/motion'

/** The two keys that find a market. Pressing them on the page plays the clip
 * from the start. What the page passes in stands next to the keys. */
export default function SearchClip({ children }: { children: ReactNode }) {
  const [playing, setPlaying] = useAutoplay()
  const root = useRef<HTMLDivElement>(null)
  const restart = () => {
    const video = root.current?.querySelector('video')
    if (video) video.currentTime = 0
    setPlaying(true)
  }
  return (
    <div ref={root}>
      <div className="docs-keys">
        <Keys>
          <Key aria-label="Command, plays the clip" onClick={restart}>
            ⌘
          </Key>
          <Key aria-label="K, plays the clip" onClick={restart}>
            K
          </Key>
        </Keys>
        {children}
        <PauseToggle
          playing={playing}
          onChange={setPlaying}
          thing="the clip"
          size="small"
        />
      </div>
      <div className="docs-screen">
        <Clip
          name="omnisearch-wide"
          label="A clip of the terminal: the search opens, someone types a pair, and the chart switches to Bitcoin"
          playing={playing}
        />
      </div>
    </div>
  )
}
