// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//! Where exchange keys, wallet keys and AI keys are kept on this computer.
//!
//! Windows and Linux: Credential Manager and the Secret Service, through the
//! `keyring` crate. macOS has two keychains, and the difference between them is
//! the whole reason for this module.
//!
//! THE LOGIN KEYCHAIN is a file. Every item in it carries its own list of the
//! programs that may read it, and any program that is not on an item's list
//! makes macOS ask for the login password, once per item. An app that reads
//! eight items at start asks eight times. `keyring` only knows this one, and
//! up to 0.10 it is where everything was stored.
//!
//! THE DATA PROTECTION KEYCHAIN has no such lists and never asks. An item
//! belongs to an access group, macOS lets in the apps whose signature carries
//! that group and answers everyone else "not found". Ours is the one in
//! Entitlements.plist, authorised by the embedded provisioning profile, so it
//! holds for every signed release and for nothing else. That is also the
//! stricter rule: another program cannot even raise the question.
//!
//! So on macOS items live in the data protection keychain, and one that is
//! still in the login keychain moves the first time it is touched. The rules
//! of the move, since these are keys people cannot always get back:
//!
//!   * The old copy goes only after the new one has been read back.
//!   * A keychain that fails is an error, never "there is no key". The
//!     frontend treats absence as permission to start over.
//!   * A delete removes the old copy first. The other order could leave one
//!     behind that comes back on the next read.
//!
//! A build without the entitlement (`tauri dev`, a build from source) is
//! refused by the data protection keychain with one specific status, and stays
//! on the login keychain as before.

use std::sync::Mutex;

/// Debug builds keep their own keys. macOS sees every one of them as a
/// different program from the installed app, so while they shared a name, each
/// asked for the password to open what the other had saved.
#[cfg(not(debug_assertions))]
const SERVICE: &str = "finance.pairlens.desktop";
#[cfg(debug_assertions)]
const SERVICE: &str = "finance.pairlens.desktop.dev";

#[derive(Debug, PartialEq)]
enum StoreError {
    /// This build may not use the store at all. A property of its signature,
    /// so it is the same answer for as long as the process runs.
    #[cfg(any(target_os = "macos", test))]
    NotEntitled,
    Failed(String),
}

impl From<StoreError> for String {
    fn from(error: StoreError) -> Self {
        match error {
            #[cfg(any(target_os = "macos", test))]
            StoreError::NotEntitled => {
                String::from("this build has no access to the data protection keychain")
            }
            StoreError::Failed(message) => message,
        }
    }
}

type StoreResult<T> = Result<T, StoreError>;

/// One place that can hold secrets. `Ok(None)` from `read` means the store
/// answered and has no such item. `delete` succeeds when there is nothing left
/// to delete.
trait Store {
    fn read(&self, key: &str) -> StoreResult<Option<String>>;
    fn write(&self, key: &str, value: &str) -> StoreResult<()>;
    fn delete(&self, key: &str) -> StoreResult<()>;
}

/// `current`, with whatever is still in `old` moving over as it is used.
#[cfg(any(target_os = "macos", test))]
struct Moving<Current, Old> {
    current: Current,
    old: Old,
}

#[cfg(any(target_os = "macos", test))]
impl<Current: Store, Old: Store> Moving<Current, Old> {
    /// True when `value` is in `current` and nowhere else.
    fn settle(&self, key: &str, value: &str) -> bool {
        if self.current.write(key, value).is_err() {
            return false;
        }
        match self.current.read(key) {
            Ok(Some(stored)) if stored == value => self.old.delete(key).is_ok(),
            _ => {
                // It would shadow the good copy on the next read.
                let _ = self.current.delete(key);
                false
            }
        }
    }
}

#[cfg(any(target_os = "macos", test))]
impl<Current: Store, Old: Store> Store for Moving<Current, Old> {
    fn read(&self, key: &str) -> StoreResult<Option<String>> {
        match self.current.read(key) {
            Ok(Some(value)) => return Ok(Some(value)),
            Ok(None) => {}
            Err(StoreError::NotEntitled) => return self.old.read(key),
            Err(error) => return Err(error),
        }
        let Some(value) = self.old.read(key)? else {
            return Ok(None);
        };
        // A move that does not work out costs nothing now: the value is in
        // hand, the old copy is still there, and the next read tries again.
        self.settle(key, &value);
        Ok(Some(value))
    }

