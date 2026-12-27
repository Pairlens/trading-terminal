// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//! The Web panel's pages.
//!
//! A page is a system webview laid over the terminal's own, inside the same
//! window. The terminal decides where it stands and what it shows; everything
//! a stranger's page could do with that is decided here, in Rust, where the
//! page has no say:
//!
//! - **No way to talk to the app.** No capability names a remote address, so
//!   every command a page tries is refused. The terminal reads pages; pages
//!   never call. What it reads is one string from a script fixed at build
//!   time (`web_panel/read.js`).
//! - **No way into the app's own pages.** `tauri://`, its Windows spelling
//!   `http://tauri.localhost` and the dev server are refused as addresses, and
//!   if one were ever asked for from here the answer is an empty 403.
//! - **A storage of their own.** Sign-ins, cookies and history of websites live
//!   in a separate profile. Forgetting them never touches the terminal's
//!   boards or keys, and no page shares a store with them.
//! - **Addresses that pretend to be an exchange** do not open until the person
//!   says so (`web_panel/lookalike.rs`).
//!
//! Every page is named after the window that asked for it, so one window can
//! never reach another one's pages.

mod lookalike;
mod native;

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{mpsc, Mutex, MutexGuard};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::http::{Response, StatusCode};
use tauri::webview::{DownloadEvent, NewWindowFeatures, NewWindowResponse, PageLoadEvent};
use tauri::{
    AppHandle, Emitter, EventTarget, LogicalPosition, LogicalSize, Manager, PhysicalPosition, Rect,
    Url, Webview, WebviewBuilder, WebviewUrl, WebviewWindowBuilder, Window, WindowEvent,
};

/// Sign-in windows that a page opened. Never terminal windows.
const POPUP_PREFIX: &str = "web-popup-";
/// Pages inside a terminal window: `web-page-<window>-<id>`.
const PAGE_PREFIX: &str = "web-page-";

/// Everything the terminal hears about its pages.
const EVENT: &str = "pairlens://web-page";

/// The storage profile of web pages. Changing it signs everybody out of every
/// site they use in the panel. Linux has a folder instead.
#[cfg(any(target_os = "macos", target_os = "windows"))]
const PROFILE: [u8; 16] = [
    0x70, 0x6c, 0x77, 0x65, 0x62, 0x70, 0x61, 0x67, 0x65, 0x73, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01,
];

/// Where a page's `window.close()` goes, so that a sign-in window can close
/// itself on every system. The address does not exist and is never loaded.
const CLOSE_ADDRESS: &str = "https://close.pairlens.invalid/";

const READ_SCRIPT: &str = include_str!("web_panel/read.js");
const TEXT_SCRIPT: &str = include_str!("web_panel/text.js");
const CORNER_SCRIPT: &str = include_str!("web_panel/corner.js");
const PAUSE_SCRIPT: &str =
    "for (const m of document.querySelectorAll('video,audio')) { try { m.pause() } catch {} }";

/// A page that never answers is a page with nothing to say.
const READ_PATIENCE: Duration = Duration::from_secs(2);
/// More than this is not what `read.js` sends.
const MAX_READ: usize = 200_000;
const MAX_URL: usize = 4096;

/// A window that calls itself: whether a label belongs to one of the windows
/// this file opens, for the "how many terminal windows are there" counts.
pub fn is_web_window(label: &str) -> bool {
    label.starts_with(POPUP_PREFIX)
}

// ── What a page may load ────────────────────────────────────────────

#[derive(Debug, PartialEq, Eq)]
enum Address {
    /// An ordinary web address, or something a page makes for itself.
    Page,
    /// The app's own pages, files on the disk, or a link meant for another app.
    Refused,
    /// Pretends to be somebody else's.
    Fake(lookalike::Lookalike),
    /// The page asked to be closed.
    Close,
}

fn classify(url: &Url, dev: Option<&Url>) -> Address {
    match url.scheme() {
        "http" | "https" => {
            if url.as_str() == CLOSE_ADDRESS {
                return Address::Close;
            }
            let host = url.host_str().unwrap_or("");
            // On Windows every custom protocol is `http://<name>.localhost`.
            if host.is_empty() || host.ends_with(".localhost") {
                return Address::Refused;
            }
            if dev.is_some_and(|dev| dev.origin() == url.origin()) {
                return Address::Refused;
            }
            lookalike::check(url).map_or(Address::Page, Address::Fake)
        }
        // Frames a page fills in by itself. macOS asks about those too.
        "about" | "blob" | "data" => Address::Page,
        _ => Address::Refused,
    }
}

