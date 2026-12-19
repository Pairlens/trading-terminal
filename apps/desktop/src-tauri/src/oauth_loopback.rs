// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//! The receiving end of a browser sign-in (RFC 8252, section 7.3).
//!
//! An OAuth provider sends the user back to a URL, and `tauri://localhost` is
//! not one a browser can open. The standard answer for a native app is a
//! listener on the loopback interface that lives exactly as long as one
//! sign-in: bind a free port, put it in the redirect, take the one request
//! that matters, close.
//!
//! What this file promises, because a local port is reachable by every page
//! the user has open and every process on the machine:
//!
//! - It binds 127.0.0.1 and nothing else, on a port the OS picks.
//! - One sign-in at a time. Starting another ends the one before it.
//! - Only `GET /auth/callback`, addressed to `127.0.0.1:<port>`, carrying the
//!   `state` this sign-in was started with, ends the wait. Anything else gets
//!   an error page and the listener keeps listening, so a stray request can
//!   neither complete a sign-in nor cancel one.
//! - The query is handed to the window that asked and is never logged. It
//!   holds a single-use code that is worthless without the PKCE verifier,
//!   which never leaves the webview.
//!
//! The exchange itself, and every check on what comes back, is the
//! frontend's: see `apps/terminal/src/lib/ai/chatgpt-oauth.ts`.
use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::WebviewWindow;

const CALLBACK_PATH: &str = "/auth/callback";
/// Long enough to find a password manager and a second factor.
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(10 * 60);
/// How often the accept loop looks up to see whether it was cancelled.
const ACCEPT_POLL: Duration = Duration::from_millis(50);
/// A browser opens spare connections it never writes to. Each one gets its own
/// thread and this long to say something.
const READ_TIMEOUT: Duration = Duration::from_secs(5);
const MAX_REQUEST_BYTES: usize = 16 * 1024;
/// Connections served at once. Far more than one browser opens.
const MAX_CONNECTIONS: usize = 32;

/// The words on the page the browser is left on, already translated.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageText {
    lang: String,
    done_title: String,
    done_body: String,
    stopped_title: String,
    stopped_body: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Started {
    id: u64,
    port: u16,
}

struct SignIn {
    id: u64,
    cancelled: Arc<AtomicBool>,
    /// Taken by the one `oauth_loopback_wait` that collects the answer.
    answer: Option<Receiver<String>>,
}

struct Slot {
    last_id: u64,
    current: Option<SignIn>,
}

static SLOT: Mutex<Slot> = Mutex::new(Slot {
    last_id: 0,
    current: None,
});

fn slot() -> std::sync::MutexGuard<'static, Slot> {
    // A panic while holding the lock leaves nothing half-written worth
    // refusing every later sign-in over.
    SLOT.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Open the listener. Returns the port to put in the redirect URI; the caller
/// opens the browser only after this has answered.
#[tauri::command]
pub fn oauth_loopback_start(
    window: WebviewWindow,
    state: String,
    page: PageText,
) -> Result<Started, String> {
    let on_answer = move || {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    };
    start(state, page, SIGN_IN_TIMEOUT, on_answer)
}

/// Wait for the browser to come back. Resolves with the callback's query
/// string, or rejects with `cancelled` or `timeout`.
#[tauri::command]
pub async fn oauth_loopback_wait(id: u64) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || wait(id))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn oauth_loopback_cancel(id: u64) {
    let mut slot = slot();
    if slot.current.as_ref().is_some_and(|s| s.id == id) {
        if let Some(sign_in) = slot.current.take() {
            sign_in.cancelled.store(true, Ordering::SeqCst);
        }
    }
}

fn start(
    state: String,
    page: PageText,
    timeout: Duration,
    on_answer: impl Fn() + Send + Sync + 'static,
) -> Result<Started, String> {
    // The state is the only thing standing between this port and any page that
    // guesses it, so a short one is a bug in the caller, not a weaker sign-in.
    if state.len() < 16 || !state.bytes().all(is_unreserved) {
        return Err("invalid state".into());
    }

    let listener = TcpListener::bind(SocketAddr::from((Ipv4Addr::LOCALHOST, 0)))
        .map_err(|e| format!("could not open a local port: {e}"))?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();

    let (sender, receiver) = mpsc::channel();
    let cancelled = Arc::new(AtomicBool::new(false));

    let id = {
        let mut slot = slot();
        if let Some(previous) = slot.current.take() {
            previous.cancelled.store(true, Ordering::SeqCst);
        }
        slot.last_id += 1;
        let id = slot.last_id;
        slot.current = Some(SignIn {
            id,
            cancelled: cancelled.clone(),
            answer: Some(receiver),
        });
        id
    };

    let served = Arc::new(Served {
        state,
        page,
        port,
        answered: AtomicBool::new(false),
        sender: Mutex::new(Some(sender)),
        on_answer: Box::new(on_answer),
    });
    std::thread::spawn(move || accept_loop(listener, served, cancelled, timeout));

    Ok(Started { id, port })
}

