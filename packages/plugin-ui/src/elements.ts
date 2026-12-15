// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Worker side: one Remote DOM custom element per entry in the schema. Each
 * element syncs exactly the props the schema lists, as remote properties, so
 * whatever Preact sets on it reaches the host as a property update. Anything
 * else set on the element stays in the worker.
 */
import { RemoteElement, RemoteRootElement } from '@remote-dom/core/elements'

import { REMOTE_ELEMENTS } from './schema'

/** The root each mounted panel renders into. Never reaches the host. */
export const ROOT_ELEMENT = 'pl-root'

let defined = false

export function defineRemoteElements(): void {
  if (defined) return
  defined = true
  for (const [name, spec] of Object.entries(REMOTE_ELEMENTS)) {
    if (customElements.get(name)) continue
    const props = Object.keys(spec.props)
    customElements.define(
      name,
      class extends RemoteElement {
        static get remoteProperties() {
          return props
        }
      },
    )
  }
  if (!customElements.get(ROOT_ELEMENT)) {
    customElements.define(ROOT_ELEMENT, RemoteRootElement)
  }
}
