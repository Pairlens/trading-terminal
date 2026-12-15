// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Locks the ways a worker can turn a string into running code, before an
 * untrusted module is imported.
 *
 * Why it exists: the network guard confines `fetch` and sockets, but code
 * that can evaluate strings can run whatever it downloads from an allowed
 * host, and a hosted web terminal has no document CSP to stop it. A
 * community plugin's bytes are built by the registry from reviewed source;
 * this keeps those bytes the only code it runs.
 *
 * What it closes:
 * - `eval` (direct and indirect: a call through any binding that is not the
 *   intrinsic eval is an ordinary call, which lands on the stub).
 * - The four function constructors (`Function`, and the async, generator and
 *   async-generator ones reached through `.constructor`). Every route to them
 *   goes through a prototype's `constructor` property or the `Function`
 *   global, and all of those are replaced with non-configurable stubs.
 * - `setTimeout` / `setInterval` with a string body.
 * - `URL.createObjectURL`, so fetched text cannot become an importable blob.
 *   The loader keeps its own captured copy for the plugin module itself.
 *
 * What it does not close, and what covers it instead: a literal `import()`
 * or `import ... from` in the module text. The registry rejects any community
 * bundle that contains one (es-module-lexer, in `apps/registry/src/community.ts`),
 * and with the string evaluators gone there is no way to write one at run time.
 */

const LOCKED_MESSAGE = 'is not available to Pairlens plugins'

function deny(name: string): () => never {
  return function denied(): never {
    throw new EvalError(`${name} ${LOCKED_MESSAGE}`)
  }
}

function pin(target: object, key: PropertyKey, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    writable: false,
    configurable: false,
    enumerable: false,
  })
}

type TimerFn = (
  handler: unknown,
  timeout?: number,
  ...args: Array<unknown>
) => number

function guardTimer(scope: Record<string, unknown>, name: string): void {
  const original = scope[name] as TimerFn | undefined
  if (typeof original !== 'function') return
  const bound = original.bind(scope)
  pin(
    scope,
    name,
    (handler: unknown, timeout?: number, ...args: Array<unknown>) => {
      if (typeof handler !== 'function') {
        throw new EvalError(`${name} with a string ${LOCKED_MESSAGE}`)
      }
      return bound(handler, timeout, ...args)
    },
  )
}

export type CodeLockHandles = {
  /** The real `URL.createObjectURL`, for the loader's own module import. */
  createObjectURL: (blob: Blob) => string
}

/**
 * Install the locks on `scope` (the worker global). Call once, before any
 * untrusted code runs. Returns the handles the loader still needs.
 */
export function lockCodeLoading(scope: typeof globalThis): CodeLockHandles {
  const g = scope as unknown as Record<string, unknown>
  const createObjectURL = URL.createObjectURL.bind(URL)

  pin(scope, 'eval', deny('eval'))

  const functionStub = deny('Function')
  const constructors: Array<{ prototype: object }> = [
    Function,
    Object.getPrototypeOf(async function () {}).constructor as {
      prototype: object
    },
    Object.getPrototypeOf(function* () {}).constructor as {
      prototype: object
    },
    Object.getPrototypeOf(async function* () {}).constructor as {
      prototype: object
    },
  ]
  for (const ctor of constructors) {
    pin(ctor.prototype, 'constructor', functionStub)
  }
  pin(scope, 'Function', functionStub)

  guardTimer(g, 'setTimeout')
  guardTimer(g, 'setInterval')

  pin(URL, 'createObjectURL', deny('URL.createObjectURL'))

  return { createObjectURL }
}

/**
 * Probe the locks from inside the worker. True only when every string
 * evaluator now throws; the worker reports it so the host can refuse to
 * mount a hardened plugin's UI on a runtime where a lock did not take.
 */
export function verifyCodeLock(scope: typeof globalThis): boolean {
  const attempts: Array<() => unknown> = [
    () => (scope as unknown as { eval: (s: string) => unknown }).eval('1'),
    () => (0, eval)('1'),
    () => new Function('return 1')(),
    () =>
      (
        Object.getPrototypeOf(async function () {}).constructor as (
          s: string,
        ) => unknown
      )('return 1'),
    () => (() => {}).constructor('return 1'),
    () => URL.createObjectURL(new Blob(['1'])),
    () => (scope.setTimeout as unknown as (s: string) => number)('void 0'),
  ]
  for (const attempt of attempts) {
    try {
      attempt()
      return false
    } catch {
      // expected
    }
  }
  return true
}
