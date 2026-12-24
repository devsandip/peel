#[path = "../../../native/src-tauri/src/cloud_auth_browser.rs"]
mod cloud_auth_browser;
#[path = "../../../native/src-tauri/src/cloud_cache.rs"]
mod cloud_cache;

#[path = "../../../native/src-tauri/src/cloud_http.rs"]
mod cloud_http;
#[path = "../../../native/src-tauri/src/cloud_keychain.rs"]
mod cloud_keychain;
#[path = "../../../native/src-tauri/src/db.rs"]
#[allow(dead_code)] // Reuse the full repository; desktop placement APIs are not used on iPhone.
mod db;

use db::{Database, Note, Placement, Result};
use serde_json::Value;
use std::{path::PathBuf, sync::Mutex};
use tauri::{Emitter, Manager};

struct Store {
    database: Mutex<Result<Database>>,
    path: Option<PathBuf>,
    existing: bool,
}

impl Store {
    fn open(path: PathBuf) -> Self {
        let existing = path.exists();
        let database = if existing {
            Database::open_existing(&path)
        } else {
            Database::open(&path)
        };
        Self {
            database: Mutex::new(database),
            path: Some(path),
            existing,
        }
    }

    fn unavailable(error: String) -> Self {
        Self {
            database: Mutex::new(Err(error)),
            path: None,
            existing: true,
        }
    }

    fn retry(&self) -> Result<()> {
        let mut guard = self
            .database
            .lock()
            .map_err(|_| "Could not access local notes.".to_string())?;
        if guard.is_ok() {
            return Ok(());
        }
        let path = self
            .path
            .as_ref()
            .ok_or("Could not locate iPhone notes storage.")?;
        *guard = if self.existing {
            Database::open_existing(path)
        } else {
            Database::open(path)
        };
        guard.as_ref().map(|_| ()).map_err(Clone::clone)
    }

    fn with<T>(&self, action: impl FnOnce(&mut Database) -> Result<T>) -> Result<T> {
        let mut guard = self
            .database
            .lock()
            .map_err(|_| "Could not access local notes.".to_string())?;
        match &mut *guard {
            Ok(database) => action(database),
            Err(error) => Err(error.clone()),
        }
    }
}

#[tauri::command]
fn retry_open_notes(store: tauri::State<Store>) -> Result<()> {
    store.retry()
}

#[tauri::command]
fn list_notes(store: tauri::State<Store>) -> Result<Vec<Note>> {
    store.with(|database| database.list())
}

#[tauri::command]
fn get_note(store: tauri::State<Store>, note_id: String) -> Result<Option<Note>> {
    store.with(|database| database.get(&note_id))
}

#[tauri::command]
fn save_note(
    app: tauri::AppHandle,
    store: tauri::State<Store>,
    note: Note,
    expected_revision: u32,
) -> Result<Note> {
    let saved = store.with(|database| database.save(note, expected_revision))?;
    let _ = app.emit("peel-changed", ());
    Ok(saved)
}

#[tauri::command]
fn purge_note(
    app: tauri::AppHandle,
    store: tauri::State<Store>,
    note_id: String,
    expected_revision: u32,
) -> Result<()> {
    store.with(|database| database.purge(&note_id, expected_revision))?;
    let _ = app.emit("peel-changed", ());
    Ok(())
}

#[tauri::command]
fn list_placements() -> Vec<Placement> {
    Vec::new()
}

#[tauri::command]
fn save_placement(placement: Placement) -> Result<()> {
    let _ = placement;
    Err("Desktop placement is not available on iPhone.".into())
}

#[tauri::command]
fn get_setting(store: tauri::State<Store>, key: String) -> Result<Option<Value>> {
    store.with(|database| database.setting(&key))
}

#[tauri::command]
fn set_setting(store: tauri::State<Store>, key: String, value: Value) -> Result<()> {
    if ["libraryIdentity", "globalShortcuts", "launchAtLogin"].contains(&key.as_str()) {
        return Err("This setting is managed by Synkies.".into());
    }
    store.with(|database| database.set_setting(&key, value))
}

