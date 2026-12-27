// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//! The sign-in security check window.
//!
//! The App Server wants a Cloudflare Turnstile token before it emails a
//! sign-in code. Turnstile only runs on an http(s) page whose hostname the
//! widget lists, and this app's pages are `tauri://localhost`, so the token
//! cannot be solved in the terminal's own webview. Skipping the check for the
//! desktop is not an option either: the server could only tell the desktop
//! apart by its Origin or User-Agent, and a script sends whatever headers it
//! likes.
//!
//! So this opens a small native window on the bridge page
//! (`https://terminal.pairlens.finance/turnstile.html`, see
//! `apps/terminal/public/turnstile-bridge.js`). When the check passes, the
//! page navigates to `/turnstile-done?token=...` on its own origin; the
//! navigation handler below reads the token, cancels the navigation and closes
//! the window. The remote page gets no IPC (it is not local, and no capability
//! names this window), it can only ever load the bridge origin and Cloudflare's
//! challenge frames, and it cannot open other windows.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, SyncSender};
use std::time::Duration;

use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder, Window, Wry};

/// Label of the window. Excluded from the window-state plugin and from every
/// "how many terminal windows are there" count in `window_behavior`.
pub const WINDOW_LABEL: &str = "security-check";

/// Where the check is solved. A build for a staging terminal can point it
/// elsewhere at compile time; a running app cannot, so nothing in the webview
/// can send this window to another page.
const BRIDGE_URL: &str = match option_env!("PAIRLENS_TURNSTILE_BRIDGE_URL") {
    Some(url) => url,
    None => "https://terminal.pairlens.finance/turnstile.html",
};

const DONE_PATH: &str = "/turnstile-done";

/// Cloudflare serves the challenge frames from here.
const CHALLENGE_HOST: &str = "challenges.cloudflare.com";

/// A token lives 300 s at Cloudflare; past that there is nothing to wait for.
const CHECK_TIMEOUT: Duration = Duration::from_secs(300);

/// Turnstile's documented maximum token length.
const MAX_TOKEN_LEN: usize = 2048;

/// One check at a time: a second request while one is open focuses it.
static OPEN: AtomicBool = AtomicBool::new(false);

#[derive(Debug, PartialEq, Eq)]
enum Navigation {
    /// The bridge page or a Cloudflare challenge frame.
    Allow,
    /// The bridge reported its result; cancel the navigation and finish.
    Done(Result<String, String>),
    /// Anything else.
    Block,
}

fn bridge_url() -> Result<Url, String> {
    let url = Url::parse(BRIDGE_URL).map_err(|e| format!("bridge url: {e}"))?;
    let loopback = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    // A debug build may point at a local dev server; a release build only at https.
    if url.scheme() == "https" || (cfg!(debug_assertions) && url.scheme() == "http" && loopback) {
        Ok(url)
    } else {
        Err("bridge url must be https".into())
    }
}

fn same_origin(a: &Url, b: &Url) -> bool {
    a.origin() == b.origin()
}

/// What the window may load, and how its result is read.
fn classify(url: &Url, bridge: &Url) -> Navigation {
    if same_origin(url, bridge) {
        if url.path() == DONE_PATH {
            return Navigation::Done(parse_done(url));
        }
        if url.path() == bridge.path() {
            return Navigation::Allow;
        }
        return Navigation::Block;
    }
    match url.scheme() {
        // Frames Turnstile creates before it points them at Cloudflare.
        "about" => Navigation::Allow,
        "https" if url.host_str() == Some(CHALLENGE_HOST) => Navigation::Allow,
        _ => Navigation::Block,
    }
}

/// `?token=...` on success, `?error=<reason>` otherwise.
fn parse_done(url: &Url) -> Result<String, String> {
    let mut token = None;
    let mut error = None;
    for (key, value) in url.query_pairs() {
        match key.as_ref() {
            "token" => token = Some(value.into_owned()),
            "error" => error = Some(value.into_owned()),
            _ => {}
        }
    }
    if let Some(token) = token {
        return if is_plausible_token(&token) {
            Ok(token)
        } else {
            Err("failed".into())
        };
    }
    Err(match error.as_deref() {
        Some("blocked") => "blocked",
        Some("timeout") => "timeout",
        Some("unsupported") => "unsupported",
        _ => "failed",
    }
    .into())
}

/// Printable ASCII, no whitespace, within Turnstile's length. The token only
/// ever travels as an HTTP header value, so this also keeps it a valid one.
fn is_plausible_token(token: &str) -> bool {
    !token.is_empty() && token.len() <= MAX_TOKEN_LEN && token.bytes().all(|b| b.is_ascii_graphic())
}

