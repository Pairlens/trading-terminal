// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a reader can do to a desk somebody shared: keep it as a favourite, or
 * take it back out of the store when it is their own. Both go to the store the
 * desk came from.
 */
import { useCallback, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import type { WorkspaceStoreRegistry } from '@/lib/workspace-store/provider'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'
import { ABOUT, toast } from '@/lib/messages'
import { queryKeys } from '@/lib/api'

export function useSharedDesks(registry: WorkspaceStoreRegistry) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()

  const remove = useMutation({
    mutationFn: (template: WorkspaceTemplate) => {
      const provider = registry.providerFor(template)
      if (!provider?.delete || !template.community) {
        throw new Error('This template cannot be removed')
      }
      return provider.delete(template.community.submissionId)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.workspaceStore(),
      })
      toast.success(t('workspaceStore.share.removed'), ABOUT.workspaceStore)
    },
    onError: (e) => {
      toast.error(t('workspaceStore.share.removeError'), {
        description: e.message,
      })
    },
  })

  // Toggle a favourite via the owning provider, with an optimistic list patch.
  // Toggles are serialized per template (the control disables while pending) so
  // rapid double-clicks can't desync the request direction from the UI.
  const [pendingFavs, setPendingFavs] = useState<ReadonlySet<string>>(new Set())
  const favoriteMutation = useMutation({
    mutationFn: (template: WorkspaceTemplate) => {
      const provider = registry.providerFor(template)
      if (!provider?.favorite || !template.community) {
        throw new Error(t('workspaceStore.share.favError'))
      }
      return provider.favorite(
        template.community.submissionId,
        !template.community.faved,
      )
    },
    onMutate: async (template) => {
      setPendingFavs((prev) => new Set(prev).add(template.id))
      const key = queryKeys.workspaceStore()
      // Cancel in-flight refetches so they can't clobber the optimistic patch.
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueriesData<Array<WorkspaceTemplate>>({
        queryKey: key,
      })
      queryClient.setQueriesData<Array<WorkspaceTemplate>>(
        { queryKey: key },
        (list) =>
          (list ?? []).map((tpl) =>
            tpl.id === template.id && tpl.community
              ? {
                  ...tpl,
                  community: {
                    ...tpl.community,
                    faved: !tpl.community.faved,
                    favorites: Math.max(
                      0,
                      tpl.community.favorites + (tpl.community.faved ? -1 : 1),
                    ),
                  },
                }
              : tpl,
          ),
      )
      return { previous }
    },
    onError: (_e, _template, context) => {
      // Restore the exact pre-toggle snapshot.
      for (const [key, data] of context?.previous ?? []) {
        queryClient.setQueryData(key, data)
      }
    },
    onSuccess: (result, template) => {
      // Reconcile with the server's authoritative counts.
      queryClient.setQueriesData<Array<WorkspaceTemplate>>(
        { queryKey: queryKeys.workspaceStore() },
        (list) =>
          (list ?? []).map((tpl) =>
            tpl.id === template.id && tpl.community
              ? {
                  ...tpl,
                  community: {
                    ...tpl.community,
                    faved: result.faved,
                    favorites: result.favorites,
                  },
                }
              : tpl,
          ),
      )
    },
    onSettled: (_r, _e, template) => {
      setPendingFavs((prev) => {
        const next = new Set(prev)
        next.delete(template.id)
        return next
      })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.workspaceStore(),
      })
    },
  })

  const toggleFavorite = useCallback(
    (template: WorkspaceTemplate) => {
      if (pendingFavs.has(template.id)) return
      favoriteMutation.mutate(template)
    },
    [favoriteMutation, pendingFavs],
  )

  return {
    remove,
    toggleFavorite,
    favoritePending: pendingFavs,
  }
}
