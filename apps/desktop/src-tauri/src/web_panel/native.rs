// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//! The parts of a browser that Tauri leaves to the system webview: where back
//! and forward lead, a still picture of the page, and dark pages. One
//! implementation per system, one set of names.
//!
//! Everything here runs its work on the main thread through `with_webview` and
//! waits for the answer, so call it from an async command or a worker thread,
//! never from the main one.

use std::sync::mpsc;
use std::time::Duration;

use tauri::webview::PlatformWebview;
use tauri::Webview;

/// A busy page may never answer. Nothing here is worth waiting longer for.
const PATIENCE: Duration = Duration::from_secs(2);

/// Except for this: sites can have saved a lot, and nobody may be told that it
/// is gone while it is not.
const PATIENCE_TO_FORGET: Duration = Duration::from_secs(20);

/// Run `work` on the main thread with the system's own view and wait for what
/// it sends back.
fn ask<T: Send + 'static>(
    webview: &Webview,
    patience: Duration,
    work: impl FnOnce(PlatformWebview, mpsc::Sender<T>) + Send + 'static,
) -> Option<T> {
    let (sender, receiver) = mpsc::channel();
    webview.with_webview(move |view| work(view, sender)).ok()?;
    receiver.recv_timeout(patience).ok()
}

/// Whether there is a page to go back to, and one to go forward to.
pub fn history(webview: &Webview) -> (bool, bool) {
    ask(webview, PATIENCE, |view, answer| {
        let _ = answer.send(imp::history(&view));
    })
    .unwrap_or((false, false))
}

pub fn back(webview: &Webview) {
    let _ = webview.with_webview(|view| imp::back(&view));
}

pub fn forward(webview: &Webview) {
    let _ = webview.with_webview(|view| imp::forward(&view));
}

/// What the page looks like right now, as a JPEG or PNG. It stands in for the
/// page while a menu is open over it: a system webview is always on top of
/// everything the terminal draws.
pub fn picture(webview: &Webview) -> Option<Vec<u8>> {
    ask(webview, PATIENCE, imp::picture).flatten()
}

/// Tell pages whether the terminal is dark. Only the hint a page can ask for
/// (`prefers-color-scheme`); nothing is restyled.
pub fn set_dark(webview: &Webview, dark: bool) {
    let _ = webview.with_webview(move |view| imp::set_dark(&view, dark));
}

/// A page opens on the ground of the board, so it does not flash. Once it is
/// there it gets the white every browser gives it: a page that names no
/// background counts on that, and writes in black.
pub fn white_paper(webview: &Webview) {
    #[cfg(not(target_os = "macos"))]
    let _ = webview.set_background_color(Some(tauri::window::Color(255, 255, 255, 255)));
    #[cfg(target_os = "macos")]
    let _ = webview.with_webview(|view| imp::white_paper(&view));
}

/// The name this webview gives itself, when the system's own is one that sites
/// do not recognise as a browser.
pub fn user_agent() -> Option<String> {
    imp::user_agent()
}

/// Whether pages keep their sign-ins apart from the app's own storage here.
/// When they cannot, clearing them would clear the app too.
pub fn has_own_store() -> bool {
    imp::has_own_store()
}

/// Empty the store this page shares with every other page. True only once the
/// system says that it is done: Tauri's own `clear_all_browsing_data` starts it
/// and drops the answer. The page has to stay open until then.
pub fn forget(webview: &Webview) -> bool {
    ask(webview, PATIENCE_TO_FORGET, imp::forget).unwrap_or(false)
}

/// Call `closed` when the page closes itself (`window.close()`), on the
/// systems that say so.
pub fn on_page_closed(webview: &Webview, closed: impl Fn() + Send + 'static) {
    let _ = webview.with_webview(move |view| imp::on_page_closed(&view, closed));
}

#[cfg(target_os = "macos")]
mod imp {
    use std::sync::mpsc::Sender;

