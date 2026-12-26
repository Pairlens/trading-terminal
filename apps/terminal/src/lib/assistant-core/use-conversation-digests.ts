// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'

import { digestConversation } from './conversation-digest'
import type { ConversationDigest } from './conversation-digest'
import type { AssistantConversationMeta } from '@/stores/assistant-conversations-store'
import { useAssistantConversationsStore } from '@/stores/assistant-conversations-store'

const cache = new Map<string, { stamp: string; digest: ConversationDigest }>()

/** A few threads per frame: fifty of them can be megabytes of JSON. */
const PER_FRAME = 6

/**
 * What each conversation was about, filled in as it is read. The first frames
 * of the list already have every title, which is what a person looks for.
 */
export function useConversationDigests(
  conversations: ReadonlyArray<AssistantConversationMeta>,
): ReadonlyMap<string, ConversationDigest> {
  const [digests, setDigests] = useState<
    ReadonlyMap<string, ConversationDigest>
  >(() => new Map())

  useEffect(() => {
    let frame = 0
    const found = new Map<string, ConversationDigest>()
    const queue = [...conversations]
    const step = () => {
      const { messagesOf } = useAssistantConversationsStore.getState()
      for (const meta of queue.splice(0, PER_FRAME)) {
        const stamp = `${meta.updatedAt}:${meta.messageCount}`
        const known = cache.get(meta.id)
        const digest =
          known?.stamp === stamp
            ? known.digest
            : digestConversation(messagesOf(meta.id))
        cache.set(meta.id, { stamp, digest })
        found.set(meta.id, digest)
      }
      setDigests(new Map(found))
      if (queue.length > 0) frame = requestAnimationFrame(step)
    }
    step()
    return () => cancelAnimationFrame(frame)
  }, [conversations])

  return digests
}