    fn write(&self, key: &str, value: &str) -> StoreResult<()> {
        match self.current.write(key, value) {
            Ok(()) => {
                // Outdated from this moment. Reads no longer see it, and
                // `delete` insists on removing it.
                let _ = self.old.delete(key);
                Ok(())
            }
            Err(StoreError::NotEntitled) => self.old.write(key, value),
            Err(error) => Err(error),
        }
    }

    fn delete(&self, key: &str) -> StoreResult<()> {
        self.old.delete(key)?;
        match self.current.delete(key) {
            Err(StoreError::NotEntitled) => Ok(()),
            other => other,
        }
    }
}

// ── The OS stores ───────────────────────────────────────────────────

/// Credential Manager, the Secret Service, or the macOS login keychain.
struct Keyring;

impl Keyring {
    fn entry(key: &str) -> StoreResult<keyring::Entry> {
        keyring::Entry::new(SERVICE, key).map_err(|e| StoreError::Failed(e.to_string()))
    }
}

impl Store for Keyring {
    fn read(&self, key: &str) -> StoreResult<Option<String>> {
        match Self::entry(key)?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(StoreError::Failed(e.to_string())),
        }
    }

    fn write(&self, key: &str, value: &str) -> StoreResult<()> {
        Self::entry(key)?
            .set_password(value)
            .map_err(|e| StoreError::Failed(e.to_string()))
    }

    #[cfg(not(target_os = "macos"))]
    fn delete(&self, key: &str) -> StoreResult<()> {
        match Self::entry(key)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(StoreError::Failed(e.to_string())),
        }
    }

    /// Not `delete_credential`: that one reads the secret on its way to the
    /// item, which is a password prompt, and then ignores whether the delete
    /// worked.
    #[cfg(target_os = "macos")]
    fn delete(&self, key: &str) -> StoreResult<()> {
        macos::delete_from_login_keychain(key)
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use super::{Store, StoreError, StoreResult, SERVICE};

    use core_foundation::base::{CFType, TCFType};
    use core_foundation::boolean::CFBoolean;
    use core_foundation::data::CFData;
    use core_foundation::dictionary::CFDictionary;
    use core_foundation::string::{CFString, CFStringRef};
    use security_framework::base::Error as SfError;
    use security_framework::os::macos::keychain::{SecKeychain, SecPreferencesDomain};
    use security_framework::os::macos::keychain_item::SecKeychainItem;
    use security_framework_sys::access_control::kSecAttrAccessibleAfterFirstUnlock;
    use security_framework_sys::base::{errSecDuplicateItem, errSecItemNotFound, errSecSuccess};
    use security_framework_sys::item::{
        kSecAttrAccount, kSecAttrService, kSecClass, kSecClassGenericPassword, kSecReturnData,
        kSecUseDataProtectionKeychain, kSecValueData,
    };
    use security_framework_sys::keychain::SecKeychainFindGenericPassword;
    use security_framework_sys::keychain_item::{
        SecItemAdd, SecItemCopyMatching, SecItemDelete, SecItemUpdate, SecKeychainItemDelete,
    };

    /// `errSecMissingEntitlement`, from Apple's SecBase.h.
    const ERR_MISSING_ENTITLEMENT: i32 = -34018;

    #[link(name = "Security", kind = "framework")]
    extern "C" {
        static kSecAttrAccessible: CFStringRef;
    }

    fn check(status: i32) -> StoreResult<()> {
        if status == errSecSuccess {
            return Ok(());
        }
        if status == ERR_MISSING_ENTITLEMENT {
            return Err(StoreError::NotEntitled);
        }
        let error = SfError::from_code(status);
        let detail = error
            .message()
            .unwrap_or_else(|| String::from("no description"));
        Err(StoreError::Failed(format!("{detail} (OSStatus {status})")))
    }

    fn string(constant: CFStringRef) -> CFString {
        // SAFETY: every caller passes one of the Security framework's constant
        // strings, which live as long as the process.
        unsafe { CFString::wrap_under_get_rule(constant) }
    }

    type Attributes = Vec<(CFString, CFType)>;

    /// The attributes that name one item. `kSecUseDataProtectionKeychain` is on
    /// every query: without it macOS looks in both keychains, and a delete
    /// meant for one would empty the other.
    fn item(key: &str) -> Attributes {
        // SAFETY: reading the framework's constants.
        unsafe {
            vec![
                (
                    string(kSecClass),
                    string(kSecClassGenericPassword).into_CFType(),
                ),
                (
                    string(kSecAttrService),
                    CFString::new(SERVICE).into_CFType(),
                ),
                (string(kSecAttrAccount), CFString::new(key).into_CFType()),
                (
                    string(kSecUseDataProtectionKeychain),
                    CFBoolean::true_value().into_CFType(),
                ),
            ]
        }
    }

    pub struct DataProtectionKeychain;

    impl Store for DataProtectionKeychain {
        fn read(&self, key: &str) -> StoreResult<Option<String>> {
            let mut query = item(key);
            // SAFETY: reading the framework's constants.
            unsafe {
                query.push((
                    string(kSecReturnData),
                    CFBoolean::true_value().into_CFType(),
                ));
            }
            let query = CFDictionary::from_CFType_pairs(&query);
            let mut found = std::ptr::null();
            // SAFETY: `query` outlives the call, and `found` is only read after
            // a success.
            let status = unsafe { SecItemCopyMatching(query.as_concrete_TypeRef(), &mut found) };
            if status == errSecItemNotFound {
                return Ok(None);
            }
            check(status)?;
            if found.is_null() {
                return Err(StoreError::Failed(String::from("the item has no data")));
            }
            // SAFETY: a success hands over one reference, and `downcast_into`
            // checks that it is the CFData that kSecReturnData promises.
            let data = unsafe { CFType::wrap_under_create_rule(found) }
                .downcast_into::<CFData>()
                .ok_or_else(|| StoreError::Failed(String::from("the item is not data")))?;
            String::from_utf8(data.bytes().to_vec())
                .map(Some)
                .map_err(|_| StoreError::Failed(String::from("the item is not text")))
        }

        fn write(&self, key: &str, value: &str) -> StoreResult<()> {
            let data = CFData::from_buffer(value.as_bytes());
            let mut attributes = item(key);
            // SAFETY: reading the framework's constants.
            unsafe {
                // Readable from the first login after a restart, so a bot keeps
                // trading while the screen is locked. Never synced: that takes
                // kSecAttrSynchronizable, which nothing here sets.
                attributes.push((
                    string(kSecAttrAccessible),
                    string(kSecAttrAccessibleAfterFirstUnlock).into_CFType(),
                ));
                attributes.push((string(kSecValueData), data.as_CFType()));
            }
            let attributes = CFDictionary::from_CFType_pairs(&attributes);
            // SAFETY: the dictionary outlives the call, and a null result
            // pointer means "do not return the item".
            let status =
                unsafe { SecItemAdd(attributes.as_concrete_TypeRef(), std::ptr::null_mut()) };
            if status != errSecDuplicateItem {
                return check(status);
            }
            let query = CFDictionary::from_CFType_pairs(&item(key));
            // SAFETY: reading the framework's constants.
            let change = unsafe {
                CFDictionary::from_CFType_pairs(&[(string(kSecValueData), data.as_CFType())])
            };
            // SAFETY: both dictionaries outlive the call.
            check(unsafe {
                SecItemUpdate(query.as_concrete_TypeRef(), change.as_concrete_TypeRef())
            })
        }

        fn delete(&self, key: &str) -> StoreResult<()> {
            let query = CFDictionary::from_CFType_pairs(&item(key));
            // SAFETY: the dictionary outlives the call.
            let status = unsafe { SecItemDelete(query.as_concrete_TypeRef()) };
            if status == errSecItemNotFound {
                return Ok(());
            }
            check(status)
        }
    }

    /// Looks for the item without asking for its data, so macOS has nothing to
    /// ask the user about.
    pub fn find_in_login_keychain(key: &str) -> StoreResult<Option<SecKeychainItem>> {
        let keychain = SecKeychain::default_for_domain(SecPreferencesDomain::User)
            .map_err(|e| StoreError::Failed(e.to_string()))?;
        let mut found = std::ptr::null_mut();
        // SAFETY: the strings are passed with their lengths, null length and
        // data pointers mean "no data", and `found` is only read after a
        // success.
        let status = unsafe {
            SecKeychainFindGenericPassword(
                keychain.as_CFTypeRef(),
                SERVICE.len() as u32,
                SERVICE.as_ptr().cast(),
                key.len() as u32,
                key.as_ptr().cast(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                &mut found,
            )
        };
        if status == errSecItemNotFound {
            return Ok(None);
        }
        check(status)?;
        // SAFETY: a success hands over one reference to the item.
        Ok(Some(unsafe {
            SecKeychainItem::wrap_under_create_rule(found)
        }))
    }

    pub fn delete_from_login_keychain(key: &str) -> StoreResult<()> {
        let Some(found) = find_in_login_keychain(key)? else {
            return Ok(());
        };
        // SAFETY: `found` is alive.
        check(unsafe { SecKeychainItemDelete(found.as_concrete_TypeRef()) })
    }
}

#[cfg(target_os = "macos")]
fn store() -> impl Store {
    Moving {
        current: macos::DataProtectionKeychain,
        old: Keyring,
    }
}

#[cfg(not(target_os = "macos"))]
fn store() -> impl Store {
    Keyring
}

/// One operation at a time. Every window reads the same items at start, and
/// the second one has to find the item already moved, not raise the same
/// prompt again.
static TURN: Mutex<()> = Mutex::new(());

async fn with_store<T: Send + 'static>(
    work: impl FnOnce(&dyn Store) -> StoreResult<T> + Send + 'static,
) -> Result<T, String> {
    // Any of these can block: the Secret Service goes over D-Bus, and the login
    // keychain may be waiting for a password.
    tauri::async_runtime::spawn_blocking(move || {
        let _turn = TURN.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        work(&store()).map_err(String::from)
    })
    .await
    .map_err(|e| e.to_string())?
}