    use block2::RcBlock;
    use objc2::MainThreadMarker;
    use objc2_app_kit::{
        NSAppearance, NSAppearanceCustomization, NSAppearanceNameAqua, NSAppearanceNameDarkAqua,
        NSBitmapImageFileType, NSBitmapImageRep, NSImage,
    };
    use objc2_foundation::{
        ns_string, NSDate, NSDictionary, NSError, NSNumber, NSObjectNSKeyValueCoding, NSProcessInfo,
    };
    use objc2_web_kit::{WKSnapshotConfiguration, WKWebView, WKWebsiteDataStore};
    use tauri::webview::PlatformWebview;

    /// # Safety
    /// `inner` is the `WKWebView` Tauri owns, alive for the length of the
    /// `with_webview` callback, which runs on the main thread.
    unsafe fn wk(view: &PlatformWebview) -> &WKWebView {
        &*view.inner().cast::<WKWebView>()
    }

    pub fn history(view: &PlatformWebview) -> (bool, bool) {
        unsafe {
            let view = wk(view);
            (view.canGoBack(), view.canGoForward())
        }
    }

    pub fn back(view: &PlatformWebview) {
        unsafe {
            wk(view).goBack();
        }
    }

    pub fn forward(view: &PlatformWebview) {
        unsafe {
            wk(view).goForward();
        }
    }

    fn jpeg(image: &NSImage) -> Option<Vec<u8>> {
        let tiff = image.TIFFRepresentation()?;
        let bitmap = NSBitmapImageRep::imageRepWithData(&tiff)?;
        let data = unsafe {
            bitmap.representationUsingType_properties(
                NSBitmapImageFileType::JPEG,
                &NSDictionary::new(),
            )
        }?;
        Some(data.to_vec())
    }

    pub fn picture(view: PlatformWebview, answer: Sender<Option<Vec<u8>>>) {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let done = RcBlock::new(move |image: *mut NSImage, _error: *mut NSError| {
            let _ = answer.send(unsafe { image.as_ref() }.and_then(jpeg));
        });
        unsafe {
            let how = WKSnapshotConfiguration::new(mtm);
            // As it is on screen now: waiting for the next paint is what a
            // hidden view never finishes.
            how.setAfterScreenUpdates(false);
            wk(&view).takeSnapshotWithConfiguration_completionHandler(Some(&how), &done);
        }
    }

    pub fn set_dark(view: &PlatformWebview, dark: bool) {
        unsafe {
            let name = if dark {
                NSAppearanceNameDarkAqua
            } else {
                NSAppearanceNameAqua
            };
            wk(view).setAppearance(NSAppearance::appearanceNamed(name).as_deref());
        }
    }

    /// The ground was made by telling WebKit not to draw its own. This is the
    /// same private key Tauri used for that, set back.
    pub fn white_paper(view: &PlatformWebview) {
        unsafe {
            let view = wk(view);
            let yes = NSNumber::numberWithBool(true);
            view.setValue_forKey(Some(&yes), ns_string!("drawsBackground"));
        }
    }

    /// WebKit's own name stops at `(KHTML, like Gecko)`. Sites read that as an
    /// unknown browser and serve an old page or none. This is the same engine
    /// Safari has on this Mac, so it says so the way Safari does.
    pub fn user_agent() -> Option<String> {
        let system = NSProcessInfo::processInfo().operatingSystemVersion();
        let safari = super::safari_version(system.majorVersion as i64);
        Some(format!(
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 \
             (KHTML, like Gecko) Version/{safari} Safari/605.1.15"
        ))
    }

    /// `WKWebsiteDataStore` takes an identifier from macOS 14 on. Before that
    /// every webview in the app shares one store.
    pub fn has_own_store() -> bool {
        NSProcessInfo::processInfo()
            .operatingSystemVersion()
            .majorVersion
            >= 14
    }

    pub fn forget(view: PlatformWebview, answer: Sender<bool>) {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let done = RcBlock::new(move || {
            let _ = answer.send(true);
        });
        unsafe {
            wk(&view)
                .configuration()
                .websiteDataStore()
                .removeDataOfTypes_modifiedSince_completionHandler(
                    &WKWebsiteDataStore::allWebsiteDataTypes(mtm),
                    &NSDate::dateWithTimeIntervalSince1970(0.0),
                    &done,
                );
        }
    }