fn wait(id: u64) -> Result<String, String> {
    let (receiver, cancelled) = {
        let mut slot = slot();
        let sign_in = slot
            .current
            .as_mut()
            .filter(|s| s.id == id)
            .ok_or("cancelled")?;
        let receiver = sign_in.answer.take().ok_or("already waiting")?;
        (receiver, sign_in.cancelled.clone())
    };
    let outcome = loop {
        match receiver.recv_timeout(Duration::from_millis(200)) {
            Ok(query) => break Ok(query),
            Err(RecvTimeoutError::Timeout) => {
                if cancelled.load(Ordering::SeqCst) {
                    break Err("cancelled".to_string());
                }
            }
            // The accept loop ended and dropped the sender without an answer.
            Err(RecvTimeoutError::Disconnected) => {
                break Err(if cancelled.load(Ordering::SeqCst) {
                    "cancelled".into()
                } else {
                    "timeout".into()
                });
            }
        }
    };
    let mut slot = slot();
    if slot.current.as_ref().is_some_and(|s| s.id == id) {
        slot.current = None;
    }
    outcome
}

/// What every connection of one sign-in shares.
struct Served {
    state: String,
    page: PageText,
    port: u16,
    answered: AtomicBool,
    /// Taken by the request that answers, so a second one cannot.
    sender: Mutex<Option<Sender<String>>>,
    on_answer: Box<dyn Fn() + Send + Sync>,
}

fn accept_loop(
    listener: TcpListener,
    served: Arc<Served>,
    cancelled: Arc<AtomicBool>,
    timeout: Duration,
) {
    let deadline = Instant::now() + timeout;
    let open = Arc::new(());
    while !cancelled.load(Ordering::SeqCst)
        && !served.answered.load(Ordering::SeqCst)
        && Instant::now() < deadline
    {
        match listener.accept() {
            Ok((stream, peer)) => {
                if !peer.ip().is_loopback() || Arc::strong_count(&open) > MAX_CONNECTIONS {
                    continue;
                }
                let served = served.clone();
                let held = open.clone();
                std::thread::spawn(move || {
                    serve(stream, &served);
                    drop(held);
                });
            }
            Err(e) if e.kind() == ErrorKind::WouldBlock => std::thread::sleep(ACCEPT_POLL),
            Err(_) => std::thread::sleep(ACCEPT_POLL),
        }
    }
    // Closes the port, and the sender if nothing was received: a connection
    // still reading holds its own `Served`, so drop the sender by hand.
    drop(listener);
    if let Ok(mut sender) = served.sender.lock() {
        sender.take();
    }
}

fn serve(mut stream: TcpStream, served: &Served) {
    // Accepted sockets inherit non-blocking mode on some platforms.
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(READ_TIMEOUT));
    let _ = stream.set_write_timeout(Some(READ_TIMEOUT));
    let Some(head) = read_head(&mut stream) else {
        return;
    };
    match judge(&head, served.port, &served.state) {
        Verdict::Answer(query) => {
            let sender = served.sender.lock().ok().and_then(|mut s| s.take());
            let Some(sender) = sender else {
                // Reloading the page after the sign-in is over.
                respond(&mut stream, "200 OK", &page_html(&served.page, true));
                return;
            };
            let went_well = !has_param(&query, "error");
            respond(&mut stream, "200 OK", &page_html(&served.page, went_well));
            let _ = sender.send(query);
            served.answered.store(true, Ordering::SeqCst);
            (served.on_answer)();
        }
        Verdict::Refuse(status) => {
            respond(&mut stream, status, &page_html(&served.page, false));
        }
    }
}

/// The request line and headers. The body, if any, is never read.
fn read_head(stream: &mut TcpStream) -> Option<String> {
    let deadline = Instant::now() + READ_TIMEOUT;
    let mut buffer = Vec::with_capacity(2048);
    let mut chunk = [0u8; 2048];
    loop {
        let read = match stream.read(&mut chunk) {
            Ok(0) | Err(_) => return None,
            Ok(n) => n,
        };
        buffer.extend_from_slice(&chunk[..read]);
        if let Some(end) = buffer.windows(4).position(|w| w == b"\r\n\r\n") {
            buffer.truncate(end);
            return String::from_utf8(buffer).ok();
        }
        if buffer.len() > MAX_REQUEST_BYTES || Instant::now() > deadline {
            return None;
        }
    }
}