#[tauri::command]
fn maintenance(store: tauri::State<Store>) -> Result<()> {
    store.with(|database| database.maintenance())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            app.manage(cloud_cache::Store::new(
                app.path()
                    .app_data_dir()
                    .map_err(|_| "Could not locate native Cloud storage.".to_string())
                    .and_then(|folder| cloud_http::cloud_cache_path(&folder, app.config())),
            ));
            let store = match app.path().app_data_dir() {
                Ok(folder) => Store::open(folder.join("notes.sqlite3")),
                Err(_) => Store::unavailable("Could not locate iPhone notes storage.".into()),
            };
            app.manage(store);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            cloud_http::native_cloud_capability,
            cloud_http::native_cloud_begin_http,
            cloud_http::native_cloud_finish_http,
            cloud_http::native_cloud_cancel_http,
            cloud_keychain::native_cloud_credential_read,
            cloud_keychain::native_cloud_credential_write,
            cloud_keychain::native_cloud_credential_delete,
            cloud_auth_browser::native_cloud_begin_authorize,
            cloud_auth_browser::native_cloud_finish_authorize,
            cloud_auth_browser::native_cloud_cancel_authorize,
            cloud_cache::read_cloud_draft,
            cloud_cache::commit_cloud_draft,
            cloud_cache::read_cloud_pull,
            cloud_cache::commit_cloud_pull,
            cloud_cache::begin_cloud_library_scan,
            cloud_cache::next_cloud_library_scan,
            cloud_cache::end_cloud_library_scan,
            retry_open_notes,
            list_notes,
            get_note,
            save_note,
            purge_note,
            list_placements,
            save_placement,
            get_setting,
            set_setting,
            maintenance
        ])
        .run(tauri::generate_context!())
        .expect("Could not start Synkies for iPhone");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_boundary_acknowledges_only_reopenable_commits() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("notes.sqlite3");
        let store = Store::open(path.clone());
        let mut note = Note::blank();
        note.body_markdown = "# Synthetic iPhone\n- [ ] Keep ##work".into();
        let saved = store.with(|database| database.save(note, 0)).unwrap();
        assert_eq!(saved.local_revision, 1);
        drop(store);
        let reopened = Store::open(path);
        let actual = reopened
            .with(|database| database.get(&saved.note_id))
            .unwrap()
            .unwrap();
        assert_eq!(actual.body_markdown, saved.body_markdown);
        assert!(reopened.with(|database| database.save(saved, 0)).is_err());
    }

    #[test]
    fn failed_native_storage_never_falls_back_to_an_empty_library() {
        let store = Store::unavailable("Local notes storage unavailable.".into());
        assert!(store.with(|database| database.list()).is_err());
        assert!(store
            .with(|database| database.save(Note::blank(), 0))
            .is_err());
    }

    #[test]
    fn retry_never_recreates_an_existing_unavailable_database() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("notes.sqlite3");
        let database = Database::open(&path).unwrap();
        database
            .connection
            .execute_batch("PRAGMA user_version=2;")
            .unwrap();
        drop(database);
        let store = Store::open(path.clone());
        assert!(store.with(|database| database.list()).is_err());
        std::fs::remove_file(&path).unwrap();
        assert!(store.retry().is_err());
        assert!(!path.exists());
    }

    #[test]
    fn retry_can_complete_a_failed_first_open_at_the_same_path() {
        let folder = tempfile::tempdir().unwrap();
        let parent = folder.path().join("blocked");
        std::fs::write(&parent, "synthetic obstruction").unwrap();
        let store = Store::open(parent.join("notes.sqlite3"));
        assert!(store.with(|database| database.list()).is_err());
        std::fs::remove_file(&parent).unwrap();
        store.retry().unwrap();
        assert!(store.with(|database| database.list()).unwrap().is_empty());
    }
}