// ── Commands ────────────────────────────────────────────────────────
//
// The frontend reaches these through `apps/terminal/src/lib/keychain.ts`.

#[tauri::command]
pub async fn keychain_set(key: String, value: String) -> Result<(), String> {
    with_store(move |store| store.write(&key, &value)).await
}

#[tauri::command]
pub async fn keychain_get(key: String) -> Result<Option<String>, String> {
    with_store(move |store| store.read(&key)).await
}

#[tauri::command]
pub async fn keychain_delete(key: String) -> Result<(), String> {
    with_store(move |store| store.delete(&key)).await
}

#[cfg(test)]
mod tests {
    use super::{Moving, Store, StoreError, StoreResult};

    use std::cell::{Cell, RefCell};
    use std::collections::HashMap;

    /// A keychain that remembers what was asked of it. `prompts` counts reads
    /// that found something: each of those can cost the user a password.
    #[derive(Default)]
    struct Fake {
        items: RefCell<HashMap<String, String>>,
        prompts: Cell<usize>,
        entitled: Option<bool>,
        read_fails: bool,
        write_fails: bool,
        delete_fails: bool,
        garbles: bool,
    }

    impl Fake {
        fn with(key: &str, value: &str) -> Self {
            let fake = Self::default();
            fake.items.borrow_mut().insert(key.into(), value.into());
            fake
        }

