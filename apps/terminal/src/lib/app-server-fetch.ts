// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The `fetch` under every request to the App Server: `authFetch`, the sync
 * coordinator and the better-auth client all go through it.
 *
 * It says which version is asking, and it is where the answer "too old" is
 * heard, so no caller has to know about mandatory updates. The response is
 * handed on untouched.
 *
 * Imports nothing from `api.ts` or `auth-client.ts`: both import this.
 */
import {
  CLIENT_VERSION_HEADER,
  UPDATE_REQUIRED,
  clientVersionHeader,
} from '@pairlens/shared/client-version'
import type {
  ClientSurface,
  UpdateRequiredBody,
} from '@pairlens/shared/client-version'

import { BUILD_VERSION } from '@/lib/app-version'
import { isStandalone } from '@/lib/platform'
import { setRequiredVersion } from '@/stores/update-store'

/** A checkout is updated with git, so the App Server never refuses `dev`. */
export function clientSurface(dev: boolean, desktop: boolean): ClientSurface {
  if (dev) return 'dev'
  return desktop ? 'desktop' : 'web'
}

export const CLIENT_SURFACE = clientSurface(import.meta.env.DEV, isStandalone)

/**
 * Only what is about an account carries the version. A signed-out read of
 * public data is never refused, and the header would cost it a preflight.
 */
function concernsAccount(headers: Headers, method: string): boolean {
  return headers.has('Authorization') || !/^(GET|HEAD)$/i.test(method)
}

export async function appServerFetch(
  input: string | URL | Request,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers)
  if (concernsAccount(headers, init.method ?? 'GET')) {
    headers.set(
      CLIENT_VERSION_HEADER,
      clientVersionHeader(CLIENT_SURFACE, BUILD_VERSION),
    )
  }
  const response = await fetch(input, { ...init, headers })
  if (response.status === 426) await hearRefusal(response.clone())
  return response
}

async function hearRefusal(response: Response): Promise<void> {
  const body = (await response
    .json()
    .catch(() => null)) as Partial<UpdateRequiredBody> | null
  if (body?.code !== UPDATE_REQUIRED) return
  if (typeof body.minVersion === 'string') setRequiredVersion(body.minVersion)
}
