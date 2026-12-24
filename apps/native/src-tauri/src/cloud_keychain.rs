use serde::{Deserialize, Deserializer, Serialize};
use std::ffi::{c_char, CStr, CString};
const FAILURE: &str = "Cloud credential storage is unavailable. Your notes remain on this device.";
type Result<T> = std::result::Result<T, String>;
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Phase {
    Pending,
    Active,
    SignedOut,
}
fn required_option<'de, D: Deserializer<'de>>(
    d: D,
) -> std::result::Result<Option<String>, D::Error> {
    Option::<String>::deserialize(d)
}
fn present_string<'de, D: Deserializer<'de>>(
    d: D,
) -> std::result::Result<Option<String>, D::Error> {
    String::deserialize(d).map(Some)
}
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Credential {
    version: u8,
    phase: Phase,
    #[serde(deserialize_with = "required_option")]
    owner_subject: Option<String>,
    session_id: String,
    revision: String,
    #[serde(deserialize_with = "required_option")]
    refresh_token: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_string",
        skip_serializing_if = "Option::is_none"
    )]
    original_nonce: Option<String>,
}
fn uuid(value: &str) -> bool {
    uuid::Uuid::parse_str(value).is_ok_and(|id| {
        id.to_string() == value
            && id.get_version_num() == 4
            && id.get_variant() == uuid::Variant::RFC4122
    })
}
fn profile(value: &str) -> Result<()> {
    if value.len() != 43
        || !value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err(FAILURE.into());
    }
    Ok(())
}
impl Credential {
    fn validate(&self) -> Result<()> {
        let active = self.phase == Phase::Active;
        let owner = self.owner_subject.as_ref().is_some_and(|s| {
            !s.is_empty()
                && s.len() <= 256
                && s.bytes().enumerate().all(|(i, b)| {
                    b.is_ascii_alphanumeric() || (i > 0 && matches!(b, b':' | b'_' | b'-'))
                })
        });
        let token = self.refresh_token.as_ref().is_some_and(|s| {
            !s.is_empty() && s.len() <= 8192 && s.bytes().all(|b| b.is_ascii_graphic())
        });
        if self.version != 1
            || !uuid(&self.session_id)
            || !uuid(&self.revision)
            || (active && !(owner && token))
            || (!active && (self.owner_subject.is_some() || self.refresh_token.is_some()))
            || self.original_nonce.as_ref().is_some_and(|s| {
                !active
                    || s.len() != 43
                    || !s
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
            })
        {
            return Err(FAILURE.into());
        }
        Ok(())
    }
}
trait Backend {
    fn read(&self, service: &str, profile: &str) -> Result<Option<(String, String)>>;
    fn write(
        &self,
        service: &str,
        profile: &str,
        expected: Option<&str>,
        value: &str,
        revision: &str,
    ) -> Result<bool>;
    fn delete(&self, service: &str, profile: &str, expected: &str) -> Result<bool>;
}
struct Store<B> {
    service: String,
    backend: B,
}
impl<B: Backend> Store<B> {
    fn read(&self, key: &str) -> Result<Option<Credential>> {
        profile(key)?;
        let Some((raw, marker)) = self.backend.read(&self.service, key)? else {
            return Ok(None);
        };
        if raw.len() > 32768 {
            return Err(FAILURE.into());
        }
        let value: Credential = serde_json::from_str(&raw).map_err(|_| FAILURE)?;
        value.validate()?;
        if value.revision != marker {
            return Err(FAILURE.into());
        }
        Ok(Some(value))
    }
    fn write(&self, key: &str, expected: Option<&str>, value: Credential) -> Result<bool> {
        profile(key)?;
        value.validate()?;
        if expected.is_some_and(|id| !uuid(id) || id == value.revision) {
            return Err(FAILURE.into());
        }
        self.backend.write(
            &self.service,
            key,
            expected,
            &serde_json::to_string(&value).map_err(|_| FAILURE)?,
            &value.revision,
        )
    }
    fn delete(&self, key: &str, expected: &str) -> Result<bool> {
        profile(key)?;
        if !uuid(expected) {
            return Err(FAILURE.into());
        }
        self.backend.delete(&self.service, key, expected)
    }
}
extern "C" {
    fn synkies_keychain_read(
        service: *const c_char,
        profile: *const c_char,
        value: *mut *mut c_char,
        revision: *mut *mut c_char,
    ) -> i32;
    fn synkies_keychain_write(
        service: *const c_char,
        profile: *const c_char,
        expected: *const c_char,
        value: *const c_char,
        revision: *const c_char,
    ) -> i32;
    fn synkies_keychain_delete(
        service: *const c_char,
        profile: *const c_char,
        expected: *const c_char,
    ) -> i32;
    fn synkies_keychain_free(value: *mut c_char);
}
struct Native;
struct OwnedRaw(*mut c_char);
impl Drop for OwnedRaw {
    fn drop(&mut self) {
        unsafe { synkies_keychain_free(self.0) };
    }
}
fn cstring(value: &str) -> Result<CString> {
    CString::new(value).map_err(|_| FAILURE.into())
}
fn changed(status: i32) -> Result<bool> {
    match status {
        0 => Ok(true),
        1 => Ok(false),
        _ => Err(FAILURE.into()),
    }
}
impl Backend for Native {
    fn read(&self, service: &str, key: &str) -> Result<Option<(String, String)>> {
        let (service, key) = (cstring(service)?, cstring(key)?);
        let (mut raw, mut marker) = (
            OwnedRaw(std::ptr::null_mut()),
            OwnedRaw(std::ptr::null_mut()),
        );
        let status = unsafe {
            synkies_keychain_read(service.as_ptr(), key.as_ptr(), &mut raw.0, &mut marker.0)
        };
        if status == 1 {
            return Ok(None);
        }
        if status != 0 || raw.0.is_null() || marker.0.is_null() {
            return Err(FAILURE.into());
        }
        // The bounded native bridge allocates valid CStrings; OwnedRaw frees both on every exit.
        let value = unsafe { CStr::from_ptr(raw.0) }
            .to_str()
            .map_err(|_| FAILURE)?
            .to_owned();
        let tag = unsafe { CStr::from_ptr(marker.0) }
            .to_str()
            .map_err(|_| FAILURE)?
            .to_owned();
        Ok(Some((value, tag)))
    }
    fn write(
        &self,
        service: &str,
        key: &str,
        expected: Option<&str>,
        value: &str,
        revision: &str,
    ) -> Result<bool> {
        let (service, key, value, revision) = (
            cstring(service)?,
            cstring(key)?,
            cstring(value)?,
            cstring(revision)?,
        );
        let expected = expected.map(cstring).transpose()?;
        changed(unsafe {
            synkies_keychain_write(
                service.as_ptr(),
                key.as_ptr(),
                expected.as_ref().map_or(std::ptr::null(), |v| v.as_ptr()),
                value.as_ptr(),
                revision.as_ptr(),
            )
        })
    }
    fn delete(&self, service: &str, key: &str, expected: &str) -> Result<bool> {
        let (service, key, expected) = (cstring(service)?, cstring(key)?, cstring(expected)?);
        changed(unsafe {
            synkies_keychain_delete(service.as_ptr(), key.as_ptr(), expected.as_ptr())
        })
    }
}
fn native(app: &tauri::AppHandle) -> Result<Store<Native>> {
    let id = &app.config().identifier;
    if ![
        "com.peelnotes.desktop",
        "app.synkies.iphone",
        "app.synkies.iphone.dogfood",
    ]
    .contains(&id.as_str())
    {
        return Err(FAILURE.into());
    }
    Ok(Store {
        service: format!("{id}.cloud.credentials.v1"),
        backend: Native,
    })
}
#[tauri::command]
pub async fn native_cloud_credential_read(
    app: tauri::AppHandle,
    profile_id: String,
) -> Result<Option<Credential>> {
    let store = native(&app)?;
    tauri::async_runtime::spawn_blocking(move || store.read(&profile_id))
        .await
        .map_err(|_| FAILURE)?
}
#[tauri::command]
pub async fn native_cloud_credential_write(
    app: tauri::AppHandle,
    profile_id: String,
    expected_revision: Option<String>,
    record: Credential,
) -> Result<bool> {
    let store = native(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        store.write(&profile_id, expected_revision.as_deref(), record)
    })
    .await
    .map_err(|_| FAILURE)?
}
#[tauri::command]
pub async fn native_cloud_credential_delete(
    app: tauri::AppHandle,
    profile_id: String,
    expected_revision: String,
) -> Result<bool> {
    let store = native(&app)?;
    tauri::async_runtime::spawn_blocking(move || store.delete(&profile_id, &expected_revision))
        .await
        .map_err(|_| FAILURE)?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        collections::BTreeMap,
        sync::{Arc, Mutex},
    };
    #[derive(Default)]
    struct Memory(Mutex<BTreeMap<(String, String), (String, String)>>);
    impl Backend for Memory {
        fn read(&self, s: &str, p: &str) -> Result<Option<(String, String)>> {
            Ok(self.0.lock().unwrap().get(&(s.into(), p.into())).cloned())
        }
        fn write(&self, s: &str, p: &str, e: Option<&str>, v: &str, r: &str) -> Result<bool> {
            let mut data = self.0.lock().unwrap();
            let key = (s.into(), p.into());
            let found = data.get(&key).map(|(_, r)| r.as_str());
            if found != e {
                return Ok(false);
            }
            data.insert(key, (v.into(), r.into()));
            Ok(true)
        }
        fn delete(&self, s: &str, p: &str, e: &str) -> Result<bool> {
            let mut data = self.0.lock().unwrap();
            let key = (s.into(), p.into());
            if data.get(&key).map(|(_, r)| r.as_str()) != Some(e) {
                return Ok(false);
            }
            data.remove(&key);
            Ok(true)
        }
    }
    fn value(phase: Phase) -> Credential {
        let active = phase == Phase::Active;
        Credential {
            version: 1,
            phase,
            owner_subject: active.then(|| "synthetic-owner".into()),
            session_id: uuid::Uuid::new_v4().to_string(),
            revision: uuid::Uuid::new_v4().to_string(),
            refresh_token: active.then(|| "synthetic-refresh-only".into()),
            original_nonce: None,
        }
    }
    fn key() -> String {
        "p".repeat(43)
    }
    #[test]
    fn revisions_scope_and_signout_fences_preserve_newer_credentials() {
        let store = Store {
            service: "synthetic-service".into(),
            backend: Memory::default(),
        };
        let pending = value(Phase::Pending);
        assert!(store.write(&key(), None, pending.clone()).unwrap());
        let active = value(Phase::Active);
        assert!(store
            .write(&key(), Some(&pending.revision), active.clone())
            .unwrap());
        assert!(!store.write(&key(), None, value(Phase::Active)).unwrap());
        assert!(!store.delete(&key(), &pending.revision).unwrap());
        assert!(!store
            .write(&key(), Some(&pending.revision), value(Phase::Active))
            .unwrap());
        let signed_out = value(Phase::SignedOut);
        assert!(store
            .write(&key(), Some(&active.revision), signed_out.clone())
            .unwrap());
        assert!(!store
            .write(&key(), Some(&active.revision), value(Phase::Active))
            .unwrap());
        assert!(store.read(&key()).unwrap() == Some(signed_out.clone()));
        assert!(store.read(&"q".repeat(43)).unwrap().is_none());
        assert!(store.delete(&key(), &signed_out.revision).unwrap());
        assert!(store.read(&key()).unwrap().is_none());
    }
    #[test]
    fn concurrent_conditional_updates_have_one_winner() {
        let store = Arc::new(Store {
            service: "synthetic-service".into(),
            backend: Memory::default(),
        });
        let initial = value(Phase::Pending);
        assert!(store.write(&key(), None, initial.clone()).unwrap());
        let threads: Vec<_> = (0..2)
            .map(|_| {
                let store = store.clone();
                let rev = initial.revision.clone();
                std::thread::spawn(move || {
                    store
                        .write(&key(), Some(&rev), value(Phase::Active))
                        .unwrap()
                })
            })
            .collect();
        assert_eq!(
            threads
                .into_iter()
                .map(|t| usize::from(t.join().unwrap()))
                .sum::<usize>(),
            1
        );
    }
    #[test]
    fn malformed_secret_record_and_revision_marker_refuse_without_replacement() {
        let store = Store {
            service: "synthetic-service".into(),
            backend: Memory::default(),
        };
        let good = value(Phase::Active);
        let raw = serde_json::to_string(&good).unwrap();
        for altered in [
            raw.replace("\"version\":1", "\"version\":2"),
            raw.replace("\"ownerSubject\":\"synthetic-owner\",", ""),
            raw.replace("\"phase\":\"active\"", "\"phase\":\"pending\""),
            raw.replace("synthetic-refresh-only", "invalid credential space"),
            format!("{{\"unknown\":true,{}", &raw[1..]),
        ] {
            store.backend.0.lock().unwrap().insert(
                (store.service.clone(), key()),
                (altered, good.revision.clone()),
            );
            assert!(store.read(&key()).is_err());
        }
        store.backend.0.lock().unwrap().insert(
            (store.service.clone(), key()),
            (raw, uuid::Uuid::new_v4().to_string()),
        );
        assert!(store.read(&key()).is_err());
        let mut bad = good.clone();
        bad.revision = bad.revision.to_uppercase();
        assert!(store.write(&key(), None, bad).is_err());
        let mut bad = good.clone();
        bad.revision = "00000000-0000-4000-0000-000000000000".into();
        assert!(store.write(&key(), None, bad).is_err());
        let mut bad = good.clone();
        bad.session_id = "00000000-0000-4000-0000-000000000000".into();
        assert!(store.write(&key(), None, bad).is_err());
        assert!(store.read("foreign").is_err());
    }
    #[test]
    fn inactive_records_cannot_hide_a_secret_and_updates_require_a_fresh_marker() {
        let store = Store {
            service: "synthetic-service".into(),
            backend: Memory::default(),
        };
        let mut bad = value(Phase::SignedOut);
        bad.refresh_token = Some("synthetic-only".into());
        assert!(store.write(&key(), None, bad).is_err());
        let good = value(Phase::Pending);
        assert!(store
            .write(&key(), Some(&good.revision), good.clone())
            .is_err());
        let raw = serde_json::to_value(&good).unwrap();
        let mut missing = raw.as_object().unwrap().clone();
        missing.remove("ownerSubject");
        assert!(serde_json::from_value::<Credential>(serde_json::Value::Object(missing)).is_err());
    }
    #[test]
    #[ignore = "Opt-in owned synthetic Mac Keychain fixture; never opens real app credentials"]
    fn apple_keychain_revision_fixture() {
        struct Cleanup {
            service: String,
            profile: String,
        }
        impl Drop for Cleanup {
            fn drop(&mut self) {
                if let Ok(Some((_, marker))) = Native.read(&self.service, &self.profile) {
                    let _ = Native.delete(&self.service, &self.profile, &marker);
                }
            }
        }
        let cleanup = Cleanup {
            service: format!("com.synkies.synthetic-keychain.{}", uuid::Uuid::new_v4()),
            profile: key(),
        };
        let store = Store {
            service: cleanup.service.clone(),
            backend: Native,
        };
        assert!(store
            .read(&cleanup.profile)
            .expect("Synthetic Keychain access unavailable")
            .is_none());
        let pending = value(Phase::Pending);
        assert!(store
            .write(&cleanup.profile, None, pending.clone())
            .expect("Synthetic Keychain insert unavailable"));
        let active = value(Phase::Active);
        assert!(store
            .write(&cleanup.profile, Some(&pending.revision), active.clone())
            .expect("Synthetic Keychain update unavailable"));
        assert!(!store
            .delete(&cleanup.profile, &pending.revision)
            .expect("Synthetic Keychain stale delete unavailable"));
        assert!(store.read(&cleanup.profile).unwrap() == Some(active.clone()));
        let tombstone = value(Phase::SignedOut);
        assert!(store
            .write(&cleanup.profile, Some(&active.revision), tombstone.clone())
            .unwrap());
        assert!(!store
            .write(
                &cleanup.profile,
                Some(&active.revision),
                value(Phase::Active)
            )
            .unwrap());
        assert!(store.read(&cleanup.profile).unwrap() == Some(tombstone.clone()));
        assert!(store.delete(&cleanup.profile, &tombstone.revision).unwrap());
        assert!(store.read(&cleanup.profile).unwrap().is_none());
    }
    #[test]
    fn active_nonce_roundtrip_preserves_legacy_records() {
        let store = Store {
            service: "synthetic-nonce".into(),
            backend: Memory::default(),
        };
        let legacy = value(Phase::Active);
        assert!(serde_json::to_value(&legacy)
            .unwrap()
            .get("originalNonce")
            .is_none());
        assert!(store.write(&key(), None, legacy.clone()).unwrap());
        let mut next = value(Phase::Active);
        next.original_nonce = Some("n".repeat(43));
        assert!(store
            .write(&key(), Some(&legacy.revision), next.clone())
            .unwrap());
        assert!(store.read(&key()).unwrap() == Some(next));
    }
    #[test]
    fn nonce_presence_is_active_only_and_never_null() {
        for phase in [Phase::Pending, Phase::SignedOut] {
            let mut c = value(phase);
            c.original_nonce = Some("n".repeat(43));
            assert!(c.validate().is_err());
        }
        for nonce in [
            "".to_string(),
            "n".repeat(42),
            "n".repeat(44),
            "bad nonce".into(),
        ] {
            let mut c = value(Phase::Active);
            c.original_nonce = Some(nonce);
            assert!(c.validate().is_err());
        }
        for nonce in [serde_json::Value::Null, serde_json::json!(17)] {
            let mut c = serde_json::to_value(value(Phase::Active)).unwrap();
            c["originalNonce"] = nonce;
            assert!(serde_json::from_value::<Credential>(c).is_err());
        }
    }
}
