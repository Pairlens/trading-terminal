// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the first-party steps look like on the canvas: one chunk for the order
 * plans, one for the notification flows. See `lazyChunkParts` for why all the
 * steps of a kind share theirs.
 */
import { lazyChunkParts } from '@/lib/lazy-chunk'

export const workflowStep = lazyChunkParts(
  () => import('@/components/workflows/workflow-steps'),
)

export const notificationStep = lazyChunkParts(
  () => import('@/components/notifications/notification-steps'),
)