#[derive(Debug, PartialEq)]
enum Verdict {
    /// The callback, with its query string.
    Answer(String),
    Refuse(&'static str),
}

fn judge(head: &str, port: u16, state: &str) -> Verdict {
    let mut lines = head.split("\r\n");
    let mut request = lines.next().unwrap_or("").split(' ');
    let (method, target) = (request.next().unwrap_or(""), request.next().unwrap_or(""));

    // A page that resolves its own hostname to 127.0.0.1 sends that name here.
    let host_header = format!("127.0.0.1:{port}");
    let hosts: Vec<&str> = lines
        .filter_map(|line| line.split_once(':'))
        .filter(|(name, _)| name.eq_ignore_ascii_case("host"))
        .map(|(_, value)| value.trim())
        .collect();
    if hosts != [host_header.as_str()] {
        return Verdict::Refuse("400 Bad Request");
    }

    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    if path != CALLBACK_PATH {
        return Verdict::Refuse("404 Not Found");
    }
    if method != "GET" {
        return Verdict::Refuse("405 Method Not Allowed");
    }
    let mut states = params(query).filter(|(name, _)| *name == "state");
    match (states.next(), states.next()) {
        (Some((_, value)), None) if same(value, state) => Verdict::Answer(query.to_string()),
        _ => Verdict::Refuse("400 Bad Request"),
    }
}

fn params(query: &str) -> impl Iterator<Item = (&str, &str)> {
    query
        .split('&')
        .map(|pair| pair.split_once('=').unwrap_or((pair, "")))
}

fn has_param(query: &str, name: &str) -> bool {
    params(query).any(|(key, _)| key == name)
}

/// The characters a URL never percent-encodes, which is all a state may use.
/// That is what lets `judge` compare it without decoding.
fn is_unreserved(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~')
}

/// Compare without stopping at the first difference.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len()
        && a.bytes()
            .zip(b.bytes())
            .fold(0u8, |diff, (x, y)| diff | (x ^ y))
            == 0
}

fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}

fn page_html(page: &PageText, done: bool) -> String {
    let (title, body) = if done {
        (&page.done_title, &page.done_body)
    } else {
        (&page.stopped_title, &page.stopped_body)
    };
    let (lang, title, body) = (escape(&page.lang), escape(title), escape(body));
    format!(
        "<!doctype html><html lang=\"{lang}\" dir=\"auto\"><head><meta charset=\"utf-8\">\
<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\
<title>{title}</title><style>\
:root{{color-scheme:light dark}}\
body{{margin:0;min-height:100vh;display:grid;place-items:center;\
font:16px/1.5 system-ui,sans-serif;background:Canvas;color:CanvasText}}\
main{{max-width:26rem;padding:2rem;text-align:center}}\
h1{{font-size:1.25rem;font-weight:600;margin:0 0 .5rem}}p{{margin:0;opacity:.75}}\
</style></head><body><main><h1>{title}</h1><p>{body}</p></main></body></html>"
    )
}

fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let head = format!(
        "HTTP/1.1 {status}\r\n\
Content-Type: text/html; charset=utf-8\r\n\
Content-Length: {}\r\n\
Cache-Control: no-store\r\n\
Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\r\n\
Referrer-Policy: no-referrer\r\n\
X-Content-Type-Options: nosniff\r\n\
Connection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(body.as_bytes());
    let _ = stream.flush();
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    const STATE: &str = "abcdefghijklmnop-_12";

    /// There is one slot, so the tests that open a port take turns.
    static TURN: Mutex<()> = Mutex::new(());

    fn turn() -> std::sync::MutexGuard<'static, ()> {
        TURN.lock().unwrap_or_else(|p| p.into_inner())
    }

    fn page() -> PageText {
        PageText {
            lang: "en".into(),
            done_title: "Back to <Pairlens>".into(),
            done_body: "You can close this tab.".into(),
            stopped_title: "Sign-in stopped".into(),
            stopped_body: "Go back & try again.".into(),
        }
    }

    fn head(method: &str, target: &str, host: &str) -> String {
        format!("{method} {target} HTTP/1.1\r\nHost: {host}\r\nAccept: */*")
    }

    fn request(port: u16, target: &str) -> String {
        let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        write!(
            stream,
            "GET {target} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n"
        )
        .unwrap();
        let mut out = String::new();
        stream.read_to_string(&mut out).unwrap();
        out
    }

    #[test]
    fn only_the_right_callback_is_an_answer() {
        let ok = format!("/auth/callback?code=c&state={STATE}");
        let host = "127.0.0.1:4000";
        assert_eq!(
            judge(&head("GET", &ok, host), 4000, STATE),
            Verdict::Answer(format!("code=c&state={STATE}"))
        );
        let refused = [
            (head("GET", "/auth/callback?code=c", host), "no state"),
            (
                head("GET", "/auth/callback?code=c&state=nope", host),
                "wrong state",
            ),
            (
                head("GET", &format!("{ok}&state={STATE}"), host),
                "state twice",
            ),
            (head("POST", &ok, host), "method"),
            (head("GET", &format!("/other?state={STATE}"), host), "path"),
            (head("GET", &ok, "evil.example:4000"), "rebound host"),
            (head("GET", &ok, "localhost:4000"), "localhost"),
            (head("GET", &ok, "127.0.0.1:4001"), "port"),
            (format!("GET {ok} HTTP/1.1"), "no host"),
            (String::new(), "empty"),
        ];
        for (request, why) in refused {
            assert!(
                matches!(judge(&request, 4000, STATE), Verdict::Refuse(_)),
                "{why}"
            );
        }
    }

    #[test]
    fn a_stray_request_neither_finishes_nor_ends_a_sign_in() {
        let _turn = turn();
        let focused = Arc::new(AtomicUsize::new(0));
        let seen = focused.clone();
        let started = start(STATE.into(), page(), Duration::from_secs(20), move || {
            seen.fetch_add(1, Ordering::SeqCst);
        })
        .unwrap();

        // A connection that never speaks must not hold up the real one.
        let _silent = TcpStream::connect((Ipv4Addr::LOCALHOST, started.port)).unwrap();
        assert!(request(started.port, "/favicon.ico").starts_with("HTTP/1.1 404"));
        assert!(
            request(started.port, "/auth/callback?code=x&state=guess").starts_with("HTTP/1.1 400")
        );
        assert_eq!(focused.load(Ordering::SeqCst), 0);

        let answer = request(
            started.port,
            &format!("/auth/callback?code=real&state={STATE}"),
        );
        assert!(answer.starts_with("HTTP/1.1 200"));
        assert!(answer.contains("Back to &lt;Pairlens&gt;"));
        assert!(answer.contains("Cache-Control: no-store"));
        assert!(!answer.contains("real"), "the code is never echoed");

        assert_eq!(
            wait(started.id).unwrap(),
            format!("code=real&state={STATE}")
        );
        assert_eq!(focused.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn a_refusal_from_the_provider_is_passed_on() {
        let _turn = turn();
        let started = start(STATE.into(), page(), Duration::from_secs(20), || {}).unwrap();
        let query = format!("error=access_denied&state={STATE}");
        let answer = request(started.port, &format!("/auth/callback?{query}"));
        assert!(answer.contains("Sign-in stopped"));
        assert!(answer.contains("Go back &amp; try again."));
        assert_eq!(wait(started.id).unwrap(), query);
    }

    #[test]
    fn cancelling_timing_out_and_starting_over_all_end_the_wait() {
        let _turn = turn();
        let first = start(STATE.into(), page(), Duration::from_secs(20), || {}).unwrap();
        let waiting = std::thread::spawn(move || wait(first.id));
        std::thread::sleep(Duration::from_millis(100));
        let second = start(STATE.into(), page(), Duration::from_secs(20), || {}).unwrap();
        assert_eq!(waiting.join().unwrap(), Err("cancelled".into()));

        oauth_loopback_cancel(first.id); // Already gone: must not touch the second.
        assert!(request(second.port, "/").starts_with("HTTP/1.1 404"));
        oauth_loopback_cancel(second.id);
        assert_eq!(wait(second.id), Err("cancelled".into()));

        let third = start(STATE.into(), page(), Duration::from_millis(100), || {}).unwrap();
        assert_eq!(wait(third.id), Err("timeout".into()));
    }

    #[test]
    fn a_guessable_state_is_refused() {
        assert!(start("short".into(), page(), SIGN_IN_TIMEOUT, || {}).is_err());
        assert!(start(
            "has a space and & in it".into(),
            page(),
            SIGN_IN_TIMEOUT,
            || {}
        )
        .is_err());
    }
}
