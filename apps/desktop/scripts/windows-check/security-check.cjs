// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
'use strict'

/**
 * Drives the desktop app's "Security check" window on Windows (WebView2).
 *
 * Run by .github/workflows/windows-desktop-check.yml against a check build of
 * Pairlens.exe whose WebView2 arguments carry --remote-debugging-port=9222
 * (see drive.ps1). From the main window it invokes the same `security_check`
 * command the sign-in form does (`lib/sign-in-check/remote-check.ts`), then
 * watches the native window (apps/desktop/src-tauri/src/security_check.rs)
 * open on the production bridge page and close again.
 *
 * Two phases:
 *
 * 1. The real site key, with nothing attached to the check window. Turnstile
 *    notices a debugger on its own page and then never finishes verifying, so
 *    this phase starts the check over a bare CDP socket to the main page,
 *    closes that socket, and watches the window from outside (window list and
 *    screenshots). It records what Turnstile does for a Windows runner on a
 *    datacenter IP; whether that is a pass or a click is Cloudflare's call, so
 *    only a window that fails to open or close fails the run. Only the token's
 *    length is kept.
 * 2. Cloudflare's documented test site keys, with Playwright attached: one
 *    always passes, one always fails, one always asks for a click. The click
 *    is never made: that window is closed the way a user closes it, with
 *    WM_CLOSE.
 *
 * Nothing here sends a sign-in code.
 */

const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
// The `ws` client sends no Origin header, which a CDP endpoint would refuse.
const WebSocket = require(process.env.WS_MODULE || 'ws')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const OUT = path.resolve(process.env.OUT_DIR || 'security-check-out')
const CDP_URL = process.env.CDP_URL || 'http://127.0.0.1:9222'
const WIN = path.join(__dirname, 'win.ps1')
const PROCESS_NAME = 'Pairlens'
const WINDOW_TITLE = 'Security check'

// https://developers.cloudflare.com/turnstile/troubleshooting/testing/
const TEST_PASSES = '1x00000000000000000000AA'
const TEST_FAILS = '2x00000000000000000000AB'
const TEST_INTERACTIVE = '3x00000000000000000000FF'
const TEST_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX'
// The production widget (lib/sign-in-check/config.ts PAIRLENS_CLOUD_SITE_KEY).
const REAL_SITE_KEY = '0x4AAAAAAG5XQdFrCUurS7Rt'

fs.mkdirSync(OUT, { recursive: true })

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function log(...parts) {
  console.log(`[security-check ${new Date().toISOString()}]`, ...parts)
}

function ps(action, arg) {
  return execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', WIN, action, arg],
    { encoding: 'utf8' },
  ).trim()
}

function screenshot(name) {
  try {
    ps('screenshot', path.join(OUT, `${name}.png`))
  } catch (error) {
    log('screenshot failed', String(error))
  }
}

function appWindows() {
  try {
    return JSON.parse(ps('windows', PROCESS_NAME) || '[]')
  } catch (error) {
    return [{ error: String(error) }]
  }
}

function postClose() {
  return Number(ps('close', WINDOW_TITLE))
}

function securityWindowOpen() {
  return appWindows().some(
    (window) => window.title === WINDOW_TITLE && window.visible,
  )
}