        fn has(&self, key: &str) -> Option<String> {
            self.items.borrow().get(key).cloned()
        }

        fn gate(&self, fails: bool) -> StoreResult<()> {
            if self.entitled == Some(false) {
                return Err(StoreError::NotEntitled);
            }
            if fails {
                return Err(StoreError::Failed("refused".into()));
            }
            Ok(())
        }
    }

    impl Store for Fake {
        fn read(&self, key: &str) -> StoreResult<Option<String>> {
            self.gate(self.read_fails)?;
            let found = self.has(key);
            if found.is_some() {
                self.prompts.set(self.prompts.get() + 1);
            }
            Ok(found)
        }

        fn write(&self, key: &str, value: &str) -> StoreResult<()> {
            self.gate(self.write_fails)?;
            let stored = if self.garbles { "garbled" } else { value };
            self.items.borrow_mut().insert(key.into(), stored.into());
            Ok(())
        }

        fn delete(&self, key: &str) -> StoreResult<()> {
            self.gate(self.delete_fails)?;
            self.items.borrow_mut().remove(key);
            Ok(())
        }
    }

    fn found(value: &str) -> StoreResult<Option<String>> {
        Ok(Some(value.into()))
    }

    #[test]
    fn an_item_moves_on_its_first_read_and_is_never_asked_for_again() {
        let store = Moving {
            current: Fake::default(),
            old: Fake::with("cred:1", "key"),
        };
        for _ in 0..3 {
            assert_eq!(store.read("cred:1"), found("key"));
        }
        assert_eq!(store.old.prompts.get(), 1);
        assert_eq!(store.old.has("cred:1"), None);
        assert_eq!(store.current.has("cred:1").as_deref(), Some("key"));
    }