    /// WebKit only tells the view's own delegate, which is Tauri's. The script
    /// in `web_panel.rs` covers it.
    pub fn on_page_closed(_view: &PlatformWebview, _closed: impl Fn() + Send + 'static) {}
}

#[cfg(target_os = "windows")]
mod imp {
    use std::sync::mpsc::Sender;

    use tauri::webview::PlatformWebview;
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2, ICoreWebView2Profile2, ICoreWebView2_13,
        COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG, COREWEBVIEW2_PREFERRED_COLOR_SCHEME_DARK,
        COREWEBVIEW2_PREFERRED_COLOR_SCHEME_LIGHT,
    };
    use webview2_com::{
        CapturePreviewCompletedHandler, ClearBrowsingDataCompletedHandler,
        WindowCloseRequestedEventHandler,
    };
    use windows::core::{Interface, BOOL};
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::Com::StructuredStorage::CreateStreamOnHGlobal;
    use windows::Win32::System::Com::{IStream, STATFLAG_NONAME, STATSTG, STREAM_SEEK_SET};

    fn core(view: &PlatformWebview) -> Option<ICoreWebView2> {
        unsafe { view.controller().CoreWebView2() }.ok()
    }

    pub fn history(view: &PlatformWebview) -> (bool, bool) {
        let Some(core) = core(view) else {
            return (false, false);
        };
        let mut back = BOOL(0);
        let mut forward = BOOL(0);
        unsafe {
            let _ = core.CanGoBack(&mut back);
            let _ = core.CanGoForward(&mut forward);
        }
        (back.as_bool(), forward.as_bool())
    }

    pub fn back(view: &PlatformWebview) {
        if let Some(core) = core(view) {
            let _ = unsafe { core.GoBack() };
        }
    }

    pub fn forward(view: &PlatformWebview) {
        if let Some(core) = core(view) {
            let _ = unsafe { core.GoForward() };
        }
    }

    fn read_all(stream: &IStream) -> Option<Vec<u8>> {
        unsafe {
            let mut stat = STATSTG::default();
            stream.Stat(&mut stat, STATFLAG_NONAME).ok()?;
            stream.Seek(0, STREAM_SEEK_SET, None).ok()?;
            let mut bytes = vec![0u8; usize::try_from(stat.cbSize).ok()?];
            let mut read = 0u32;
            stream
                .Read(
                    bytes.as_mut_ptr().cast(),
                    u32::try_from(bytes.len()).ok()?,
                    Some(&mut read),
                )
                .ok()
                .ok()?;
            bytes.truncate(read as usize);
            (!bytes.is_empty()).then_some(bytes)
        }
    }

    pub fn picture(view: PlatformWebview, answer: Sender<Option<Vec<u8>>>) {
        let Some(core) = core(&view) else {
            return;
        };
        unsafe {
            let Ok(stream) = CreateStreamOnHGlobal(HGLOBAL::default(), true) else {
                return;
            };
            let written = stream.clone();
            let done = CapturePreviewCompletedHandler::create(Box::new(move |result| {
                let _ = answer.send(result.ok().and_then(|()| read_all(&written)));
                Ok(())
            }));
            let _ = core.CapturePreview(
                COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG,
                &stream,
                &done,
            );
        }
    }

    /// Set on the profile, which only web pages use, so the app's own webview
    /// keeps following its theme.
    pub fn set_dark(view: &PlatformWebview, dark: bool) {
        if !has_own_store() {
            return;
        }
        let scheme = if dark {
            COREWEBVIEW2_PREFERRED_COLOR_SCHEME_DARK
        } else {
            COREWEBVIEW2_PREFERRED_COLOR_SCHEME_LIGHT
        };
        let Some(core) = core(view) else {
            return;
        };
        unsafe {
            if let Ok(profile) = core.cast::<ICoreWebView2_13>().and_then(|c| c.Profile()) {
                let _ = profile.SetPreferredColorScheme(scheme);
            }
        }
    }

    /// WebView2 already says it is Edge.
    pub fn user_agent() -> Option<String> {
        None
    }