/** The main window's CDP target, once its page can invoke commands. */
async function rawMainTarget() {
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${CDP_URL}/json/list`)
      const targets = await response.json()
      for (const target of targets) {
        if (target.type !== 'page') continue
        if (!/^https?:\/\/tauri\.localhost\//.test(target.url)) continue
        if (target.url.includes('splashscreen')) continue
        const ready = await rawEvaluate(
          target.webSocketDebuggerUrl,
          "typeof window.__TAURI_INTERNALS__?.invoke === 'function'",
        ).catch(() => false)
        if (ready) return target
      }
    } catch {
      // Not up yet.
    }
    await sleep(500)
  }
  throw new Error('main window never came up')
}

/**
 * One Runtime.evaluate over its own socket, closed straight after. No domain
 * is enabled, and no other target is touched.
 */
function rawEvaluate(webSocketUrl, expression) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(webSocketUrl)
    const timer = setTimeout(() => {
      socket.close()
      reject(new Error('CDP evaluate timed out'))
    }, 10_000)
    socket.onerror = () => {
      clearTimeout(timer)
      reject(new Error('CDP socket error'))
    }
    socket.onopen = () =>
      socket.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression, returnByValue: true },
        }),
      )
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data))
      if (message.id !== 1) return
      clearTimeout(timer)
      socket.close()
      resolve(message.result?.result?.value)
    }
  })
}

/** Phase 1: the real site key, with no client attached to the check window. */
async function runUnattachedRealKey() {
  const record = { name: '0-real-site-key-unattached', siteKey: REAL_SITE_KEY }
  log(`case ${record.name}: start`)
  const main = await rawMainTarget()
  await rawEvaluate(
    main.webSocketDebuggerUrl,
    `window.__pairlensCheck = null;
     window.__TAURI_INTERNALS__
       .invoke('security_check', {
         siteKey: ${JSON.stringify(REAL_SITE_KEY)},
         theme: 'dark',
         language: 'en',
         title: 'Security check',
       })
       .then(
         (token) => { window.__pairlensCheck = { passed: true, tokenLength: token.length } },
         (error) => { window.__pairlensCheck = { error: String(error) } },
       );
     'started'`,
  )
  const started = Date.now()
  let openedMs = null
  let closedMs = null
  const shotsAt = [3_000, 10_000, 30_000, 55_000]
  while (Date.now() - started < 60_000) {
    const open = securityWindowOpen()
    if (open && openedMs === null) openedMs = Date.now() - started
    if (!open && openedMs !== null) {
      closedMs = Date.now() - started
      break
    }
    if (shotsAt.length && Date.now() - started >= shotsAt[0]) {
      screenshot(`${record.name}-${Math.round(shotsAt.shift() / 1000)}s`)
    }
    await sleep(500)
  }
  if (closedMs === null && openedMs !== null) {
    record.closedWithWmClose = postClose()
    const deadline = Date.now() + 15_000
    while (securityWindowOpen() && Date.now() < deadline) await sleep(250)
    closedMs = securityWindowOpen() ? null : Date.now() - started
  }
  await sleep(1000)
  record.windowOpenedMs = openedMs
  record.windowClosedMs = closedMs
  record.result = JSON.parse(
    (await rawEvaluate(
      main.webSocketDebuggerUrl,
      'JSON.stringify(window.__pairlensCheck)',
    )) ?? 'null',
  )
  record.turnstile = record.result?.passed
    ? 'passed without a click'
    : record.closedWithWmClose
      ? 'still verifying or asking for a click after 60 s'
      : `ended with ${record.result?.error ?? 'no answer'}`
  record.pass =
    openedMs !== null &&
    closedMs !== null &&
    (record.result?.passed === true ||
      ['closed', 'failed', 'timeout'].includes(record.result?.error))
  log(`case ${record.name}:`, record.turnstile, record.pass ? 'PASS' : 'FAIL')
  return record
}

async function connect() {
  const deadline = Date.now() + 90_000
  let last = null
  while (Date.now() < deadline) {
    try {
      return await chromium.connectOverCDP(CDP_URL)
    } catch (error) {
      last = error
      await sleep(1000)
    }
  }
  throw new Error(`no CDP endpoint at ${CDP_URL}: ${last}`)
}

function allPages(browser) {
  return browser.contexts().flatMap((context) => context.pages())
}

function findCheckPage(browser) {
  return allPages(browser).find((page) => {
    try {
      return new URL(page.url()).pathname === '/turnstile.html'
    } catch {
      return false
    }
  })
}

async function findMainPage(browser) {
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    for (const page of allPages(browser)) {
      const url = page.url()
      if (!/^https?:\/\/tauri\.localhost\//.test(url)) continue
      if (url.includes('splashscreen')) continue
      const ready = await page
        .evaluate(
          () => typeof window.__TAURI_INTERNALS__?.invoke === 'function',
        )
        .catch(() => false)
      if (ready) return page
    }
    await sleep(500)
  }
  throw new Error(
    `main window never came up; pages: ${allPages(browser)
      .map((page) => page.url())
      .join(', ')}`,
  )
}

/** Frame origins and paths only: Turnstile's query strings are noise. */
function frameSummary(page) {
  return page.frames().map((frame) => {
    try {
      const url = new URL(frame.url())
      return `${url.origin}${url.pathname}`
    } catch {
      return frame.url()
    }
  })
}

function invokeCheck(main, siteKey, theme, language) {
  return main.evaluate(
    ([key, checkTheme, checkLanguage]) =>
      window.__TAURI_INTERNALS__
        .invoke('security_check', {
          siteKey: key,
          theme: checkTheme,
          language: checkLanguage,
          title: 'Security check',
        })
        .then(
          (token) => ({ token }),
          (error) => ({ error: String(error) }),
        ),
    [siteKey, theme, language],
  )
}

/**
 * One check, start to finish. `observeMs` is how long the window may stay
 * open before it is closed with WM_CLOSE (only the cases that need a click
 * get that far).
 */
async function runCase(browser, main, spec) {
  const record = {
    name: spec.name,
    siteKey: spec.siteKey,
    theme: spec.theme,
    language: spec.language,
    console: [],
  }
  log(`case ${spec.name}: start`)
  const started = Date.now()
  let settled = null
  invokeCheck(main, spec.siteKey, spec.theme, spec.language).then(
    (value) => {
      settled = { ...value, ms: Date.now() - started }
    },
    (error) => {
      settled = { evaluateError: String(error), ms: Date.now() - started }
    },
  )

  let page = null
  while (!page && !settled && Date.now() - started < 20_000) {
    page = findCheckPage(browser)
    if (!page) await sleep(50)
  }
  record.windowOpenedMs = page ? Date.now() - started : null
  if (page) {
    page.on('console', (message) =>
      record.console.push(`${message.type()}: ${message.text()}`),
    )
    page.on('pageerror', (error) =>
      record.console.push(`pageerror: ${error.message}`),
    )
  }

  if (spec.busyProbe && page) {
    const second = await invokeCheck(
      main,
      spec.siteKey,
      spec.theme,
      spec.language,
    )
    record.secondCheckWhileOpen = second
  }

  let captured = false
  const observeUntil = started + spec.observeMs
  while (!settled && Date.now() < observeUntil) {
    if (!captured && page && Date.now() - started >= spec.captureAtMs) {
      captured = true
      record.windowsWhileOpen = appWindows()
      record.frames = frameSummary(page)
      record.viewport = await page
        .evaluate(() => ({
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          devicePixelRatio: window.devicePixelRatio,
          title: document.title,
          lang: document.documentElement.lang,
          theme: document.documentElement.getAttribute('data-theme'),
          heading: document.getElementById('title')?.textContent ?? null,
          widgetHeight:
            document.getElementById('widget')?.getBoundingClientRect().height ??
            null,
        }))
        .catch((error) => ({ error: String(error) }))
      screenshot(`${spec.name}-desktop`)
      await page
        .screenshot({ path: path.join(OUT, `${spec.name}-window.png`) })
        .catch((error) => log('page screenshot failed', String(error)))
    }
    await sleep(100)
  }

  if (!settled) {
    record.closedWithWmClose = postClose()
    log(
      `case ${spec.name}: still open after ${spec.observeMs} ms, posted WM_CLOSE`,
    )
    const closeDeadline = Date.now() + 15_000
    while (!settled && Date.now() < closeDeadline) await sleep(100)
  }

  record.result = settled ?? { error: 'no answer within 15 s of WM_CLOSE' }
  await sleep(1500)
  record.checkPageLeftOpen = Boolean(findCheckPage(browser))
  record.windowsAfter = appWindows()
  record.securityWindowLeftOpen = record.windowsAfter.some(
    (window) => window.title === WINDOW_TITLE && window.visible,
  )
  record.pass = spec.expect(record)
  log(
    `case ${spec.name}:`,
    JSON.stringify(record.result),
    record.pass ? 'PASS' : 'FAIL',
  )
  if (record.securityWindowLeftOpen) postClose()
  return record
}

const opened = (record) =>
  record.windowOpenedMs !== null &&
  !record.checkPageLeftOpen &&
  !record.securityWindowLeftOpen

const CASES = [
  {
    name: '1-passes',
    siteKey: TEST_PASSES,
    theme: 'dark',
    language: 'en',
    captureAtMs: 400,
    observeMs: 30_000,
    expect: (r) => opened(r) && r.result.token === TEST_TOKEN,
  },
  {
    name: '2-fails',
    siteKey: TEST_FAILS,
    theme: 'dark',
    language: 'en',
    captureAtMs: 400,
    observeMs: 30_000,
    expect: (r) => opened(r) && r.result.error === 'failed',
  },
  {
    name: '3-needs-a-click',
    siteKey: TEST_INTERACTIVE,
    theme: 'light',
    language: 'es',
    captureAtMs: 6_000,
    observeMs: 10_000,
    busyProbe: true,
    expect: (r) =>
      opened(r) &&
      r.result.error === 'closed' &&
      r.secondCheckWhileOpen?.error === 'busy',
  },
]

async function main() {
  // Before Playwright attaches to anything.
  const unattached = await runUnattachedRealKey()

  const browser = await connect()
  log('connected', browser.version())
  const mainPage = await findMainPage(browser)
  log('main window', mainPage.url())

  const environment = await mainPage.evaluate(async () => {
    let corsProbe
    try {
      // Same origin, header and server the sign-in send uses; get-session
      // sends nothing and needs no account.
      const response = await fetch(
        'https://api.pairlens.finance/api/auth/get-session',
        {
          headers: { 'X-Captcha-Response': 'cors-probe' },
          credentials: 'same-origin',
        },
      )
      corsProbe = { status: response.status }
    } catch (error) {
      corsProbe = { error: String(error) }
    }
    return {
      origin: window.location.origin,
      userAgent: navigator.userAgent,
      devicePixelRatio: window.devicePixelRatio,
      corsProbe,
    }
  })
  log('environment', JSON.stringify(environment))
  screenshot('0-app')

  const results = [unattached]
  for (const spec of CASES) {
    results.push(await runCase(browser, mainPage, spec))
  }

  const mainStillAlive = await mainPage
    .evaluate(() => typeof window.__TAURI_INTERNALS__?.invoke === 'function')
    .catch(() => false)
  screenshot('5-after')

  const summary = {
    environment,
    browserVersion: browser.version(),
    mainStillAlive,
    windowsAtEnd: appWindows(),
    results,
  }
  fs.writeFileSync(
    path.join(OUT, 'results.json'),
    JSON.stringify(summary, null, 2),
  )
  console.log(JSON.stringify(summary, null, 2))

  const failed = results.filter((r) => !r.pass).map((r) => r.name)
  if (!mainStillAlive) failed.push('main-window')
  if (failed.length) {
    log('FAILED:', failed.join(', '))
    process.exitCode = 1
  } else {
    log('all cases passed')
  }
  await browser.close().catch(() => {})
}

main().catch((error) => {
  log('fatal', error && error.stack ? error.stack : String(error))
  process.exitCode = 2
})