    #[test]
    fn a_new_item_never_touches_the_login_keychain() {
        let store = Moving {
            current: Fake::default(),
            old: Fake::default(),
        };
        assert_eq!(store.write("cred:1", "key"), Ok(()));
        assert_eq!(store.read("cred:1"), found("key"));
        assert_eq!(store.old.has("cred:1"), None);
        assert_eq!(store.read("cred:2"), Ok(None));
        assert_eq!(store.old.prompts.get(), 0);
    }

    #[test]
    fn a_write_replaces_a_copy_that_has_not_moved_yet_without_reading_it() {
        let store = Moving {
            current: Fake::default(),
            old: Fake::with("cred:1", "before"),
        };
        assert_eq!(store.write("cred:1", "after"), Ok(()));
        assert_eq!(store.read("cred:1"), found("after"));
        assert_eq!(store.old.has("cred:1"), None);
        assert_eq!(store.old.prompts.get(), 0);
    }

    #[test]
    fn the_old_copy_stays_until_the_new_one_reads_back() {
        for current in [
            Fake {
                write_fails: true,
                ..Fake::default()
            },
            Fake {
                garbles: true,
                ..Fake::default()
            },
        ] {
            let store = Moving {
                current,
                old: Fake::with("cred:1", "key"),
            };
            assert_eq!(store.read("cred:1"), found("key"));
            assert_eq!(store.old.has("cred:1").as_deref(), Some("key"));
            // Nothing wrong is left behind to be read next time.
            assert_eq!(store.current.has("cred:1"), None);
        }
    }

    #[test]
    fn an_old_copy_that_cannot_be_removed_is_outlived_by_the_new_one() {
        let store = Moving {
            current: Fake::default(),
            old: Fake {
                delete_fails: true,
                ..Fake::with("cred:1", "before")
            },
        };
        assert_eq!(store.read("cred:1"), found("before"));
        assert_eq!(store.write("cred:1", "after"), Ok(()));
        assert_eq!(store.read("cred:1"), found("after"));
        // Reporting success here would bring "before" back on the next read.
        assert!(store.delete("cred:1").is_err());
        assert_eq!(store.read("cred:1"), found("after"));
    }

    #[test]
    fn a_keychain_that_fails_is_an_error_and_not_an_absent_key() {
        let current_fails = Moving {
            current: Fake {
                read_fails: true,
                ..Fake::default()
            },
            old: Fake::with("cred:1", "key"),
        };
        assert!(current_fails.read("cred:1").is_err());

        let old_fails = Moving {
            current: Fake::default(),
            old: Fake {
                read_fails: true,
                ..Fake::with("cred:1", "key")
            },
        };
        assert!(old_fails.read("cred:1").is_err());
    }

    #[test]
    fn a_delete_removes_both_copies() {
        let store = Moving {
            current: Fake::with("cred:1", "after"),
            old: Fake::with("cred:1", "before"),
        };
        assert_eq!(store.delete("cred:1"), Ok(()));
        assert_eq!(store.read("cred:1"), Ok(None));
        assert_eq!(store.delete("cred:1"), Ok(()));
        assert_eq!(store.old.prompts.get(), 0);
    }

