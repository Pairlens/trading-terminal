# Pairlens Plugin Registry

A small, read-only HTTP server that distributes Pairlens plugins. This is the same code that runs the official registry at `https://registry.pairlens.finance` — and you are welcome to run your own.

## Design: the registry is not trusted

The security model deliberately places **zero trust in the registry itself**:

- **Terminals only install signed plugins.** Every downloadable module carries a detached Ed25519 signature, and the terminal verifies it against publisher public keys **pinned in the app** (`packages/shared/src/publisher-keys.ts`). A compromised — or malicious — registry cannot mint a key the terminal trusts.
- **Read-only by design.** There is no publish/upload endpoint and no database. The catalog is compiled into the binary from `src/catalog.ts`; module files are static assets, and every signature is checked against the actual bytes served, so the catalog can never drift from what's on disk.
- **The official key is not on the server.** Official modules are signed by the `Sign official plugins` GitHub workflow when a change to one lands on `main`, and the signatures are committed to `signatures/official.json`. The workflow reads the key from a GitHub environment only `main` can use and installs no packages next to it. At startup the registry verifies each committed signature against the pinned key and the bytes on disk before serving it. Self-hosted registries can still sign at startup with their own key (below).
- **Community plugins are source-in-repo.** Third parties publish by PR-ing source into `community/` (see [community/README.md](./community/README.md)). At startup the registry validates, **builds the source itself**, and signs the result with a separate community key. Terminals pin that key as a distinct tier and run anything it signs permanently sandboxed (no full-trust grant, no trading capabilities). Community plugins can bring panes, as remote panels the terminal draws from its own components.
- **Building community source cannot run it.** `bun build` would run a macro from the source it bundles, with the registry's signing keys in reach, and copy any file it can read into the output. So the source is parsed with the TypeScript compiler and checked before it is built (no import attributes, no `require` or `module`, no value imports from outside the submission folder other than `@pairlens/plugin-ui`, no `package.json` or symlinks), the build runs in a child process with an empty environment and macros off, and the single output module is scanned for leftover imports before it is signed. See `src/community-policy.ts`.
- **Downloads need no account.** Modules are public, signed bytes, and the terminal works without signing in, so the download endpoints take no credentials: each client IP (an IPv6 client's whole /64) gets `REGISTRY_RATE_LIMIT` downloads a minute. The terminal sends no token with a download either, which matters most for manual installs from an arbitrary URL.
- **Sandboxed at install.** Independently of the registry, non-bootstrap plugins run in a worker sandbox with a network allowlist; full trust is an explicit user grant.

The committed key in `keys/dev-publisher.key` is the **development** publisher key. It is intentionally public: it lets any local registry sign its catalog during development. Production terminal builds never trust it (`import.meta.env.DEV` gate) — production publishers are pinned via `OFFICIAL_PUBLISHER_KEYS`.

## How the whole process works

```mermaid
sequenceDiagram
    autonumber
    actor Pub as Publisher
    participant Reg as Registry (this server)
    participant Term as Terminal
    actor User as User

    rect rgb(240, 240, 240)
    Note over Pub,Reg: Publish time
    Pub->>Pub: Generate Ed25519 keypair
    Pub->>User: Public key + fingerprint (shared out-of-band)
    Pub->>Reg: Module bundle → static/modules/ + catalog entry
    Pub->>Pub: Sign the module bytes<br/>(pluginId + version + SHA-256 hashes),<br/>in CI or with REGISTRY_SIGNING_KEY at startup
    end

    rect rgb(240, 240, 240)
    Note over Reg: Startup
    Reg->>Reg: Check each signature against the ACTUAL<br/>module bytes on disk before serving it
    end

    rect rgb(240, 240, 240)
    Note over Term,User: Trust (once per device)
    User->>Term: Settings → Plugins: add publisher key<br/>(consent dialog shows fingerprint)
    Note over Term: Official Pairlens keys are pinned in the build<br/>and can never be overridden
    end

    rect rgb(240, 240, 240)
    Note over Reg,User: Install
    Term->>Reg: GET /api/plugins (public)
    Reg-->>Term: Catalog + signature + publisherKeyId + moduleHash
    User->>Term: Install plugin
    Term->>Reg: GET /api/plugins/:id/module (no credentials)
    Reg-->>Term: Module bytes
    Term->>Term: Verify Ed25519 signature against the<br/>PINNED key for publisherKeyId
    alt Signature valid
        Term->>Term: Install → run in worker sandbox<br/>(network allowlist — full trust is an explicit grant)
    else Invalid / unknown key / unsigned
        Term->>Term: REFUSE install
    end
    end

    Note over Term: Cached modules are re-verified on every load —<br/>a tampered cache is evicted, fail closed
```

The load-bearing property: **the registry never decides what is trusted**. It only stores and serves bytes plus a signature it cannot forge for any key the terminal actually pins. Compromising the registry lets an attacker serve garbage — which terminals refuse — not malicious code that installs.

## API

| Endpoint                        | Limit  | Description                                    |
| ------------------------------- | ------ | ---------------------------------------------- |
| `GET /health`                   | none   | Liveness (binds before any startup work)       |
| `GET /api/plugins`              | none   | Catalog listing (`?category=<slug>`)           |
| `GET /api/plugins/featured`     | none   | Featured entries                               |
| `GET /api/plugins/:id`          | none   | Plugin detail (with signature fields)          |
| `GET /api/plugins/:id/versions` | none   | Version history                                |
| `GET /api/categories`           | none   | Category metadata                              |
| `GET /api/entitlement-tiers`    | none   | Entitlement tiers                              |
| `GET /api/plugins/:id/module`   | per IP | Download the plugin module (302 or local file) |
| `GET /static/modules/:file.js`  | per IP | Locally-served module artifacts                |

The API is read-only. Every route also answers `HEAD` and the CORS preflight (`OPTIONS`); any other method gets `405 Method Not Allowed` with an `Allow` header, on every path.

## Running your own registry

Self-hosting is supported and encouraged — for a company distributing internal plugins, a community mirror, or local development.

### 1. Run the server

```bash
bun run dev:registry          # from the repo root (worktree-derived port, default 3005)
# or standalone:
bun apps/registry/src/index.ts
```

There is no build step — the registry runs straight from TypeScript source on [Bun](https://bun.sh) ≥ 1.3. In production:

```bash
git clone https://github.com/Pairlens/trading-terminal.git && cd trading-terminal
bun install --ignore-scripts          # skips dev-only postinstall helpers
PORT=3005 REGISTRY_SIGNING_KEY=... bun apps/registry/src/index.ts
```

Any Bun-capable host works (the official instance runs on Railway); put it behind your TLS proxy of choice. `/health` binds before any startup work and stays unauthenticated — point your load-balancer checks at it. Signing happens in the background after boot; entries are served unsigned (and refused by terminals) only until it completes.

### 2. Generate your publisher keypair

```bash
bun -e "
import { generatePublisherKeypair } from './packages/shared/src/plugin-signing.ts'
const kp = await generatePublisherKeypair()
console.log('public (pin this in terminals):', kp.publicKeyB64)
console.log('private (REGISTRY_SIGNING_KEY): ', kp.privateKeyPkcs8B64)
"
```

Set `REGISTRY_SIGNING_KEY` and a stable `REGISTRY_SIGNING_KEY_ID` (e.g. `acme-plugins-2026`) in the registry's environment. Keep the private key out of git. At startup the registry signs every locally-served module with it. The official registry does it the other way round: `.github/workflows/sign-official-plugins.yml` signs its modules in CI and commits the signatures, so its key is never on the server. A committed signature that verifies against a pinned key and the bytes on disk always wins over signing at startup.

### 3. Add your plugins

Edit `src/catalog.ts` (entries reference manifests plus an optional `moduleUrl`) and drop module bundles into `static/modules/`. Modules are signed from the actual bytes on disk, so the catalog can never advertise a hash it doesn't serve.

### 4. Point terminals at it

- **Registry URL** is a runtime setting: **Settings → Plugins → Plugin registry** lets each user switch from the official registry to a custom URL (with an explicit acknowledgment). `VITE_REGISTRY_URL` sets the default at build time.
- **Publisher key trust** is granted per device. Users add your public key at runtime under **Settings → Plugins → Trusted publisher keys** — the flow shows the key's fingerprint and a consent warning, so share the fingerprint out-of-band. Built-in Pairlens keys can never be overridden, and runtime keys are deliberately local-only (they never sync with the user's account). For fleet deployments you can instead bake the key into your own terminal build with `VITE_EXTRA_PUBLISHER_KEYS="acme-plugins-2026:<base64 public key>"`.
- **Desktop egress**: the desktop app enforces a CSP `connect-src` allowlist (localhost and `*.pairlens.finance` are included, so local registries work out of the box). For a remote custom registry, the settings UI offers a one-click network-access grant for its host (persisted, applied after reload). Baking the host into `apps/desktop/src-tauri/src/csp.rs` remains an option for custom desktop distributions. Browser/dev builds have no such restriction.

### Environment variables

| Variable                            | Purpose                                                                                                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT` / `REGISTRY_PORT`            | HTTP port (default 3005)                                                                                                                                                                    |
| `REGISTRY_SIGNING_KEY`              | base64 PKCS#8 Ed25519 private key used to sign locally-served modules                                                                                                                       |
| `REGISTRY_SIGNING_KEY_FILE`         | Path to a file containing the above (falls back to the committed dev key)                                                                                                                   |
| `REGISTRY_SIGNING_KEY_ID`           | Key id served as `publisherKeyId` (must match a key pinned in the terminal)                                                                                                                 |
| `REGISTRY_COMMUNITY_SIGNING_KEY`    | Private key for community-tier entries (same format; falls back via `REGISTRY_COMMUNITY_SIGNING_KEY_FILE` to the committed dev community key)                                               |
| `REGISTRY_COMMUNITY_SIGNING_KEY_ID` | Key id for community signatures (production: `pairlens-community-2026`)                                                                                                                     |
| `REGISTRY_RATE_LIMIT`               | Module downloads per client IP per minute (default 120)                                                                                                                                     |
| `TRUSTED_EDGE`                      | `cloudflare` when the registry sits behind Cloudflare's proxy: the per-IP limit keys on `CF-Connecting-IP`, read only from Cloudflare's own ranges. Unset = the first `X-Forwarded-For` hop |

Without a signing key, locally-served plugins are served **unsigned** and terminals will refuse to install them — the failure mode is always "no install", never "unsigned install".