    pub fn has_own_store() -> bool {
        true
    }

    pub fn forget(view: PlatformWebview, answer: Sender<bool>) {
        let Some(core) = core(&view) else {
            return;
        };
        let done = ClearBrowsingDataCompletedHandler::create(Box::new(move |result| {
            let _ = answer.send(result.is_ok());
            Ok(())
        }));
        // Refused at once, `done` is dropped and nobody waits for it.
        let _ = unsafe {
            core.cast::<ICoreWebView2_13>()
                .and_then(|core| core.Profile())
                .and_then(|profile| profile.cast::<ICoreWebView2Profile2>())
                .and_then(|profile| profile.ClearBrowsingDataAll(&done))
        };
    }

    pub fn on_page_closed(view: &PlatformWebview, closed: impl Fn() + Send + 'static) {
        let Some(core) = core(view) else {
            return;
        };
        let mut token = 0;
        let handler = WindowCloseRequestedEventHandler::create(Box::new(move |_, _| {
            closed();
            Ok(())
        }));
        let _ = unsafe { core.add_WindowCloseRequested(&handler, &mut token) };
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod imp {
    use std::sync::mpsc::Sender;

    use tauri::webview::PlatformWebview;
    use webkit2gtk::{
        gio, glib, SnapshotOptions, SnapshotRegion, WebContextExt, WebViewExt,
        WebsiteDataManagerExtManual, WebsiteDataTypes,
    };

    pub fn history(view: &PlatformWebview) -> (bool, bool) {
        let view = view.inner();
        (view.can_go_back(), view.can_go_forward())
    }

    pub fn back(view: &PlatformWebview) {
        view.inner().go_back();
    }

    pub fn forward(view: &PlatformWebview) {
        view.inner().go_forward();
    }

    pub fn picture(view: PlatformWebview, answer: Sender<Option<Vec<u8>>>) {
        view.inner().snapshot(
            SnapshotRegion::Visible,
            SnapshotOptions::NONE,
            None::<&gio::Cancellable>,
            move |surface| {
                let png = surface.ok().and_then(|surface| {
                    let mut bytes = Vec::new();
                    surface.write_to_png(&mut bytes).ok()?;
                    Some(bytes)
                });
                let _ = answer.send(png);
            },
        );
    }

    /// WebKitGTK reads it from the GTK theme, which belongs to the whole
    /// process and to the person's desktop. Left alone.
    pub fn set_dark(_view: &PlatformWebview, _dark: bool) {}

    /// WebKitGTK already ends its name the way Safari does.
    pub fn user_agent() -> Option<String> {
        None
    }

    pub fn has_own_store() -> bool {
        true
    }

    pub fn forget(view: PlatformWebview, answer: Sender<bool>) {
        let store = view
            .inner()
            .context()
            .and_then(|c| c.website_data_manager());
        let Some(store) = store else {
            return;
        };
        store.clear(
            WebsiteDataTypes::ALL,
            glib::TimeSpan::from_seconds(0),
            None::<&gio::Cancellable>,
            move |result| {
                let _ = answer.send(result.is_ok());
            },
        );
    }

    pub fn on_page_closed(view: &PlatformWebview, closed: impl Fn() + Send + 'static) {
        view.inner().connect_close(move |_| closed());
    }
}

/// The Safari a macOS came with. From 26 on they share a number; an app linked
/// against an older SDK is told 26 is 16.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn safari_version(macos: i64) -> String {
    match macos {
        ..=12 => "15.6".into(),
        13 => "16.6".into(),
        14 => "17.6".into(),
        15 => "18.6".into(),
        16 => "26.0".into(),
        newer => format!("{newer}.0"),
    }
}

#[cfg(test)]
mod tests {
    use super::safari_version;

    #[test]
    fn says_the_safari_that_came_with_this_mac() {
        assert_eq!(safari_version(12), "15.6");
        assert_eq!(safari_version(14), "17.6");
        assert_eq!(safari_version(16), "26.0");
        assert_eq!(safari_version(26), "26.0");
        assert_eq!(safari_version(27), "27.0");
    }
}
