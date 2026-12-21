// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
'use strict'

/**
 * Drives the desktop app's "Security check" window on Windows (WebView2).
 *
 * Run by .github/workflows/windows-security-check.yml against an installed
 * Pairlens.exe that was started with
 * WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222, which
 * is how WebView2 hosts are automated (Playwright attaches over CDP). From the
 * main window it invokes the same `security_check` command the sign-in form
 * does (`lib/sign-in-check/remote-check.ts`), then watches the native window
 * (apps/desktop/src-tauri/src/security_check.rs) open on the production
 * bridge page and close again.
 *
 * Cloudflare's documented test site keys make every outcome reproducible
 * without solving anything: one always passes, one always fails, one always
 * asks for a click. The click case is never clicked: the window is closed
 * the way a user closes it, with WM_CLOSE. The real site key runs last, only
 * to record what Turnstile shows a Windows runner; its token, if any, is
 * dropped. Nothing here sends a sign-in code.
 */

const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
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
  {
    // Informational: whether Cloudflare asks a datacenter runner for a click
    // is Cloudflare's call. Either way the window must open and close cleanly.
    name: '4-real-site-key',
    siteKey: REAL_SITE_KEY,
    theme: 'dark',
    language: 'en',
    captureAtMs: 8_000,
    observeMs: 25_000,
    expect: (r) =>
      opened(r) &&
      ((typeof r.result.token === 'string' && r.result.token.length > 20) ||
        r.result.error === 'closed'),
  },
]

async function main() {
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

  const results = []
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