/// Where the development server runs, in a debug build.
fn dev_url(app: &AppHandle) -> Option<Url> {
    if cfg!(debug_assertions) {
        app.config().build.dev_url.clone()
    } else {
        None
    }
}

/// An address the terminal asked for. Unlike what a page does by itself, this
/// one has to be a website.
fn website(raw: &str) -> Result<Url, String> {
    if raw.len() > MAX_URL {
        return Err("address".into());
    }
    let url = Url::parse(raw).map_err(|_| "address".to_string())?;
    match url.scheme() {
        "http" | "https" if url.host_str().is_some_and(|h| !h.is_empty()) => Ok(url),
        _ => Err("address".into()),
    }
}

// ── What is known about the pages that are open ─────────────────────

#[derive(Default)]
struct Pages {
    /// Fakes the person opened anyway, by address, until the app is closed.
    trusted: HashSet<String>,
    /// Where a download went, until it is finished. macOS never says it.
    downloads: HashMap<String, PathBuf>,
}

static PAGES: Mutex<Option<Pages>> = Mutex::new(None);
static NEXT_POPUP: AtomicU32 = AtomicU32::new(1);

fn pages() -> MutexGuard<'static, Option<Pages>> {
    PAGES
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn with_pages<T>(work: impl FnOnce(&mut Pages) -> T) -> T {
    work(pages().get_or_insert_with(Pages::default))
}

fn is_trusted(url: &Url) -> bool {
    url.host_str()
        .is_some_and(|host| with_pages(|p| p.trusted.contains(host)))
}

// ── Telling the terminal ────────────────────────────────────────────

#[derive(Clone, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum News {
    /// A page started to load.
    Started {
        url: String,
    },
    Finished {
        url: String,
    },
    Title {
        title: String,
    },
    /// A link that wants a tab of its own.
    Tab {
        url: String,
    },
    /// The address pretends to be `brand`; nothing was opened.
    Fake {
        url: String,
        brand: String,
        real: String,
    },
    DownloadStarted {
        name: String,
    },
    DownloadFinished {
        name: String,
        path: Option<String>,
        ok: bool,
    },
    /// Its own window was closed. This is where it was.
    WindowClosed {
        url: String,
    },
}

#[derive(Clone, Serialize)]
struct Told {
    id: String,
    #[serde(flatten)]
    news: News,
}

/// One page, as its own callbacks see it.
#[derive(Clone)]
struct Reporter {
    app: AppHandle,
    /// The terminal window it lives in.
    window: String,
    id: String,
}

impl Reporter {
    fn tell(&self, news: News) {
        let told = Told {
            id: self.id.clone(),
            news,
        };
        // To the terminal's own webview in that window, never to a page.
        let _ = self
            .app
            .emit_to(EventTarget::webview(&self.window), EVENT, told);
    }

    /// Whether `url` may load, telling the terminal when it is a fake.
    fn may_load(&self, url: &Url) -> bool {
        match classify(url, dev_url(&self.app).as_ref()) {
            Address::Page => true,
            Address::Refused | Address::Close => false,
            Address::Fake(_) if is_trusted(url) => true,
            Address::Fake(fake) => {
                self.tell(News::Fake {
                    url: url.to_string(),
                    brand: fake.brand.into(),
                    real: fake.real.into(),
                });
                false
            }
        }
    }

    fn download(&self, event: DownloadEvent<'_>) -> bool {
        match event {
            DownloadEvent::Requested { url, destination } => {
                let Some(path) = download_path(&self.app, &url, destination) else {
                    return false;
                };
                let name = file_name(&path);
                *destination = path.clone();
                with_pages(|p| p.downloads.insert(url.to_string(), path));
                self.tell(News::DownloadStarted { name });
                true
            }
            DownloadEvent::Finished { url, path, success } => {
                let known = with_pages(|p| p.downloads.remove(url.as_str()));
                let path = path.or(known);
                self.tell(News::DownloadFinished {
                    name: path.as_deref().map(file_name).unwrap_or_default(),
                    path: path.map(|p| p.to_string_lossy().into_owned()),
                    ok: success,
                });
                true
            }
            _ => true,
        }
    }
}