fn is_valid_site_key(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn is_valid_language(value: &str) -> bool {
    if value == "auto" {
        return true;
    }
    let mut parts = value.split('-');
    let primary = parts.next().unwrap_or("");
    let region = parts.next();
    parts.next().is_none()
        && (2..=3).contains(&primary.len())
        && primary.bytes().all(|b| b.is_ascii_lowercase())
        && region
            .is_none_or(|r| (2..=4).contains(&r.len()) && r.bytes().all(|b| b.is_ascii_lowercase()))
}

fn check_url(bridge: &Url, site_key: &str, theme: &str, language: &str) -> Url {
    let mut url = bridge.clone();
    url.query_pairs_mut()
        .clear()
        .append_pair("sitekey", site_key)
        .append_pair("theme", theme)
        .append_pair("lang", language)
        .append_pair("mode", "window");
    url
}

/// Releases the one-at-a-time slot however the command ends.
struct OpenSlot;

impl Drop for OpenSlot {
    fn drop(&mut self) {
        OPEN.store(false, Ordering::Release);
    }
}

/// `WebviewWindowBuilder::parent`, for a window that may have a website open in
/// the Web panel. The original only takes a `WebviewWindow`, which that one is
/// not (see "Asking for a terminal window" in `lib.rs`).
fn above<'a>(
    builder: WebviewWindowBuilder<'a, Wry, AppHandle>,
    window: &Window,
) -> tauri::Result<WebviewWindowBuilder<'a, Wry, AppHandle>> {
    #[cfg(target_os = "macos")]
    return Ok(builder.parent_raw(window.ns_window()?));
    #[cfg(target_os = "windows")]
    return Ok(builder.owner_raw(window.hwnd()?));
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    return Ok(builder.transient_for_raw(&window.gtk_window()?));
}

