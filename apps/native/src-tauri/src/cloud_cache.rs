use rusqlite::{params, Connection, OpenFlags, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};

const MAX_SAFE: u64 = 9_007_199_254_740_991;
const STORAGE_ERROR: &str =
    "Native Cloud draft storage is unavailable. Your latest draft has not been retained.";
const REQUEST_ERROR: &str = "Invalid native Cloud storage request.";
type Result<T> = std::result::Result<T, String>;
fn unavailable(_: impl std::fmt::Debug) -> String {
    STORAGE_ERROR.into()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Scope {
    version: u8,
    owner_subject: String,
    collection_id: String,
    mode_generation: u64,
}
fn valid_id(value: &str, limit: usize, subject: bool) -> bool {
    !value.is_empty()
        && value.len() <= limit
        && (!subject
            || value
                .bytes()
                .next()
                .is_some_and(|c| c.is_ascii_alphanumeric()))
        && value.bytes().all(|c| {
            c.is_ascii_alphanumeric() || c == b'-' || (subject && (c == b'_' || c == b':'))
        })
}
impl Scope {
    fn key(&self) -> Result<String> {
        if self.version != 1
            || !valid_id(&self.owner_subject, 256, true)
            || !valid_id(&self.collection_id, 128, false)
            || self.mode_generation == 0
            || self.mode_generation > MAX_SAFE
        {
            return Err(REQUEST_ERROR.into());
        }
        serde_json::to_string(self).map_err(unavailable)
    }
}
fn state_json(scope: &Scope, note_id: &str, state: &Value) -> Result<String> {
    let fields = [
        "version",
        "collectionId",
        "noteId",
        "generation",
        "baseRevision",
        "base",
        "current",
        "pending",
        "inFlight",
        "observed",
        "conflict",
    ];
    let object = state.as_object().ok_or(REQUEST_ERROR)?;
    let generation = state
        .get("generation")
        .and_then(Value::as_u64)
        .ok_or(REQUEST_ERROR)?;
    if !valid_id(note_id, 128, false)
        || object.len() != fields.len()
        || fields.iter().any(|key| !object.contains_key(*key))
        || state["version"] != 2
        || state["collectionId"] != scope.collection_id
        || state["noteId"] != note_id
        || generation == 0
        || generation > MAX_SAFE
    {
        return Err(REQUEST_ERROR.into());
    }
    let encoded = serde_json::to_string(state).map_err(unavailable)?;
    if encoded.len() > 16 * 1024 * 1024 {
        return Err(REQUEST_ERROR.into());
    }
    Ok(encoded)
}

struct Cache {
    connection: Connection,
    path: PathBuf,
    #[cfg(unix)]
    identity: (u64, u64),
}
impl Cache {
    fn open(path: &Path, create: bool) -> Result<Self> {
        if create {
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent).map_err(unavailable)?;
            }
        }
        let connection = Connection::open_with_flags(
            path,
            OpenFlags::SQLITE_OPEN_READ_WRITE
                | if create {
                    OpenFlags::SQLITE_OPEN_CREATE
                } else {
                    OpenFlags::empty()
                },
        )
        .map_err(unavailable)?;
        connection
            .busy_timeout(std::time::Duration::from_secs(3))
            .map_err(unavailable)?;
        let version: u32 = connection
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .map_err(unavailable)?;
        let tables: Vec<String> = connection
            .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
            .map_err(unavailable)?
            .query_map([], |r| r.get(0))
            .map_err(unavailable)?
            .collect::<rusqlite::Result<_>>()
            .map_err(unavailable)?;
        if !(version == 0 && tables.is_empty()
            || version == 1 && tables == ["cloud_drafts", "cloud_meta"])
        {
            return Err(STORAGE_ERROR.into());
        }
        if !tables.is_empty() {
            let schema: i64 = connection
                .query_row("SELECT version FROM cloud_meta WHERE id=1", [], |r| {
                    r.get(0)
                })
                .map_err(unavailable)?;
            if schema != 1 {
                return Err(STORAGE_ERROR.into());
            }
        }
        connection
            .execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;")
            .map_err(unavailable)?;
        let mode: String = connection
            .query_row("PRAGMA journal_mode", [], |r| r.get(0))
            .map_err(unavailable)?;
        let synchronous: i64 = connection
            .query_row("PRAGMA synchronous", [], |r| r.get(0))
            .map_err(unavailable)?;
        if mode != "wal" || synchronous != 2 {
            return Err(STORAGE_ERROR.into());
        }
        if tables.is_empty() {
            connection.execute_batch("BEGIN IMMEDIATE; CREATE TABLE cloud_meta(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL); INSERT INTO cloud_meta VALUES(1,1); CREATE TABLE cloud_drafts(scope TEXT NOT NULL, note_id TEXT NOT NULL, generation INTEGER NOT NULL, state TEXT NOT NULL, PRIMARY KEY(scope,note_id)); PRAGMA user_version=1; COMMIT;").map_err(unavailable)?;
        }
        #[cfg(unix)]
        let identity = {
            use std::os::unix::fs::MetadataExt;
            let m = std::fs::metadata(path).map_err(unavailable)?;
            (m.dev(), m.ino())
        };
        Ok(Self {
            connection,
            path: path.into(),
            #[cfg(unix)]
            identity,
        })
    }
    fn check_file(&self) -> Result<()> {
        let metadata = std::fs::metadata(&self.path).map_err(unavailable)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            if (metadata.dev(), metadata.ino()) != self.identity {
                return Err(STORAGE_ERROR.into());
            }
        }
        if !metadata.is_file() {
            return Err(STORAGE_ERROR.into());
        }
        Ok(())
    }
    fn read_record(
        connection: &Connection,
        key: &str,
        scope: &Scope,
        note_id: &str,
    ) -> Result<Option<Value>> {
        let row: Option<(i64, String)> = connection
            .query_row(
                "SELECT generation,state FROM cloud_drafts WHERE scope=?1 AND note_id=?2",
                params![key, note_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(unavailable)?;
        row.map(|(generation, raw)| {
            if raw.len() > 16 * 1024 * 1024 {
                return Err(STORAGE_ERROR.into());
            }
            let state: Value = serde_json::from_str(&raw).map_err(unavailable)?;
            state_json(scope, note_id, &state).map_err(|_| STORAGE_ERROR.to_string())?;
            if state["generation"].as_u64() != u64::try_from(generation).ok() {
                return Err(STORAGE_ERROR.into());
            }
            Ok(state)
        })
        .transpose()
    }
    fn read(&self, scope: &Scope, note_id: &str) -> Result<Option<Value>> {
        let key = scope.key()?;
        if !valid_id(note_id, 128, false) {
            return Err(REQUEST_ERROR.into());
        }
        self.check_file()?;
        let state = Self::read_record(&self.connection, &key, scope, note_id)?;
        self.check_file()?;
        Ok(state)
    }
    fn commit(
        &mut self,
        scope: &Scope,
        note_id: &str,
        expected: Option<u64>,
        state: Value,
    ) -> Result<bool> {
        let key = scope.key()?;
        let encoded = state_json(scope, note_id, &state)?;
        if expected.is_some_and(|n| n >= MAX_SAFE)
            || state["generation"].as_u64() != Some(expected.unwrap_or(0) + 1)
        {
            return Err(REQUEST_ERROR.into());
        }
        self.check_file()?;
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(unavailable)?;
        let previous = Self::read_record(&transaction, &key, scope, note_id)?;
        if previous.as_ref().and_then(|s| s["generation"].as_u64()) != expected {
            return Ok(false);
        }
        transaction.execute("INSERT INTO cloud_drafts(scope,note_id,generation,state) VALUES(?1,?2,?3,?4) ON CONFLICT(scope,note_id) DO UPDATE SET generation=excluded.generation,state=excluded.state", params![key,note_id,state["generation"].as_i64(),encoded]).map_err(unavailable)?;
        transaction.commit().map_err(unavailable)?;
        self.check_file()?;
        Ok(true)
    }
}

pub struct Store {
    path: Result<PathBuf>,
    existing: bool,
    cache: Mutex<Option<Result<Cache>>>,
}
impl Store {
    pub fn new(path: Result<PathBuf>) -> Self {
        let existing = path.as_ref().map(|p| p.exists()).unwrap_or(true);
        Self {
            path,
            existing,
            cache: Mutex::new(None),
        }
    }
    fn with<T>(&self, action: impl FnOnce(&mut Cache) -> Result<T>) -> Result<T> {
        let mut guard = self.cache.lock().map_err(unavailable)?;
        if guard.is_none() {
            *guard = Some(
                self.path
                    .as_ref()
                    .map_err(Clone::clone)
                    .and_then(|path| Cache::open(path, !self.existing)),
            );
        }
        match guard.as_mut().ok_or(STORAGE_ERROR)? {
            Ok(cache) => action(cache),
            Err(error) => Err(error.clone()),
        }
    }
}
#[tauri::command]
pub fn read_cloud_draft(
    store: tauri::State<Store>,
    scope: Scope,
    note_id: String,
) -> Result<Option<Value>> {
    store.with(|cache| cache.read(&scope, &note_id))
}
#[tauri::command]
pub fn commit_cloud_draft(
    store: tauri::State<Store>,
    scope: Scope,
    note_id: String,
    expected_generation: Option<u64>,
    next: Value,
) -> Result<bool> {
    store.with(|cache| cache.commit(&scope, &note_id, expected_generation, next))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn scope() -> Scope {
        Scope {
            version: 1,
            owner_subject: "synthetic:owner".into(),
            collection_id: "cloud-fixture".into(),
            mode_generation: 1,
        }
    }
    fn fixture(generation: u64) -> Value {
        let mut state: Value = serde_json::from_str(include_str!(
            "../../../../tests/fixtures/native-cloud-draft.json"
        ))
        .unwrap();
        state["generation"] = generation.into();
        state
    }
    #[test]
    fn acknowledged_draft_survives_close_and_reopen() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("cloud.sqlite3");
        let mut cache = Cache::open(&path, true).unwrap();
        assert_eq!(
            cache
                .connection
                .query_row("PRAGMA synchronous", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            2
        );
        assert!(cache.commit(&scope(), "draft-1", None, fixture(1)).unwrap());
        drop(cache);
        let reopened = Cache::open(&path, false).unwrap();
        assert_eq!(
            reopened.read(&scope(), "draft-1").unwrap(),
            Some(fixture(1))
        );
    }
    #[test]
    fn independent_connections_refuse_stale_writers() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("cloud.sqlite3");
        let mut first = Cache::open(&path, true).unwrap();
        let mut second = Cache::open(&path, false).unwrap();
        assert!(first.commit(&scope(), "draft-1", None, fixture(1)).unwrap());
        assert!(!second
            .commit(&scope(), "draft-1", None, fixture(1))
            .unwrap());
        assert!(second
            .commit(&scope(), "draft-1", Some(1), fixture(2))
            .unwrap());
        assert!(!first
            .commit(&scope(), "draft-1", Some(1), fixture(2))
            .unwrap());
        assert_eq!(first.read(&scope(), "draft-1").unwrap(), Some(fixture(2)));
    }
    #[test]
    fn account_collection_and_mode_partitions_never_return_another_draft() {
        let folder = tempfile::tempdir().unwrap();
        let mut cache = Cache::open(&folder.path().join("cloud.sqlite3"), true).unwrap();
        cache.commit(&scope(), "draft-1", None, fixture(1)).unwrap();
        for other in [
            Scope {
                owner_subject: "synthetic:other".into(),
                ..scope()
            },
            Scope {
                collection_id: "other-library".into(),
                ..scope()
            },
            Scope {
                mode_generation: 2,
                ..scope()
            },
        ] {
            assert_eq!(cache.read(&other, "draft-1").unwrap(), None);
        }
        let other = Scope {
            owner_subject: "synthetic:other".into(),
            ..scope()
        };
        assert!(cache.commit(&other, "draft-1", None, fixture(1)).unwrap());
        assert_eq!(cache.read(&scope(), "draft-1").unwrap(), Some(fixture(1)));
    }
    #[test]
    fn genuine_write_refusal_preserves_the_committed_record() {
        let folder = tempfile::tempdir().unwrap();
        let mut cache = Cache::open(&folder.path().join("cloud.sqlite3"), true).unwrap();
        cache.commit(&scope(), "draft-1", None, fixture(1)).unwrap();
        cache
            .connection
            .execute_batch("PRAGMA query_only=ON;")
            .unwrap();
        let error = cache
            .commit(&scope(), "draft-1", Some(1), fixture(2))
            .unwrap_err();
        assert_eq!(error, STORAGE_ERROR);
        assert!(!error.contains("Synthetic native"));
        assert_eq!(cache.read(&scope(), "draft-1").unwrap(), Some(fixture(1)));
    }
    #[test]
    fn foreign_database_and_corrupted_records_are_not_replaced() {
        let folder = tempfile::tempdir().unwrap();
        let foreign = folder.path().join("notes.sqlite3");
        let connection = Connection::open(&foreign).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE notes(body TEXT); INSERT INTO notes VALUES('synthetic retained');",
            )
            .unwrap();
        assert!(Cache::open(&foreign, false).is_err());
        assert_eq!(
            connection
                .query_row("SELECT body FROM notes", [], |r| r.get::<_, String>(0))
                .unwrap(),
            "synthetic retained"
        );
        assert_eq!(
            connection
                .query_row("PRAGMA journal_mode", [], |r| r.get::<_, String>(0))
                .unwrap(),
            "delete"
        );
        let mut cache = Cache::open(&folder.path().join("cloud.sqlite3"), true).unwrap();
        cache.commit(&scope(), "draft-1", None, fixture(1)).unwrap();
        cache
            .connection
            .execute("UPDATE cloud_drafts SET state='{}'", [])
            .unwrap();
        assert!(cache.read(&scope(), "draft-1").is_err());
        assert!(cache
            .commit(&scope(), "draft-1", Some(1), fixture(2))
            .is_err());
        assert_eq!(
            cache
                .connection
                .query_row("SELECT state FROM cloud_drafts", [], |r| r
                    .get::<_, String>(0))
                .unwrap(),
            "{}"
        );
    }
    #[test]
    fn lazy_store_does_not_create_cloud_files_or_recreate_missing_existing_storage() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("cloud.sqlite3");
        let unused = Store::new(Ok(path.clone()));
        assert!(!path.exists());
        drop(unused);
        drop(Cache::open(&path, true).unwrap());
        let existing = Store::new(Ok(path.clone()));
        std::fs::remove_file(&path).unwrap();
        assert!(existing
            .with(|cache| cache.read(&scope(), "draft-1"))
            .is_err());
        assert!(!path.exists());
        assert!(existing
            .with(|cache| cache.read(&scope(), "draft-1"))
            .is_err());
    }
    #[test]
    fn deleted_or_replaced_open_storage_cannot_acknowledge_detached_writes() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("cloud.sqlite3");
        let mut cache = Cache::open(&path, true).unwrap();
        cache.commit(&scope(), "draft-1", None, fixture(1)).unwrap();
        std::fs::rename(&path, folder.path().join("retained.sqlite3")).unwrap();
        assert!(cache
            .commit(&scope(), "draft-1", Some(1), fixture(2))
            .is_err());
        std::fs::write(&path, b"synthetic replacement").unwrap();
        assert!(cache.read(&scope(), "draft-1").is_err());
        assert!(cache
            .commit(&scope(), "draft-1", Some(1), fixture(2))
            .is_err());
    }
    #[test]
    fn rejects_invalid_requests_without_inserting_records() {
        let folder = tempfile::tempdir().unwrap();
        let mut cache = Cache::open(&folder.path().join("cloud.sqlite3"), true).unwrap();
        for other in [
            Scope {
                owner_subject: "../invalid".into(),
                ..scope()
            },
            Scope {
                mode_generation: MAX_SAFE + 1,
                ..scope()
            },
        ] {
            assert!(cache.read(&other, "draft-1").is_err());
        }
        assert!(cache.commit(&scope(), "draft-1", None, fixture(2)).is_err());
        assert!(cache
            .commit(&scope(), "../invalid", None, fixture(1))
            .is_err());
        let mut wrong = fixture(1);
        wrong["collectionId"] = "other".into();
        assert!(cache.commit(&scope(), "draft-1", None, wrong).is_err());
        assert_eq!(cache.read(&scope(), "draft-1").unwrap(), None);
    }
}
