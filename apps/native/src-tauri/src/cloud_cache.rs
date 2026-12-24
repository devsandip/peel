use rusqlite::{params, Connection, OpenFlags, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{BTreeMap, BTreeSet},
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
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

const PAGE_ITEMS: usize = 32;
fn progress_json(progress: &Value) -> Result<String> {
    let fields = [
        "version",
        "generation",
        "kind",
        "roundId",
        "scopeHash",
        "fromSequence",
        "throughSequence",
        "upperSequence",
        "next",
        "checkpoint",
        "lastPage",
    ];
    let object = progress.as_object().ok_or(REQUEST_ERROR)?;
    if object.len() != fields.len()
        || fields.iter().any(|key| !object.contains_key(*key))
        || progress["version"] != 1
        || !matches!(progress["generation"].as_u64(), Some(1..=MAX_SAFE))
        || !matches!(progress["kind"].as_str(), Some("bootstrap" | "changes"))
    {
        return Err(REQUEST_ERROR.into());
    }
    for (key, length) in [("scopeHash", 64), ("roundId", 32)] {
        let value = progress[key].as_str().ok_or(REQUEST_ERROR)?;
        if value.len() != length
            || !value
                .bytes()
                .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
        {
            return Err(REQUEST_ERROR.into());
        }
    }
    let encoded = serde_json::to_string(progress).map_err(unavailable)?;
    if encoded.len() > 128 * 1024 {
        return Err(REQUEST_ERROR.into());
    }
    Ok(encoded)
}
fn valid_transition(expected: Option<u64>, next: &Value) -> Result<()> {
    if expected.is_some_and(|n| n >= MAX_SAFE)
        || next["generation"].as_u64() != Some(expected.unwrap_or(0) + 1)
    {
        return Err(REQUEST_ERROR.into());
    }
    Ok(())
}
fn validate_ids(ids: &[String]) -> Result<()> {
    if ids.len() > PAGE_ITEMS
        || ids.iter().collect::<BTreeSet<_>>().len() != ids.len()
        || ids.iter().any(|id| !valid_id(id, 128, false))
    {
        return Err(REQUEST_ERROR.into());
    }
    Ok(())
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PullWrite {
    note_id: String,
    expected_generation: Option<u64>,
    next: Value,
}
#[derive(Serialize)]
pub struct PullSnapshot {
    progress: Option<Value>,
    states: BTreeMap<String, Option<Value>>,
}

struct Cache {
    #[cfg(test)]
    after_progress: Option<Box<dyn FnOnce() + Send>>,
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
            || version == 1 && tables == ["cloud_drafts", "cloud_meta"]
            || version == 2 && tables == ["cloud_drafts", "cloud_meta", "cloud_pulls"])
        {
            return Err(STORAGE_ERROR.into());
        }
        if !tables.is_empty() {
            Self::check_columns(
                &connection,
                "cloud_meta",
                &[("id", "INTEGER", 0, 1), ("version", "INTEGER", 1, 0)],
            )?;
            Self::check_columns(
                &connection,
                "cloud_drafts",
                &[
                    ("scope", "TEXT", 1, 1),
                    ("note_id", "TEXT", 1, 2),
                    ("generation", "INTEGER", 1, 0),
                    ("state", "TEXT", 1, 0),
                ],
            )?;
            if version == 2 {
                Self::check_columns(
                    &connection,
                    "cloud_pulls",
                    &[
                        ("scope", "TEXT", 0, 1),
                        ("generation", "INTEGER", 1, 0),
                        ("progress", "TEXT", 1, 0),
                    ],
                )?;
            }
            let schema: i64 = connection
                .query_row("SELECT version FROM cloud_meta WHERE id=1", [], |r| {
                    r.get(0)
                })
                .map_err(unavailable)?;
            if schema != i64::from(version) {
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
            connection.execute_batch("BEGIN IMMEDIATE; CREATE TABLE cloud_meta(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL); INSERT INTO cloud_meta VALUES(1,2); CREATE TABLE cloud_drafts(scope TEXT NOT NULL, note_id TEXT NOT NULL, generation INTEGER NOT NULL, state TEXT NOT NULL, PRIMARY KEY(scope,note_id)); CREATE TABLE cloud_pulls(scope TEXT PRIMARY KEY, generation INTEGER NOT NULL, progress TEXT NOT NULL); PRAGMA user_version=2; COMMIT;").map_err(unavailable)?;
        } else if version == 1 {
            connection.execute_batch("BEGIN IMMEDIATE; CREATE TABLE cloud_pulls(scope TEXT PRIMARY KEY, generation INTEGER NOT NULL, progress TEXT NOT NULL); UPDATE cloud_meta SET version=2 WHERE id=1; PRAGMA user_version=2; COMMIT;").map_err(unavailable)?;
        }
        #[cfg(unix)]
        let identity = {
            use std::os::unix::fs::MetadataExt;
            let m = std::fs::metadata(path).map_err(unavailable)?;
            (m.dev(), m.ino())
        };
        Ok(Self {
            #[cfg(test)]
            after_progress: None,
            connection,
            path: path.into(),
            #[cfg(unix)]
            identity,
        })
    }
    fn check_columns(
        connection: &Connection,
        table: &str,
        expected: &[(&str, &str, i64, i64)],
    ) -> Result<()> {
        let columns = connection
            .prepare(r#"SELECT name,type,"notnull",pk FROM pragma_table_info(?1) ORDER BY cid"#)
            .map_err(unavailable)?
            .query_map([table], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, i64>(2)?,
                    r.get::<_, i64>(3)?,
                ))
            })
            .map_err(unavailable)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(unavailable)?;
        if columns.len() != expected.len()
            || columns
                .iter()
                .zip(expected.iter())
                .any(|(actual, expected)| {
                    actual.0 != expected.0
                        || actual.1 != expected.1
                        || actual.2 != expected.2
                        || actual.3 != expected.3
                })
        {
            return Err(STORAGE_ERROR.into());
        }
        Ok(())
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
    fn read_progress(connection: &Connection, key: &str) -> Result<Option<Value>> {
        let row: Option<(i64, String)> = connection
            .query_row(
                "SELECT generation,progress FROM cloud_pulls WHERE scope=?1",
                [key],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(unavailable)?;
        row.map(|(generation, raw)| {
            if raw.len() > 128 * 1024 {
                return Err(STORAGE_ERROR.into());
            }
            let progress: Value = serde_json::from_str(&raw).map_err(unavailable)?;
            progress_json(&progress).map_err(|_| STORAGE_ERROR.to_string())?;
            if progress["generation"].as_u64() != u64::try_from(generation).ok() {
                return Err(STORAGE_ERROR.into());
            }
            Ok(progress)
        })
        .transpose()
    }
    fn write_record(
        connection: &Connection,
        key: &str,
        note_id: &str,
        state: &Value,
        encoded: &str,
    ) -> Result<()> {
        connection.execute("INSERT INTO cloud_drafts(scope,note_id,generation,state) VALUES(?1,?2,?3,?4) ON CONFLICT(scope,note_id) DO UPDATE SET generation=excluded.generation,state=excluded.state", params![key,note_id,state["generation"].as_i64(),encoded]).map_err(unavailable)?;
        Ok(())
    }
    fn read_pull(&mut self, scope: &Scope, ids: &[String]) -> Result<PullSnapshot> {
        let key = scope.key()?;
        validate_ids(ids)?;
        self.check_file()?;
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(unavailable)?;
        let progress = Self::read_progress(&transaction, &key)?;
        #[cfg(test)]
        if let Some(after_progress) = self.after_progress.take() {
            after_progress();
        }
        let mut states = BTreeMap::new();
        for id in ids {
            states.insert(
                id.clone(),
                Self::read_record(&transaction, &key, scope, id)?,
            );
        }
        transaction.commit().map_err(unavailable)?;
        self.check_file()?;
        Ok(PullSnapshot { progress, states })
    }
    fn commit_pull(
        &mut self,
        scope: &Scope,
        expected: Option<u64>,
        next: Value,
        writes: Vec<PullWrite>,
    ) -> Result<bool> {
        let key = scope.key()?;
        let encoded_progress = progress_json(&next)?;
        valid_transition(expected, &next)?;
        validate_ids(&writes.iter().map(|w| w.note_id.clone()).collect::<Vec<_>>())?;
        let mut encoded_states = Vec::with_capacity(writes.len());
        for write in &writes {
            valid_transition(write.expected_generation, &write.next)?;
            encoded_states.push(state_json(scope, &write.note_id, &write.next)?);
        }
        self.check_file()?;
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(unavailable)?;
        let previous = Self::read_progress(&transaction, &key)?;
        if previous.as_ref().and_then(|p| p["generation"].as_u64()) != expected {
            return Ok(false);
        }
        if previous
            .as_ref()
            .is_some_and(|p| p["scopeHash"] != next["scopeHash"])
        {
            return Err(REQUEST_ERROR.into());
        }
        for write in &writes {
            let previous = Self::read_record(&transaction, &key, scope, &write.note_id)?;
            if previous.as_ref().and_then(|s| s["generation"].as_u64()) != write.expected_generation
            {
                return Ok(false);
            }
        }
        for (write, encoded) in writes.iter().zip(encoded_states.iter()) {
            Self::write_record(&transaction, &key, &write.note_id, &write.next, encoded)?;
        }
        transaction.execute("INSERT INTO cloud_pulls(scope,generation,progress) VALUES(?1,?2,?3) ON CONFLICT(scope) DO UPDATE SET generation=excluded.generation,progress=excluded.progress", params![key,next["generation"].as_i64(),encoded_progress]).map_err(unavailable)?;
        transaction.commit().map_err(unavailable)?;
        self.check_file()?;
        Ok(true)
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
        Self::write_record(&transaction, &key, note_id, &state, &encoded)?;
        transaction.commit().map_err(unavailable)?;
        self.check_file()?;
        Ok(true)
    }
}

const SCAN_ERROR: &str = "Native Cloud library snapshot is unavailable. Reload the library.";
const SCAN_LIMIT: usize = 4;
struct LibraryScan {
    cache: Cache,
    scope: Scope,
    key: String,
    after: Option<String>,
    expires: Instant,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanStart {
    scan_id: String,
    progress: Option<Value>,
}
#[derive(Serialize)]
pub struct ScanFrame {
    states: Vec<Value>,
    next: Option<String>,
}
impl LibraryScan {
    fn open(path: &Path, scope: &Scope) -> Result<(Self, Option<Value>)> {
        let key = scope.key()?;
        let cache = Cache::open(path, false)?;
        cache
            .connection
            .execute_batch("BEGIN")
            .map_err(unavailable)?;
        let progress = Cache::read_progress(&cache.connection, &key)?;
        Ok((
            Self {
                cache,
                scope: scope.clone(),
                key,
                after: None,
                expires: Instant::now() + Duration::from_secs(60),
            },
            progress,
        ))
    }
    fn frame(&mut self) -> Result<ScanFrame> {
        self.cache.check_file()?;
        let ids = self.cache.connection.prepare("SELECT note_id FROM cloud_drafts WHERE scope=?1 AND (?2 IS NULL OR note_id>?2) ORDER BY note_id LIMIT 32").map_err(unavailable)?
            .query_map(params![self.key,self.after],|r|r.get::<_,String>(0)).map_err(unavailable)?
            .collect::<rusqlite::Result<Vec<_>>>().map_err(unavailable)?;
        let mut states = Vec::with_capacity(ids.len());
        for id in &ids {
            states.push(
                Cache::read_record(&self.cache.connection, &self.key, &self.scope, id)?
                    .ok_or(STORAGE_ERROR)?,
            );
        }
        self.cache.check_file()?;
        self.after = ids.last().cloned();
        let next = if ids.len() == PAGE_ITEMS {
            self.after.clone()
        } else {
            None
        };
        Ok(ScanFrame { states, next })
    }
}
impl Drop for LibraryScan {
    fn drop(&mut self) {
        let _ = self.cache.connection.execute_batch("ROLLBACK");
    }
}
fn validate_scan_id(id: &str) -> Result<()> {
    if uuid::Uuid::parse_str(id)
        .map(|value| value.to_string() == id)
        .unwrap_or(false)
    {
        Ok(())
    } else {
        Err(REQUEST_ERROR.into())
    }
}

pub struct Store {
    path: Result<PathBuf>,
    existing: bool,
    cache: Mutex<Option<Result<Cache>>>,
    scans: Mutex<BTreeMap<String, LibraryScan>>,
}
impl Store {
    pub fn new(path: Result<PathBuf>) -> Self {
        let existing = path.as_ref().map(|p| p.exists()).unwrap_or(true);
        Self {
            path,
            existing,
            cache: Mutex::new(None),
            scans: Mutex::new(BTreeMap::new()),
        }
    }
    fn prune_scans(&self) -> Result<()> {
        let now = Instant::now();
        self.scans
            .lock()
            .map_err(unavailable)?
            .retain(|_, scan| scan.expires > now);
        Ok(())
    }
    fn begin_scan(&self, scope: &Scope) -> Result<ScanStart> {
        scope.key()?;
        self.prune_scans()?;
        if self.scans.lock().map_err(unavailable)?.len() >= SCAN_LIMIT {
            return Err(SCAN_ERROR.into());
        }
        let (scan, progress) = self.with(|cache| {
            cache.check_file()?;
            let result = LibraryScan::open(&cache.path, scope)?;
            cache.check_file()?;
            Ok(result)
        })?;
        let mut scans = self.scans.lock().map_err(unavailable)?;
        if scans.len() >= SCAN_LIMIT {
            return Err(SCAN_ERROR.into());
        }
        let scan_id = uuid::Uuid::new_v4().to_string();
        scans.insert(scan_id.clone(), scan);
        Ok(ScanStart { scan_id, progress })
    }
    fn next_scan(&self, scope: &Scope, id: &str) -> Result<ScanFrame> {
        let key = scope.key()?;
        validate_scan_id(id)?;
        self.prune_scans()?;
        let mut scans = self.scans.lock().map_err(unavailable)?;
        let scan = scans.get_mut(id).ok_or(SCAN_ERROR)?;
        if scan.key != key {
            return Err(REQUEST_ERROR.into());
        }
        let frame = scan.frame();
        if frame
            .as_ref()
            .map(|page| page.next.is_none())
            .unwrap_or(true)
        {
            scans.remove(id);
        }
        frame
    }
    fn end_scan(&self, scope: &Scope, id: &str) -> Result<()> {
        let key = scope.key()?;
        validate_scan_id(id)?;
        self.prune_scans()?;
        let mut scans = self.scans.lock().map_err(unavailable)?;
        if scans.get(id).is_some_and(|scan| scan.key != key) {
            return Err(REQUEST_ERROR.into());
        }
        scans.remove(id);
        Ok(())
    }
    fn with<T>(&self, action: impl FnOnce(&mut Cache) -> Result<T>) -> Result<T> {
        self.prune_scans()?;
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

#[tauri::command]
pub fn read_cloud_pull(
    store: tauri::State<Store>,
    scope: Scope,
    note_ids: Vec<String>,
) -> Result<PullSnapshot> {
    store.with(|cache| cache.read_pull(&scope, &note_ids))
}
#[tauri::command]
pub fn commit_cloud_pull(
    store: tauri::State<Store>,
    scope: Scope,
    expected_generation: Option<u64>,
    next: Value,
    writes: Vec<PullWrite>,
) -> Result<bool> {
    store.with(|cache| cache.commit_pull(&scope, expected_generation, next, writes))
}

#[tauri::command]
pub fn begin_cloud_library_scan(store: tauri::State<Store>, scope: Scope) -> Result<ScanStart> {
    store.begin_scan(&scope)
}
#[tauri::command]
pub fn next_cloud_library_scan(
    store: tauri::State<Store>,
    scope: Scope,
    scan_id: String,
) -> Result<ScanFrame> {
    store.next_scan(&scope, &scan_id)
}
#[tauri::command]
pub fn end_cloud_library_scan(
    store: tauri::State<Store>,
    scope: Scope,
    scan_id: String,
) -> Result<()> {
    store.end_scan(&scope, &scan_id)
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
    fn progress(generation: u64) -> Value {
        serde_json::json!({"version":1,"generation":generation,"kind":"bootstrap","roundId":"1".repeat(32),"scopeHash":"2".repeat(64),"fromSequence":0,"throughSequence":0,"upperSequence":0,"next":null,"checkpoint":"synthetic-checkpoint","lastPage":null})
    }
    fn write(id: &str, expected: Option<u64>, generation: u64) -> PullWrite {
        let mut next = fixture(generation);
        next["noteId"] = id.into();
        next["current"]["snapshot"]["noteId"] = id.into();
        next["pending"]["snapshot"]["noteId"] = id.into();
        PullWrite {
            note_id: id.into(),
            expected_generation: expected,
            next,
        }
    }
    fn legacy(path: &Path) {
        let db = Connection::open(path).unwrap();
        db.execute_batch("CREATE TABLE cloud_meta(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL); INSERT INTO cloud_meta VALUES(1,1); CREATE TABLE cloud_drafts(scope TEXT NOT NULL,note_id TEXT NOT NULL,generation INTEGER NOT NULL,state TEXT NOT NULL,PRIMARY KEY(scope,note_id)); PRAGMA user_version=1;").unwrap();
        db.execute(
            "INSERT INTO cloud_drafts VALUES(?1,'draft-1',1,?2)",
            params![scope().key().unwrap(), fixture(1).to_string()],
        )
        .unwrap();
    }
    #[test]
    fn owned_v1_migration_retains_drafts_and_refuses_future_schemas() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("cloud.sqlite3");
        legacy(&path);
        let mut cache = Cache::open(&path, false).unwrap();
        assert_eq!(
            cache
                .connection
                .query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            2
        );
        assert_eq!(cache.read(&scope(), "draft-1").unwrap(), Some(fixture(1)));
        assert!(cache.read_pull(&scope(), &[]).unwrap().progress.is_none());
        cache
            .connection
            .execute_batch("PRAGMA user_version=3;")
            .unwrap();
        drop(cache);
        assert!(Cache::open(&path, false).is_err());
        let db = Connection::open(&path).unwrap();
        assert_eq!(
            db.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            3
        );
    }
    #[test]
    fn failed_owned_migration_rolls_back_schema_and_preserves_records() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("cloud.sqlite3");
        legacy(&path);
        let db = Connection::open(&path).unwrap();
        db.execute_batch("CREATE TRIGGER refuse_upgrade BEFORE UPDATE ON cloud_meta BEGIN SELECT RAISE(ABORT,'synthetic migration refusal'); END;").unwrap();
        drop(db);
        assert!(Cache::open(&path, false).is_err());
        let db = Connection::open(&path).unwrap();
        assert_eq!(
            db.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
        assert_eq!(
            db.query_row("SELECT version FROM cloud_meta", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
        assert_eq!(
            db.query_row(
                "SELECT count(*) FROM sqlite_master WHERE name='cloud_pulls'",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
            0
        );
        let raw: String = db
            .query_row("SELECT state FROM cloud_drafts", [], |r| r.get(0))
            .unwrap();
        assert_eq!(serde_json::from_str::<Value>(&raw).unwrap(), fixture(1));
    }
    #[test]
    fn page_and_checkpoint_survive_reopen_as_one_snapshot() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("cloud.sqlite3");
        let mut cache = Cache::open(&path, true).unwrap();
        assert!(cache
            .commit_pull(
                &scope(),
                None,
                progress(1),
                vec![write("draft-1", None, 1), write("draft-2", None, 1)]
            )
            .unwrap());
        drop(cache);
        let mut cache = Cache::open(&path, false).unwrap();
        let snapshot = cache
            .read_pull(&scope(), &["draft-1".into(), "draft-2".into()])
            .unwrap();
        assert_eq!(snapshot.progress, Some(progress(1)));
        assert_eq!(snapshot.states["draft-1"], Some(fixture(1)));
        assert_eq!(
            snapshot.states["draft-2"],
            Some(write("draft-2", None, 1).next)
        );
        let other = Scope {
            owner_subject: "synthetic:other".into(),
            ..scope()
        };
        let other = cache.read_pull(&other, &["draft-1".into()]).unwrap();
        assert!(other.progress.is_none());
        assert!(other.states["draft-1"].is_none());
    }
    #[test]
    fn stale_note_or_progress_refuses_every_write_and_checkpoint_change() {
        let folder = tempfile::tempdir().unwrap();
        let mut cache = Cache::open(&folder.path().join("cloud.sqlite3"), true).unwrap();
        cache
            .commit_pull(&scope(), None, progress(1), vec![])
            .unwrap();
        cache.commit(&scope(), "draft-1", None, fixture(1)).unwrap();
        assert!(!cache
            .commit_pull(
                &scope(),
                Some(1),
                progress(2),
                vec![write("draft-2", None, 1), write("draft-1", None, 1)]
            )
            .unwrap());
        assert!(!cache
            .commit_pull(&scope(), None, progress(1), vec![write("draft-2", None, 1)])
            .unwrap());
        let snapshot = cache
            .read_pull(&scope(), &["draft-1".into(), "draft-2".into()])
            .unwrap();
        assert_eq!(snapshot.progress, Some(progress(1)));
        assert_eq!(snapshot.states["draft-1"], Some(fixture(1)));
        assert!(snapshot.states["draft-2"].is_none());
    }
    #[test]
    fn real_sql_failure_during_notes_or_checkpoint_rolls_back_the_whole_page() {
        for trigger in ["CREATE TRIGGER refuse_write BEFORE INSERT ON cloud_drafts WHEN NEW.note_id='draft-2' BEGIN SELECT RAISE(ABORT,'synthetic second note refusal'); END;", "CREATE TRIGGER refuse_progress BEFORE INSERT ON cloud_pulls BEGIN SELECT RAISE(ABORT,'synthetic checkpoint refusal'); END;"] {
            let folder = tempfile::tempdir().unwrap(); let mut cache = Cache::open(&folder.path().join("cloud.sqlite3"),true).unwrap();
            cache.connection.execute_batch(trigger).unwrap();
            assert_eq!(cache.commit_pull(&scope(),None,progress(1),vec![write("draft-1",None,1),write("draft-2",None,1)]).unwrap_err(),STORAGE_ERROR);
            let snapshot = cache.read_pull(&scope(),&["draft-1".into(),"draft-2".into()]).unwrap();
            assert!(snapshot.progress.is_none()); assert!(snapshot.states.values().all(Option::is_none));
        }
    }
    #[test]
    fn duplicate_oversized_and_malformed_pages_are_refused_before_records_change() {
        let folder = tempfile::tempdir().unwrap();
        let mut cache = Cache::open(&folder.path().join("cloud.sqlite3"), true).unwrap();
        assert!(cache
            .read_pull(&scope(), &["draft-1".into(), "draft-1".into()])
            .is_err());
        assert!(cache
            .commit_pull(
                &scope(),
                None,
                progress(1),
                vec![write("draft-1", None, 1), write("draft-1", None, 1)]
            )
            .is_err());
        assert!(cache
            .commit_pull(
                &scope(),
                None,
                progress(1),
                (0..33)
                    .map(|n| write(&format!("note-{n}"), None, 1))
                    .collect()
            )
            .is_err());
        let mut invalid = progress(1);
        invalid["scopeHash"] = "bad".into();
        assert!(cache.commit_pull(&scope(), None, invalid, vec![]).is_err());
        let snapshot = cache.read_pull(&scope(), &["draft-1".into()]).unwrap();
        assert!(snapshot.progress.is_none());
        assert!(snapshot.states["draft-1"].is_none());
    }
    #[test]
    fn read_pull_keeps_one_snapshot_when_another_connection_commits_between_queries() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("cloud.sqlite3");
        let mut reader = Cache::open(&path, true).unwrap();
        reader
            .commit_pull(&scope(), None, progress(1), vec![write("draft-1", None, 1)])
            .unwrap();
        let mut writer = Cache::open(&path, false).unwrap();
        reader.after_progress = Some(Box::new(move || {
            assert!(writer
                .commit_pull(
                    &scope(),
                    Some(1),
                    progress(2),
                    vec![write("draft-1", Some(1), 2)]
                )
                .unwrap());
        }));
        let first = reader.read_pull(&scope(), &["draft-1".into()]).unwrap();
        assert_eq!(first.progress, Some(progress(1)));
        assert_eq!(first.states["draft-1"], Some(fixture(1)));
        let next = reader.read_pull(&scope(), &["draft-1".into()]).unwrap();
        assert_eq!(next.progress, Some(progress(2)));
        assert_eq!(next.states["draft-1"], Some(fixture(2)));
    }
    #[test]
    fn malformed_known_table_names_are_refused_before_schema_or_journal_changes() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("cloud.sqlite3");
        let db = Connection::open(&path).unwrap();
        db.execute_batch("CREATE TABLE cloud_meta(id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL); INSERT INTO cloud_meta VALUES(1,1); CREATE TABLE cloud_drafts(scope TEXT NOT NULL,note_id TEXT NOT NULL,generation INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(scope,note_id)); INSERT INTO cloud_drafts VALUES('synthetic','draft-1',1,'preserved'); PRAGMA user_version=1;").unwrap();
        assert!(Cache::open(&path, false).is_err());
        assert_eq!(
            db.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
        assert_eq!(
            db.query_row("PRAGMA journal_mode", [], |r| r.get::<_, String>(0))
                .unwrap(),
            "delete"
        );
        assert_eq!(
            db.query_row("SELECT payload FROM cloud_drafts", [], |r| r
                .get::<_, String>(0))
                .unwrap(),
            "preserved"
        );
        assert_eq!(
            db.query_row(
                "SELECT count(*) FROM sqlite_master WHERE name='cloud_pulls'",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
            0
        );
    }
    fn library_store(count: usize) -> (tempfile::TempDir, Store) {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(Ok(folder.path().join("cloud.sqlite3")));
        store
            .with(|cache| {
                cache.commit_pull(&scope(), None, progress(1), vec![])?;
                for n in 0..count {
                    let next = write(&format!("note-{n:02}"), None, 1);
                    cache.commit(&scope(), &next.note_id, None, next.next)?;
                }
                Ok(())
            })
            .unwrap();
        (folder, store)
    }
    #[test]
    fn library_snapshots_stream_bounded_ordered_rows_and_close_at_completion() {
        let (_folder, store) = library_store(65);
        let start = store.begin_scan(&scope()).unwrap();
        assert_eq!(start.progress, Some(progress(1)));
        let mut ids = Vec::new();
        loop {
            let frame = store.next_scan(&scope(), &start.scan_id).unwrap();
            assert!(frame.states.len() <= 32);
            ids.extend(
                frame
                    .states
                    .iter()
                    .map(|s| s["noteId"].as_str().unwrap().to_string()),
            );
            if frame.next.is_none() {
                break;
            }
        }
        assert_eq!(
            ids,
            (0..65).map(|n| format!("note-{n:02}")).collect::<Vec<_>>()
        );
        assert!(store.scans.lock().unwrap().is_empty());
        store.end_scan(&scope(), &start.scan_id).unwrap();
    }
    #[test]
    fn library_frames_keep_one_snapshot_while_drafts_and_progress_continue_to_commit() {
        let (_folder, store) = library_store(33);
        let start = store.begin_scan(&scope()).unwrap();
        assert_eq!(start.progress, Some(progress(1)));
        let first = store.next_scan(&scope(), &start.scan_id).unwrap();
        assert_eq!(first.states.len(), 32);
        store
            .with(|cache| {
                cache.commit_pull(
                    &scope(),
                    Some(1),
                    progress(2),
                    vec![write("note-32", Some(1), 2), write("note-99", None, 1)],
                )
            })
            .unwrap();
        let last = store.next_scan(&scope(), &start.scan_id).unwrap();
        assert_eq!(last.states.len(), 1);
        assert!(last.next.is_none());
        assert_eq!(last.states[0]["generation"], 1);
        let fresh = store.begin_scan(&scope()).unwrap();
        assert_eq!(fresh.progress, Some(progress(2)));
        store.next_scan(&scope(), &fresh.scan_id).unwrap();
        let last = store.next_scan(&scope(), &fresh.scan_id).unwrap();
        assert_eq!(last.states.len(), 2);
        assert_eq!(last.states[0]["generation"], 2);
        assert_eq!(last.states[1]["noteId"], "note-99");
    }
    #[test]
    fn library_handles_refuse_foreign_scopes_without_closing_the_owners_snapshot() {
        let (_folder, store) = library_store(1);
        let start = store.begin_scan(&scope()).unwrap();
        for other in [
            Scope {
                owner_subject: "synthetic:other".into(),
                ..scope()
            },
            Scope {
                collection_id: "other".into(),
                ..scope()
            },
            Scope {
                mode_generation: 2,
                ..scope()
            },
        ] {
            assert!(store.next_scan(&other, &start.scan_id).is_err());
            assert!(store.end_scan(&other, &start.scan_id).is_err());
        }
        assert_eq!(store.scans.lock().unwrap().len(), 1);
        assert_eq!(
            store
                .next_scan(&scope(), &start.scan_id)
                .unwrap()
                .states
                .len(),
            1
        );
        assert!(store.scans.lock().unwrap().is_empty());
        assert!(store.next_scan(&scope(), "invalid-handle").is_err());
    }
    #[test]
    fn expired_snapshots_fail_truthfully_and_cache_activity_prunes_abandoned_readers() {
        let (_folder, store) = library_store(1);
        let start = store.begin_scan(&scope()).unwrap();
        store
            .scans
            .lock()
            .unwrap()
            .get_mut(&start.scan_id)
            .unwrap()
            .expires = Instant::now() - Duration::from_secs(1);
        assert_eq!(
            store.next_scan(&scope(), &start.scan_id).err().unwrap(),
            SCAN_ERROR
        );
        assert!(store.scans.lock().unwrap().is_empty());
        store.begin_scan(&scope()).unwrap();
        store.begin_scan(&scope()).unwrap();
        for scan in store.scans.lock().unwrap().values_mut() {
            scan.expires = Instant::now() - Duration::from_secs(1);
        }
        let next = write("note-00", Some(1), 2);
        store
            .with(|cache| cache.commit(&scope(), "note-00", Some(1), next.next))
            .unwrap();
        assert!(store.scans.lock().unwrap().is_empty());
        assert_eq!(
            store
                .with(|cache| cache.read(&scope(), "note-00"))
                .unwrap()
                .unwrap()["generation"],
            2
        );
    }
    #[test]
    fn snapshot_capacity_is_bounded_and_explicit_close_releases_a_slot() {
        let (_folder, store) = library_store(0);
        let mut ids = Vec::new();
        for _ in 0..4 {
            ids.push(store.begin_scan(&scope()).unwrap().scan_id);
        }
        assert!(store.begin_scan(&scope()).is_err());
        store.end_scan(&scope(), &ids.remove(0)).unwrap();
        ids.push(store.begin_scan(&scope()).unwrap().scan_id);
        for id in ids {
            store.end_scan(&scope(), &id).unwrap();
        }
        assert!(store.scans.lock().unwrap().is_empty());
        let empty = store.begin_scan(&scope()).unwrap();
        assert!(store
            .next_scan(&scope(), &empty.scan_id)
            .unwrap()
            .states
            .is_empty());
        assert!(store.scans.lock().unwrap().is_empty());
    }
    #[test]
    fn replaced_storage_refuses_a_library_frame_and_releases_its_snapshot() {
        let (folder, store) = library_store(1);
        let start = store.begin_scan(&scope()).unwrap();
        std::fs::rename(
            folder.path().join("cloud.sqlite3"),
            folder.path().join("retained.sqlite3"),
        )
        .unwrap();
        std::fs::write(
            folder.path().join("cloud.sqlite3"),
            b"synthetic replacement",
        )
        .unwrap();
        assert!(store.next_scan(&scope(), &start.scan_id).is_err());
        assert!(store.scans.lock().unwrap().is_empty());
    }
}
