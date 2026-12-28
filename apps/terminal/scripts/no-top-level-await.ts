// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// No file of the build may stop half way through and wait.
//
// Safari's engine (iPhones, and the desktop app on a Mac and on Linux) loses
// count after an `await` outside a function: when two files that load after it
// are asked for at the same moment and share a third, the second one is handed
// over before the third has run, and everything it exports is `undefined`. On a
// phone that was "This screen hit an error" where Discover should be, and the
// Linux app never left its splash. It showed in WebKitGTK 2.52 and in neither
// Chromium nor the WebKit that comes with Playwright, so no browser test sees
// it. That is why the build reads its own files instead.
import { readFileSync, readdirSync } from 'node:fs'
import ts from 'typescript'

/** What the code waits for before it is done, a few words of each. */
export function topLevelAwaits(code: string): Array<string> {
  if (!code.includes('await')) return []
  const found: Array<string> = []
  const file = ts.createSourceFile(
    'chunk.js',
    code,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.JS,
  )
  const walk = (node: ts.Node): void => {
    // Whatever a function waits for is its own business.
    if (ts.isFunctionLike(node)) return
    if (
      ts.isAwaitExpression(node) ||
      (ts.isForOfStatement(node) && node.awaitModifier)
    ) {
      found.push(code.slice(node.pos, Math.min(node.end, node.pos + 80)).trim())
    }
    ts.forEachChild(node, walk)
  }
  walk(file)
  return found
}

/** Fails the build, and says which file waits for what. */
export function refuseTopLevelAwait(dir: URL): void {
  const waiting = readdirSync(dir)
    .filter((name) => name.endsWith('.js'))
    .flatMap((name) =>
      topLevelAwaits(readFileSync(new URL(name, dir), 'utf8')).map(
        (what) => `  ${name}: ${what}`,
      ),
    )
  if (waiting.length === 0) return
  throw new Error(
    `[shell] an await outside a function breaks the phone in Safari's engine, see scripts/no-top-level-await.ts:\n${waiting.join('\n')}`,
  )
}
