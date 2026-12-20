// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// Pairlens security check bridge (served next to turnstile.html).
//
// Solves one Cloudflare Turnstile check and hands the token back:
//
// - mode=window (the desktop app): navigates to /turnstile-done?token=... The
//   app's Rust side intercepts that navigation, takes the token and closes
//   the window. This page never gets IPC, and nothing else can read the URL.
// - mode=popup (localhost dev): posts the token to window.opener, with the
//   opener's origin as the target, and only for loopback origins. A site that
//   opens this page cannot receive a token, because the browser only delivers
//   the message to the origin named here.
//
// Nothing from the query string is ever rendered as text: the copy below is
// fixed, so this page on our domain cannot be made to say anything else.
;(function (window, document, location) {
  'use strict'

  var DONE_PATH = '/turnstile-done'
  var MESSAGE_TYPE = 'pairlens:turnstile'
  var SCRIPT_URL =
    'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  var ACTION = 'sign-in-code'
  var LOOPBACK_ORIGIN =
    /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/
  var SITE_KEY = /^[0-9A-Za-z_-]{1,64}$/
  var LANGUAGE = /^(auto|[a-z]{2,3}(-[a-z]{2,4})?)$/

  // [title, explanation] per language. Keep in step with signIn.check.windowTitle.
  var COPY = {
    en: [
      'Security check',
      'Making sure a person, not a script, is asking for a sign-in code. This window closes by itself.',
    ],
    de: [
      'Sicherheitsprüfung',
      'Wir prüfen, dass ein Mensch und kein Skript einen Anmeldecode anfordert. Dieses Fenster schließt sich von selbst.',
    ],
    es: [
      'Verificación de seguridad',
      'Comprobamos que quien pide un código de inicio de sesión es una persona y no un script. Esta ventana se cierra sola.',
    ],
    fr: [
      'Vérification de sécurité',
      'Nous vérifions qu’une personne, et non un script, demande un code de connexion. Cette fenêtre se ferme toute seule.',
    ],
    id: [
      'Pemeriksaan keamanan',
      'Kami memastikan yang meminta kode masuk adalah manusia, bukan skrip. Jendela ini akan tertutup sendiri.',
    ],
    it: [
      'Controllo di sicurezza',
      'Verifichiamo che a chiedere un codice di accesso sia una persona e non uno script. Questa finestra si chiude da sola.',
    ],
    ja: [
      'セキュリティチェック',
      'サインインコードを求めているのがスクリプトではなく人であることを確認しています。このウィンドウは自動で閉じます。',
    ],
    ko: [
      '보안 확인',
      '로그인 코드를 요청하는 것이 스크립트가 아닌 사람인지 확인하고 있습니다. 이 창은 자동으로 닫힙니다.',
    ],
    pl: [
      'Kontrola bezpieczeństwa',
      'Sprawdzamy, czy o kod logowania prosi człowiek, a nie skrypt. To okno zamknie się samo.',
    ],
    pt: [
      'Verificação de segurança',
      'Estamos confirmando que quem pede um código de acesso é uma pessoa, não um script. Esta janela fecha sozinha.',
    ],
    ru: [
      'Проверка безопасности',
      'Проверяем, что код для входа запрашивает человек, а не скрипт. Это окно закроется само.',
    ],
    th: [
      'การตรวจสอบความปลอดภัย',
      'เรากำลังยืนยันว่าผู้ขอรหัสลงชื่อเข้าใช้เป็นคน ไม่ใช่สคริปต์ หน้าต่างนี้จะปิดเอง',
    ],
    tr: [
      'Güvenlik kontrolü',
      'Giriş kodunu bir betiğin değil bir insanın istediğini doğruluyoruz. Bu pencere kendiliğinden kapanır.',
    ],
    uk: [
      'Перевірка безпеки',
      'Перевіряємо, що код для входу запитує людина, а не скрипт. Це вікно закриється само.',
    ],
    vi: [
      'Kiểm tra bảo mật',
      'Chúng tôi đang xác nhận người yêu cầu mã đăng nhập là con người, không phải một đoạn mã tự động. Cửa sổ này sẽ tự đóng.',
    ],
    zh: [
      '安全检查',
      '我们正在确认请求登录验证码的是真人而不是脚本。此窗口会自动关闭。',
    ],
    'zh-tw': [
      '安全檢查',
      '我們正在確認要求登入驗證碼的是真人而不是腳本。此視窗會自動關閉。',
    ],
  }

  var params = new window.URLSearchParams(location.search)
  var mode = params.get('mode') === 'popup' ? 'popup' : 'window'
  var siteKey = params.get('sitekey') || ''
  var theme = params.get('theme')
  if (theme !== 'light' && theme !== 'dark') theme = 'auto'
  var language = (params.get('lang') || 'auto').toLowerCase()
  if (!LANGUAGE.test(language)) language = 'auto'
  var origin = params.get('origin') || ''
  var finished = false

  function finish(result) {
    if (finished) return
    finished = true
    if (mode === 'popup') {
      var opener = window.opener
      if (opener && LOOPBACK_ORIGIN.test(origin)) {
        try {
          opener.postMessage(
            {
              type: MESSAGE_TYPE,
              token: result.token || null,
              error: result.error || null,
            },
            origin,
          )
        } catch (_) {
          // The opener navigated away; nothing is waiting any more.
        }
      }
      window.close()
      return
    }
    var query = result.token
      ? 'token=' + encodeURIComponent(result.token)
      : 'error=' + encodeURIComponent(result.error || 'failed')
    location.replace(DONE_PATH + '?' + query)
  }

  function applyCopy() {
    var copy = COPY[language] || COPY[language.split('-')[0]] || COPY.en
    var root = document.documentElement
    root.setAttribute('lang', language === 'auto' ? 'en' : language)
    if (theme !== 'auto') root.setAttribute('data-theme', theme)
    var title = document.getElementById('title')
    var sub = document.getElementById('sub')
    if (title) title.textContent = copy[0]
    if (sub) sub.textContent = copy[1]
    document.title = copy[0]
  }

  applyCopy()

  if (!SITE_KEY.test(siteKey)) {
    finish({ error: 'failed' })
    return
  }

  var script = document.createElement('script')
  script.src = SCRIPT_URL
  script.async = true
  script.addEventListener('error', function () {
    finish({ error: 'blocked' })
  })
  script.addEventListener('load', function () {
    var turnstile = window.turnstile
    if (!turnstile) {
      finish({ error: 'blocked' })
      return
    }
    turnstile.render('#widget', {
      sitekey: siteKey,
      action: ACTION,
      theme: theme,
      language: language,
      appearance: 'always',
      callback: function (token) {
        finish({ token: token })
      },
      'error-callback': function () {
        finish({ error: 'failed' })
        return true
      },
      'timeout-callback': function () {
        finish({ error: 'timeout' })
      },
      'unsupported-callback': function () {
        finish({ error: 'unsupported' })
      },
    })
  })
  document.head.appendChild(script)
})(window, document, location)