/// Run one security check. Resolves with the token, or rejects with
/// `closed`, `timeout`, `blocked`, `unsupported`, `busy` or `failed`; the
/// terminal maps those onto its own messages (`lib/sign-in-check/config.ts`).
///
/// `async` for the same reason as `open_terminal_window`: building a webview
/// from a synchronous command deadlocks WebView2 on Windows.
#[tauri::command]
pub async fn security_check(
    app: AppHandle,
    window: Window,
    site_key: String,
    theme: String,
    language: String,
    title: String,
) -> Result<String, String> {
    if !is_valid_site_key(&site_key) {
        return Err("failed".into());
    }
    let theme = match theme.as_str() {
        "light" | "dark" => theme,
        _ => "auto".to_string(),
    };
    let language = if is_valid_language(&language) {
        language
    } else {
        "auto".to_string()
    };
    let title: String = title.chars().filter(|c| !c.is_control()).take(80).collect();
    let title = if title.trim().is_empty() {
        "Security check".to_string()
    } else {
        title
    };

    if OPEN.swap(true, Ordering::AcqRel) {
        if let Some(existing) = app.get_webview_window(WINDOW_LABEL) {
            let _ = existing.set_focus();
        }
        return Err("busy".into());
    }
    let _slot = OpenSlot;

    let bridge = bridge_url().map_err(|e| {
        eprintln!("[pairlens] security check: {e}");
        "failed".to_string()
    })?;
    let url = check_url(&bridge, &site_key, &theme, &language);

    // First result wins: the bridge's answer, the user closing the window, or
    // the timeout below.
    let (sender, receiver) = mpsc::sync_channel::<Result<String, String>>(1);

    let nav_sender: SyncSender<Result<String, String>> = sender.clone();
    let nav_bridge = bridge.clone();
    let nav_app = app.clone();
    #[allow(unused_mut)]
    let mut builder = WebviewWindowBuilder::new(&app, WINDOW_LABEL, WebviewUrl::External(url))
        .title(&title)
        .inner_size(420.0, 380.0)
        .resizable(false)
        .minimizable(false)
        .maximizable(false)
        .center()
        .focused(true)
        .on_navigation(move |target| match classify(target, &nav_bridge) {
            Navigation::Allow => true,
            Navigation::Done(result) => {
                let _ = nav_sender.try_send(result);
                // Closing from inside the navigation callback is not safe on
                // every platform; hand it to another thread.
                let app = nav_app.clone();
                std::thread::spawn(move || {
                    if let Some(check) = app.get_webview_window(WINDOW_LABEL) {
                        let _ = check.close();
                    }
                });
                false
            }
            Navigation::Block => false,
        })
        // Cloudflare's widget links (privacy, help) ask for new windows. A
        // check window opens nothing.
        .on_new_window(|_, _| NewWindowResponse::Deny);

    // WebView2 shares one browser process per user data folder, and every
    // webview in it must be created with the same arguments.
    #[cfg(target_os = "windows")]
    {
        builder = builder.additional_browser_args(crate::WEBVIEW2_ARGS);
    }

    // Stays above the window that asked (a child window on macOS, an owned
    // one on Windows, transient on Linux).
    builder = above(builder, &window).map_err(|_| "failed".to_string())?;

    let check = builder.build().map_err(|e| {
        eprintln!("[pairlens] security check window failed: {e}");
        "failed".to_string()
    })?;

    let close_sender = sender.clone();
    check.on_window_event(move |event| {
        if let tauri::WindowEvent::Destroyed = event {
            let _ = close_sender.try_send(Err("closed".into()));
        }
    });
    drop(sender);

    let result =
        tauri::async_runtime::spawn_blocking(move || match receiver.recv_timeout(CHECK_TIMEOUT) {
            Ok(result) => result,
            Err(RecvTimeoutError::Timeout) => Err("timeout".into()),
            Err(RecvTimeoutError::Disconnected) => Err("closed".into()),
        })
        .await
        .unwrap_or_else(|_| Err("failed".into()));

    // Already closed when the bridge answered or the user closed it; this is
    // for the timeout.
    if let Some(check) = app.get_webview_window(WINDOW_LABEL) {
        let _ = check.close();
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bridge() -> Url {
        Url::parse("https://terminal.pairlens.finance/turnstile.html").unwrap()
    }

    fn nav(url: &str) -> Navigation {
        classify(&Url::parse(url).unwrap(), &bridge())
    }

    #[test]
    fn loads_only_the_bridge_and_cloudflare() {
        assert_eq!(
            nav("https://terminal.pairlens.finance/turnstile.html?sitekey=x&mode=window"),
            Navigation::Allow
        );
        assert_eq!(
            nav(
                "https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b/turnstile/if/ov2"
            ),
            Navigation::Allow
        );
        assert_eq!(nav("about:blank"), Navigation::Allow);
        assert_eq!(nav("https://terminal.pairlens.finance/"), Navigation::Block);
        assert_eq!(
            nav("https://terminal.pairlens.finance/sign-in"),
            Navigation::Block
        );
        assert_eq!(
            nav("https://evil.example/turnstile.html"),
            Navigation::Block
        );
        assert_eq!(
            nav("http://terminal.pairlens.finance/turnstile.html"),
            Navigation::Block
        );
        assert_eq!(nav("http://challenges.cloudflare.com/x"), Navigation::Block);
        assert_eq!(
            nav("https://cloudflare.com/privacypolicy/"),
            Navigation::Block
        );
        assert_eq!(nav("tauri://localhost/"), Navigation::Block);
        assert_eq!(nav("file:///etc/passwd"), Navigation::Block);
    }

    #[test]
    fn reads_the_result_only_from_the_bridge_origin() {
        assert_eq!(
            nav("https://terminal.pairlens.finance/turnstile-done?token=0.abc_DEF-123.x"),
            Navigation::Done(Ok("0.abc_DEF-123.x".into()))
        );
        assert_eq!(
            nav("https://terminal.pairlens.finance/turnstile-done?error=unsupported"),
            Navigation::Done(Err("unsupported".into()))
        );
        assert_eq!(
            nav("https://terminal.pairlens.finance/turnstile-done?error=110200"),
            Navigation::Done(Err("failed".into()))
        );
        assert_eq!(
            nav("https://terminal.pairlens.finance/turnstile-done"),
            Navigation::Done(Err("failed".into()))
        );
        // Same path on another origin is just a blocked navigation.
        assert_eq!(
            nav("https://challenges.cloudflare.com/turnstile-done?token=abc"),
            Navigation::Allow
        );
        assert_eq!(
            nav("https://evil.example/turnstile-done?token=abc"),
            Navigation::Block
        );
    }

    #[test]
    fn refuses_tokens_that_could_not_be_header_values() {
        assert!(is_plausible_token("0.abc.def"));
        assert!(!is_plausible_token(""));
        assert!(!is_plausible_token("a b"));
        assert!(!is_plausible_token("a\r\nx-evil: 1"));
        assert!(!is_plausible_token(&"a".repeat(MAX_TOKEN_LEN + 1)));
        assert_eq!(
            nav("https://terminal.pairlens.finance/turnstile-done?token=a%0D%0Ab"),
            Navigation::Done(Err("failed".into()))
        );
    }

    #[test]
    fn validates_what_the_webview_passes() {
        assert!(is_valid_site_key("0x4AAAAAAG5XQdFrCUurS7Rt"));
        assert!(!is_valid_site_key(""));
        assert!(!is_valid_site_key("0x4&lang=x"));
        assert!(!is_valid_site_key(&"a".repeat(65)));
        assert!(is_valid_language("auto"));
        assert!(is_valid_language("en"));
        assert!(is_valid_language("zh-tw"));
        assert!(!is_valid_language("EN"));
        assert!(!is_valid_language("en-us-x"));
        assert!(!is_valid_language("e"));
    }

    #[test]
    fn builds_the_check_url_from_the_compiled_bridge() {
        let url = check_url(&bridge(), "0x4AAAAAAG5XQdFrCUurS7Rt", "dark", "es");
        assert_eq!(
            url.as_str(),
            "https://terminal.pairlens.finance/turnstile.html?sitekey=0x4AAAAAAG5XQdFrCUurS7Rt&theme=dark&lang=es&mode=window"
        );
        assert!(bridge_url().is_ok());
    }
}
