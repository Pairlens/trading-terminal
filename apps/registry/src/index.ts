// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { initCommunityCatalog } from './community'
import { handleRequest } from './router'
import { initSignatures } from './signing'

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

const PORT = Number(process.env.PORT ?? process.env.REGISTRY_PORT ?? 3005)

// Bind the server FIRST so /health is live immediately — the health check must
// never be gated behind startup work. Artifact signing then runs in the
// background: withSignature() serves entries unsigned until it completes, and
// any signing failure is logged rather than taking the whole process down
// (previously a stall in initSignatures() left the port unbound and failed the
// deploy healthcheck with zero output).
Bun.serve({
  port: PORT,
  fetch: handleRequest,
})

console.info(`[registry] listening on http://localhost:${PORT}`)

// Community plugins are validated + built from source first, then signing
// covers the freshly-built bytes (community entries are absent from the
// catalog, and everything is served unsigned, until each step completes).
void initCommunityCatalog()
  .catch((err) => {
    console.error(
      '[registry] initCommunityCatalog failed:',
      err instanceof Error ? err.message : err,
    )
  })
  .then(() => initSignatures())
  .catch((err) => {
    console.error(
      '[registry] initSignatures failed:',
      err instanceof Error ? err.message : err,
    )
  })