fn file_name(path: &Path) -> String {
    path.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// The Downloads folder, under the name the page gave it, never over a file
/// that is already there.
fn download_path(app: &AppHandle, url: &Url, suggested: &Path) -> Option<PathBuf> {
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().home_dir())
        .ok()?;
    let from_address = url
        .path_segments()
        .and_then(|mut parts| parts.next_back().map(str::to_string))
        .filter(|name| !name.is_empty());
    let name = Some(file_name(suggested))
        .filter(|name| !name.is_empty())
        .or(from_address)
        .and_then(|name| crate::sanitize_file_name(&name).ok())
        .unwrap_or_else(|| "download".into());
    let _ = std::fs::create_dir_all(&dir);
    Some(crate::unique_path(&dir, &name))
}

// ── Windows a page opens ────────────────────────────────────────────

/// A link that asks for a new tab becomes one. A window of its own size is a
/// sign-in ("Continue with Google"), and that one has to be a real window tied
/// to the page, or the page never hears that you signed in.
fn on_new_window(
    reporter: &Reporter,
    url: Url,
    features: NewWindowFeatures,
) -> NewWindowResponse<tauri::Wry> {
    // `window.open()` with no address yet: the page fills it in afterwards.
    let empty = url.scheme() == "about";
    if !empty && !reporter.may_load(&url) {
        return NewWindowResponse::Deny;
    }
    if features.size().is_none() && !empty {
        if matches!(url.scheme(), "http" | "https") {
            reporter.tell(News::Tab {
                url: url.to_string(),
            });
        }
        return NewWindowResponse::Deny;
    }

    let size = features.size();
    let label = format!(
        "{POPUP_PREFIX}{}",
        NEXT_POPUP.fetch_add(1, Ordering::Relaxed)
    );
    let guard = reporter.clone();
    let closing = reporter.app.clone();
    let closing_label = label.clone();
    let titled = reporter.app.clone();
    let titled_label = label.clone();
    #[allow(unused_mut)]
    let mut builder = WebviewWindowBuilder::new(
        &reporter.app,
        &label,
        WebviewUrl::External(Url::parse("about:blank").expect("a fixed address")),
    )
    .window_features(features)
    .title(url.host_str().unwrap_or("Pairlens"))
    .focused(true)
    .initialization_script(close_script())
    .on_navigation(move |target| {
        if classify(target, None) == Address::Close {
            close_window(&closing, &closing_label);
            return false;
        }
        guard.may_load(target)
    })
    // The title says whose page this is, and nothing a page writes.
    .on_page_load(move |_, load| {
        if let (Some(window), Some(host)) = (
            titled.get_webview_window(&titled_label),
            load.url().host_str(),
        ) {
            let _ = window.set_title(host);
        }
    })
    .on_new_window(|_, _| NewWindowResponse::Deny)
    .on_web_resource_request(|_, response| refuse(response));
    if size.is_none_or(|s| s.width < 320.0 || s.height < 320.0) {
        builder = builder.inner_size(520.0, 680.0).center();
    }
    if let Some(agent) = native::user_agent() {
        builder = builder.user_agent(&agent);
    }
    #[cfg(target_os = "windows")]
    {
        builder = builder
            .additional_browser_args(crate::WEBVIEW2_ARGS)
            .profile_identifier(PROFILE);
    }

    match builder.build() {
        Ok(window) => {
            let app = reporter.app.clone();
            let page: &Webview = window.as_ref();
            native::on_page_closed(page, move || close_window(&app, &label));
            NewWindowResponse::Create { window }
        }
        Err(error) => {
            eprintln!("[pairlens] a page's own window failed: {error}");
            // Better in a tab than nowhere.
            if !empty {
                reporter.tell(News::Tab {
                    url: url.to_string(),
                });
            }
            NewWindowResponse::Deny
        }
    }
}

fn close_script() -> String {
    format!(
        "window.close = () => {{ location.href = {} }}",
        serde_json::to_string(CLOSE_ADDRESS).unwrap_or_default()
    )
}

/// From inside a page's own callback a window cannot be closed on every
/// system, so another thread does it.
fn close_window(app: &AppHandle, label: &str) {
    let app = app.clone();
    let label = label.to_string();
    std::thread::spawn(move || {
        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.close();
        }
    });
}