    #[test]
    fn a_build_without_the_entitlement_stays_on_the_login_keychain() {
        let store = Moving {
            current: Fake {
                entitled: Some(false),
                ..Fake::default()
            },
            old: Fake::with("cred:1", "key"),
        };
        assert_eq!(store.read("cred:1"), found("key"));
        assert_eq!(store.old.has("cred:1").as_deref(), Some("key"));
        assert_eq!(store.write("cred:2", "other"), Ok(()));
        assert_eq!(store.read("cred:2"), found("other"));
        assert_eq!(store.delete("cred:1"), Ok(()));
        assert_eq!(store.read("cred:1"), Ok(None));
    }
}

/// The same store on the real macOS keychains, with made-up keys.
///
/// Each test is one step of `scripts/macos-check/keychain.sh`, which runs them
/// in order from apps that are signed differently. On their own they mean
/// nothing, so a plain `cargo test` leaves them out.
#[cfg(all(test, target_os = "macos"))]
mod on_a_mac {
    use super::macos::{find_in_login_keychain, DataProtectionKeychain};
    use super::{store, Keyring, Store, StoreError};

    use security_framework::os::macos::keychain::SecKeychain;

    const OURS: &str = "selftest:ours";
    const STRANGERS: &str = "selftest:strangers";

    fn in_login_keychain(key: &str) -> bool {
        find_in_login_keychain(key).unwrap().is_some()
    }

    #[test]
    #[ignore = "a step of keychain.sh"]
    fn step_1_an_unsigned_build_uses_the_login_keychain() {
        let _no_prompts = SecKeychain::disable_user_interaction().unwrap();
        assert_eq!(
            DataProtectionKeychain.write(STRANGERS, "theirs"),
            Err(StoreError::NotEntitled)
        );
        store().write(STRANGERS, "theirs").unwrap();
        assert!(in_login_keychain(STRANGERS));
        assert_eq!(store().read(STRANGERS), Ok(Some("theirs".into())));
    }

    #[test]
    #[ignore = "a step of keychain.sh"]
    fn step_2_the_signed_app_moves_what_it_finds() {
        let _no_prompts = SecKeychain::disable_user_interaction().unwrap();
        // What a run that failed halfway may have left.
        for key in [OURS, STRANGERS] {
            DataProtectionKeychain.delete(key).unwrap();
        }
        Keyring.write(OURS, "ours").unwrap();
        assert!(in_login_keychain(OURS));
        assert_eq!(store().read(OURS), Ok(Some("ours".into())));
        assert!(!in_login_keychain(OURS));
        assert_eq!(DataProtectionKeychain.read(OURS), Ok(Some("ours".into())));

        // Saved by another program: reading it is a password prompt, which is
        // refused here. That has to come out as an error, with the item where
        // it was.
        assert!(store().read(STRANGERS).is_err());
        assert!(in_login_keychain(STRANGERS));
        assert_eq!(DataProtectionKeychain.read(STRANGERS), Ok(None));

        // Replacing it does not need its value, so there is nothing to ask.
        store().write(STRANGERS, "replaced").unwrap();
        assert!(!in_login_keychain(STRANGERS));
        assert_eq!(store().read(STRANGERS), Ok(Some("replaced".into())));
        store().write(STRANGERS, "again").unwrap();
        assert_eq!(store().read(STRANGERS), Ok(Some("again".into())));
    }

    #[test]
    #[ignore = "a step of keychain.sh"]
    fn step_3_an_unsigned_build_cannot_see_them() {
        let _no_prompts = SecKeychain::disable_user_interaction().unwrap();
        assert_eq!(store().read(OURS), Ok(None));
        assert_eq!(store().read(STRANGERS), Ok(None));
    }

    #[test]
    #[ignore = "a step of keychain.sh"]
    fn step_4_the_next_version_reads_and_deletes_them() {
        let _no_prompts = SecKeychain::disable_user_interaction().unwrap();
        assert_eq!(store().read(OURS), Ok(Some("ours".into())));
        assert_eq!(store().read(STRANGERS), Ok(Some("again".into())));
        for key in [OURS, STRANGERS] {
            store().delete(key).unwrap();
            assert_eq!(store().read(key), Ok(None));
            // Nothing left to delete is not a failure.
            store().delete(key).unwrap();
        }
    }
}