/// The answer to anything asked of the app's own protocol from a web page.
fn refuse(response: &mut Response<std::borrow::Cow<'static, [u8]>>) {
    *response.status_mut() = StatusCode::FORBIDDEN;
    response.headers_mut().clear();
    *response.body_mut() = std::borrow::Cow::Borrowed(&[]);
}

/// Every sign-in window left, when the last terminal window is gone.
pub fn close_windows(app: &AppHandle) {
    for label in app.windows().into_keys().filter(|l| is_web_window(l)) {
        close_window(app, &label);
    }
}

// ── Commands ────────────────────────────────────────────────────────

/// Where a page stands in its window, in CSS pixels.
#[derive(Clone, Copy, Deserialize)]
pub struct Place {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

impl Place {
    fn rect(self) -> Rect {
        // Never nothing: a webview of no size loses its page on Windows.
        Rect {
            position: LogicalPosition::new(self.x, self.y).into(),
            size: LogicalSize::new(self.width.max(1.0), self.height.max(1.0)).into(),
        }
    }
}

fn label_of(window: &Window, id: &str) -> Result<String, String> {
    let fine = !id.is_empty()
        && id.len() <= 96
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    if fine {
        Ok(format!("{PAGE_PREFIX}{}-{id}", window.label()))
    } else {
        Err("id".into())
    }
}

/// A page of this window. `gone` when it was closed in the meantime.
fn page(window: &Window, id: &str) -> Result<Webview, String> {
    window
        .app_handle()
        .get_webview(&label_of(window, id)?)
        .filter(|page| page.window().label() == window.label())
        .ok_or_else(|| "gone".into())
}

fn pages_of(window: &Window) -> Vec<Webview> {
    window
        .webviews()
        .into_iter()
        .filter(|page| page.label().starts_with(PAGE_PREFIX))
        .collect()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Abilities {
    /// Sign-ins are kept apart from the app, so they can be forgotten.
    own_store: bool,
    /// Pages can be told to be dark.
    dark: bool,
}

/// What this system can do, for the menu to leave out what it cannot.
#[tauri::command]
pub fn web_abilities() -> Abilities {
    Abilities {
        own_store: native::has_own_store(),
        dark: cfg!(any(target_os = "macos", target_os = "windows")),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewPage {
    id: String,
    url: String,
    place: Place,
    visible: bool,
    dark: bool,
    zoom: f64,
    /// The panel's own colour, so a page that has not painted yet is not a
    /// white flash on a dark board.
    ground: [u8; 3],
}

/// Open a page over the terminal.
///
/// `async` for the reason every other window here is: building a webview from
/// a synchronous command deadlocks WebView2 on Windows.
#[tauri::command]
pub async fn web_open(app: AppHandle, window: Window, page: NewPage) -> Result<(), String> {
    let label = label_of(&window, &page.id)?;
    let url = website(&page.url)?;
    let reporter = Reporter {
        app: app.clone(),
        window: window.label().to_string(),
        id: page.id.clone(),
    };
    if let Some(open) = app.get_webview(&label) {
        // Asked twice (a remount in the middle of the first ask).
        let _ = open.set_bounds(page.place.rect());
        return open.navigate(url).map_err(|e| e.to_string());
    }
    if !reporter.may_load(&url) {
        return Err("refused".into());
    }

    let [r, g, b] = page.ground;
    let (on_nav, on_load, on_title, on_window, on_file) = (
        reporter.clone(),
        reporter.clone(),
        reporter.clone(),
        reporter.clone(),
        reporter,
    );
    #[allow(unused_mut)]
    let mut builder = WebviewBuilder::new(&label, WebviewUrl::External(url))
        .background_color(tauri::window::Color(r, g, b, 255))
        .accept_first_mouse(true)
        .focused(false)
        // Dropping a file on a page is the page's business.
        .disable_drag_drop_handler()
        .on_navigation(move |target| on_nav.may_load(target))
        .on_page_load(move |view, load| {
            let url = load.url().to_string();
            on_load.tell(match load.event() {
                PageLoadEvent::Started => News::Started { url },
                PageLoadEvent::Finished => {
                    native::white_paper(&view);
                    News::Finished { url }
                }
            });
        })
        .on_document_title_changed(move |_, title| {
            on_title.tell(News::Title {
                title: title.chars().take(300).collect(),
            });
        })
        .on_new_window(move |url, features| on_new_window(&on_window, url, features))
        .on_download(move |_, event| on_file.download(event))
        .on_web_resource_request(|_, response| refuse(response));
    if let Some(agent) = native::user_agent() {
        builder = builder.user_agent(&agent);
    }
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    {
        builder = builder.profile_identifier(PROFILE);
    }
    #[cfg(target_os = "windows")]
    {
        builder = builder.additional_browser_args(crate::WEBVIEW2_ARGS);
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
        builder = builder.data_directory(dir.join("web-pages"));
    }

    let rect = page.place.rect();
    let view = window
        .add_child(builder, rect.position, rect.size)
        .map_err(|e| {
            eprintln!("[pairlens] web page failed to open: {e}");
            e.to_string()
        })?;
    if !page.visible {
        let _ = view.hide();
    }
    native::set_dark(&view, page.dark);
    let _ = view.set_zoom(page.zoom.clamp(0.25, 4.0));
    Ok(())
}

/// Move a page with its panel, and hide it when something is over it.
#[tauri::command]
pub async fn web_place(
    window: Window,
    id: String,
    place: Option<Place>,
    visible: Option<bool>,
) -> Result<(), String> {
    let page = page(&window, &id)?;
    if let Some(place) = place {
        page.set_bounds(place.rect()).map_err(|e| e.to_string())?;
    }
    match visible {
        Some(true) => page.show().map_err(|e| e.to_string()),
        Some(false) => page.hide().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// Go to an address. `anyway` opens one that looks like a fake, and remembers
/// that until the app is closed.
#[tauri::command]
pub async fn web_go(
    window: Window,
    id: String,
    url: String,
    anyway: Option<bool>,
) -> Result<(), String> {
    let url = website(&url)?;
    if anyway == Some(true) {
        if let Some(host) = url.host_str() {
            with_pages(|p| p.trusted.insert(host.to_string()));
        }
    }
    page(&window, &id)?.navigate(url).map_err(|e| e.to_string())
}

#[derive(Serialize)]
pub struct FakeAddress {
    brand: &'static str,
    real: &'static str,
}

/// Whose address this pretends to be, for the terminal to say it before it
/// opens anything.
#[tauri::command]
pub fn web_fake(url: String) -> Option<FakeAddress> {
    let url = website(&url).ok()?;
    if is_trusted(&url) {
        return None;
    }
    lookalike::check(&url).map(|fake| FakeAddress {
        brand: fake.brand,
        real: fake.real,
    })
}

/// The person said to open it anyway, before there was a page.
#[tauri::command]
pub fn web_trust(url: String) -> Result<(), String> {
    let url = website(&url)?;
    if let Some(host) = url.host_str() {
        with_pages(|p| p.trusted.insert(host.to_string()));
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Step {
    Back,
    Forward,
    Reload,
    /// Take the keyboard.
    Focus,
    /// Every video and sound on the page.
    Pause,
}

#[tauri::command]
pub async fn web_step(window: Window, id: String, step: Step) -> Result<(), String> {
    let page = page(&window, &id)?;
    match step {
        Step::Back => native::back(&page),
        Step::Forward => native::forward(&page),
        Step::Reload => page.reload().map_err(|e| e.to_string())?,
        Step::Focus => page.set_focus().map_err(|e| e.to_string())?,
        Step::Pause => page.eval(PAUSE_SCRIPT).map_err(|e| e.to_string())?,
    }
    Ok(())
}

#[tauri::command]
pub async fn web_zoom(window: Window, id: String, zoom: f64) -> Result<(), String> {
    page(&window, &id)?
        .set_zoom(zoom.clamp(0.25, 4.0))
        .map_err(|e| e.to_string())
}

/// Dark pages, for every page of the window.
#[tauri::command]
pub async fn web_dark(window: Window, dark: bool) {
    for page in pages_of(&window) {
        native::set_dark(&page, dark);
    }
}

/// Run one of this file's own scripts and wait for the string it returns.
async fn answer(page: Webview, script: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (sender, receiver) = mpsc::channel();
        page.eval_with_callback(script, move |raw| {
            let _ = sender.send(raw);
        })
        .ok()?;
        let raw = receiver.recv_timeout(READ_PATIENCE).ok()?;
        if raw.len() > MAX_READ {
            return None;
        }
        serde_json::from_str::<String>(&raw).ok()
    })
    .await
    .ok()
    .flatten()
}

#[derive(Serialize)]
pub struct Reading {
    back: bool,
    forward: bool,
    /// What `read.js` answered. JSON a stranger's page had a hand in: the
    /// terminal checks every field.
    page: Option<String>,
}

/// Where the page is and what it shows.
#[tauri::command]
pub async fn web_read(window: Window, id: String) -> Result<Reading, String> {
    let page = page(&window, &id)?;
    let asked = page.clone();
    let (back, forward) = tauri::async_runtime::spawn_blocking(move || native::history(&asked))
        .await
        .unwrap_or((false, false));
    Ok(Reading {
        back,
        forward,
        page: answer(page, READ_SCRIPT.to_string()).await,
    })
}

/// The words of the page, for a question about it. Nothing calls this but the
/// assistant's own tool, and that one only when the user asks.
#[tauri::command]
pub async fn web_text(window: Window, id: String) -> Result<Option<String>, String> {
    let page = page(&window, &id)?;
    Ok(answer(page, TEXT_SCRIPT.to_string()).await)
}

/// A still picture of the page. Empty when the system would not give one.
#[tauri::command]
pub async fn web_picture(window: Window, id: String) -> Result<tauri::ipc::Response, String> {
    let page = page(&window, &id)?;
    let bytes = tauri::async_runtime::spawn_blocking(move || native::picture(&page))
        .await
        .ok()
        .flatten()
        .unwrap_or_default();
    Ok(tauri::ipc::Response::new(bytes))
}

/// Show only the page's video, or the whole page again. False when there is no
/// video to show.
#[tauri::command]
pub async fn web_corner(window: Window, id: String, on: bool) -> Result<bool, String> {
    let page = page(&window, &id)?;
    let script = CORNER_SCRIPT.replace("__ON__", if on { "true" } else { "false" });
    Ok(answer(page, script).await.as_deref() == Some("on"))
}

/// The label of a page's own window. A sign-in window has a number there.
fn window_label(window: &Window, id: &str) -> Result<String, String> {
    let page = label_of(window, id)?;
    Ok(format!(
        "{POPUP_PREFIX}{}",
        page.trim_start_matches(PAGE_PREFIX)
    ))
}

const OWN_WIDTH: f64 = 480.0;
const OWN_HEIGHT: f64 = 760.0;

/// Where a page's own window goes: right of the terminal as far as the screen
/// has room for it, and no taller than the screen.
fn beside(window: &Window) -> Option<(PhysicalPosition<i32>, f64)> {
    let screen = window.current_monitor().ok()??;
    let scale = screen.scale_factor();
    let area = screen.work_area();
    let (at, size) = (window.outer_position().ok()?, window.outer_size().ok()?);
    let px = |logical: f64| (logical * scale).round() as i32;
    // Its title bar and borders come on top of its size.
    let height = OWN_HEIGHT.min(f64::from(area.size.height) / scale - 48.0);
    let right = area.position.x + area.size.width as i32 - px(OWN_WIDTH + 16.0);
    let low = area.position.y + area.size.height as i32 - px(height + 40.0);
    Some((
        PhysicalPosition::new(
            (at.x + size.width as i32 + px(12.0))
                .min(right)
                .max(area.position.x),
            at.y.min(low).max(area.position.y),
        ),
        height.max(240.0),
    ))
}

/// A page in a window of its own, for the other screen or on top of another
/// app. Its title is the terminal's to write (what it follows and the price),
/// never the page's.
#[tauri::command]
pub async fn web_window(
    app: AppHandle,
    window: Window,
    id: String,
    url: String,
    title: String,
    dark: bool,
) -> Result<(), String> {
    let label = window_label(&window, &id)?;
    let url = website(&url)?;
    let reporter = Reporter {
        app: app.clone(),
        window: window.label().to_string(),
        id,
    };
    if !reporter.may_load(&url) {
        return Err("refused".into());
    }
    if let Some(open) = app.get_webview_window(&label) {
        return open.navigate(url).map_err(|e| e.to_string());
    }
    let (on_nav, on_window, on_file) = (reporter.clone(), reporter.clone(), reporter.clone());
    let beside = beside(&window);
    let height = beside.map_or(OWN_HEIGHT, |(_, height)| height);
    #[allow(unused_mut)]
    let mut builder = WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(url))
        .title(title)
        // Not before it is in its place.
        .visible(false)
        .inner_size(OWN_WIDTH, height)
        .min_inner_size(320.0, 240.0)
        .always_on_top(true)
        .disable_drag_drop_handler()
        .on_navigation(move |target| on_nav.may_load(target))
        .on_new_window(move |url, features| on_new_window(&on_window, url, features))
        .on_download(move |_, event| on_file.download(event))
        .on_web_resource_request(|_, response| refuse(response));
    if let Some(agent) = native::user_agent() {
        builder = builder.user_agent(&agent);
    }
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    {
        builder = builder.profile_identifier(PROFILE);
    }
    #[cfg(target_os = "windows")]
    {
        builder = builder.additional_browser_args(crate::WEBVIEW2_ARGS);
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
        builder = builder.data_directory(dir.join("web-pages"));
    }
    let own = builder.build().map_err(|e| {
        eprintln!("[pairlens] a page's window failed to open: {e}");
        e.to_string()
    })?;
    native::set_dark(own.as_ref(), dark);
    if let Some((place, _)) = beside {
        let _ = own.set_position(place);
    }
    own.show().map_err(|e| e.to_string())?;
    let closing = own.clone();
    own.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { .. } = event {
            reporter.tell(News::WindowClosed {
                url: closing.url().map(|u| u.to_string()).unwrap_or_default(),
            });
        }
    });
    Ok(())
}

#[tauri::command]
pub async fn web_window_title(window: Window, id: String, title: String) -> Result<(), String> {
    own_window(&window, &id)?
        .set_title(&title.chars().take(200).collect::<String>())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn web_window_top(window: Window, id: String, on: bool) -> Result<(), String> {
    own_window(&window, &id)?
        .set_always_on_top(on)
        .map_err(|e| e.to_string())
}

/// Close it, and say where it was, so the panel can go on from there.
#[tauri::command]
pub async fn web_window_close(window: Window, id: String) -> Result<String, String> {
    let own = own_window(&window, &id)?;
    let url = own.url().map(|u| u.to_string()).unwrap_or_default();
    // `destroy`, because `close` would tell the panel what it just asked for.
    own.destroy().map_err(|e| e.to_string())?;
    Ok(url)
}

fn own_window(window: &Window, id: &str) -> Result<tauri::WebviewWindow, String> {
    window
        .app_handle()
        .get_webview_window(&window_label(window, id)?)
        .ok_or_else(|| "gone".into())
}

#[tauri::command]
pub async fn web_close(window: Window, id: String) -> Result<(), String> {
    page(&window, &id)?.close().map_err(|e| e.to_string())
}

fn close_pages(window: &Window, pages: Vec<Webview>) {
    for page in pages {
        let _ = page.close();
    }
    let own = format!("{POPUP_PREFIX}{}-", window.label());
    for (label, page) in window.app_handle().webview_windows() {
        if label.starts_with(&own) {
            let _ = page.destroy();
        }
    }
}

/// Close every page of this window. The terminal asks for it when it starts:
/// after a reload its old pages are still on screen with nobody to move them.
#[tauri::command]
pub async fn web_close_all(window: Window) {
    close_pages(&window, pages_of(&window));
}

/// How long the page that did the forgetting stays, for the next page to open
/// next to it.
const AFTER_FORGETTING: Duration = Duration::from_secs(60);

/// Forget what websites saved: sign-ins, cookies, everything. Refused where
/// pages share a store with the app, because it would empty that one too.
///
/// A page made for it does the asking, and it is there from before the others
/// close until after the next one opens. WebView2 puts a store away with the
/// last page that uses it and only then writes down the last cookies. A page
/// that opened meanwhile got a store in which they were still there.
#[tauri::command]
pub async fn web_forget(app: AppHandle, window: Window) -> Result<(), String> {
    static TIMES: AtomicU32 = AtomicU32::new(0);
    if !native::has_own_store() {
        return Err("shared".into());
    }
    // TEMPORARY: the order of before, to measure both in one run.
    let as_before = std::env::var_os("PAIRLENS_FORGET_AS_BEFORE").is_some();
    if as_before {
        close_pages(&window, pages_of(&window));
    }
    let open = pages_of(&window);
    let time = TIMES.fetch_add(1, Ordering::Relaxed);
    let label = format!("{PAGE_PREFIX}{}-forget-{time}", window.label());
    #[allow(unused_mut)]
    let mut builder = WebviewBuilder::new(
        &label,
        WebviewUrl::External(Url::parse("about:blank").expect("a fixed address")),
    )
    .focused(false);
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    {
        builder = builder.profile_identifier(PROFILE);
    }
    #[cfg(target_os = "windows")]
    {
        builder = builder.additional_browser_args(crate::WEBVIEW2_ARGS);
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
        builder = builder.data_directory(dir.join("web-pages"));
    }
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    let _ = &app;
    let page = window
        .add_child(
            builder,
            LogicalPosition::new(-10.0, -10.0),
            LogicalSize::new(1.0, 1.0),
        )
        .map_err(|e| e.to_string())?;
    close_pages(&window, open);
    let asked = page.clone();
    let forgot = tauri::async_runtime::spawn_blocking(move || native::forget(&asked))
        .await
        .unwrap_or(false);
    std::thread::spawn(move || {
        if !as_before {
            std::thread::sleep(AFTER_FORGETTING);
        }
        let _ = page.close();
    });
    if forgot {
        Ok(())
    } else {
        Err("still there".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn see(url: &str) -> Address {
        classify(&Url::parse(url).unwrap(), None)
    }

    #[test]
    fn opens_the_web() {
        assert_eq!(see("https://x.com/search?q=%24DOGE"), Address::Page);
        assert_eq!(see("http://example.com/"), Address::Page);
        assert_eq!(see("about:blank"), Address::Page);
        assert_eq!(see("about:srcdoc"), Address::Page);
        assert_eq!(see("blob:https://x.com/1234"), Address::Page);
    }

    #[test]
    fn never_the_app_itself() {
        for url in [
            "tauri://localhost/",
            "http://tauri.localhost/",
            "https://tauri.localhost/index.html",
            "http://ipc.localhost/keychain_get",
            "http://asset.localhost/x",
            "ipc://localhost/keychain_get",
            "asset://localhost/etc/passwd",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "ms-settings:privacy",
            "phantom://browse/x",
        ] {
            assert_eq!(see(url), Address::Refused, "{url}");
        }
    }

    #[test]
    fn never_the_development_server() {
        let dev = Url::parse("http://localhost:3000").unwrap();
        let other = Url::parse("http://localhost:8080/").unwrap();
        assert_eq!(
            classify(&dev.join("/accounts").unwrap(), Some(&dev)),
            Address::Refused
        );
        assert_eq!(classify(&other, Some(&dev)), Address::Page);
    }

    #[test]
    fn says_who_a_fake_pretends_to_be() {
        match see("https://kraken-login.com/") {
            Address::Fake(fake) => assert_eq!((fake.brand, fake.real), ("Kraken", "kraken.com")),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn the_terminal_can_only_ask_for_websites() {
        assert!(website("https://x.com").is_ok());
        for raw in [
            "about:blank",
            "tauri://localhost",
            "data:text/html,x",
            "x.com",
            "",
        ] {
            assert!(website(raw).is_err(), "{raw}");
        }
        assert!(website(&format!("https://x.com/{}", "a".repeat(5000))).is_err());
    }

    #[test]
    fn a_page_closes_itself_through_an_address_that_never_loads() {
        assert_eq!(see(CLOSE_ADDRESS), Address::Close);
        assert!(close_script().contains(CLOSE_ADDRESS));
    }

    #[test]
    fn sign_in_windows_are_not_terminal_windows() {
        assert!(is_web_window("web-popup-3"));
        assert!(!is_web_window("main"));
        assert!(!is_web_window("terminal-2"));
    }

    #[test]
    fn the_news_reads_the_way_the_terminal_expects() {
        let told = Told {
            id: "pane-1".into(),
            news: News::Fake {
                url: "https://kraken-login.com/".into(),
                brand: "Kraken".into(),
                real: "kraken.com".into(),
            },
        };
        assert_eq!(
            serde_json::to_string(&told).unwrap(),
            r#"{"id":"pane-1","kind":"fake","url":"https://kraken-login.com/","brand":"Kraken","real":"kraken.com"}"#
        );
        let done = serde_json::to_string(&News::DownloadFinished {
            name: "a.csv".into(),
            path: None,
            ok: true,
        })
        .unwrap();
        assert_eq!(
            done,
            r#"{"kind":"downloadFinished","name":"a.csv","path":null,"ok":true}"#
        );
    }
}
