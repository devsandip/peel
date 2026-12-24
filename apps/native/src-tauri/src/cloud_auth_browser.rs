use std::{
    ffi::{c_char, CStr, CString},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::{sync_channel, Receiver, SyncSender},
        Arc, Mutex, OnceLock,
    },
    time::{Duration, Instant},
};
use tauri::Url;
const FAILURE: &str = "Could not open Cloud sign-in. Your notes remain on this device.";
const LIFETIME: Duration = Duration::from_secs(300);
type Result<T> = std::result::Result<T, String>;
struct Pending {
    id: String,
    generation: u64,
    created: Instant,
    url: CString,
    scheme: CString,
    callback: String,
    canceled: Arc<AtomicBool>,
    sender: SyncSender<Result<String>>,
    receiver: Option<Receiver<Result<String>>>,
}
#[derive(Default)]
struct Broker {
    next: u64,
    pending: Option<Pending>,
}
impl Broker {
    fn cancel(&mut self, id: &str) -> Option<u64> {
        if self.pending.as_ref()?.id != id {
            return None;
        }
        let pending = self.pending.take()?;
        pending.canceled.store(true, Ordering::SeqCst);
        let _ = pending.sender.try_send(Err(FAILURE.into()));
        Some(pending.generation)
    }
    fn begin(&mut self, id: String, url: String, callback: String) -> Result<Option<u64>> {
        let expired = self
            .pending
            .as_ref()
            .filter(|p| p.created.elapsed() >= LIFETIME)
            .map(|p| p.id.clone());
        let old = expired.and_then(|id| self.cancel(&id));
        if self.pending.is_some() || uuid::Uuid::parse_str(&id).is_err() {
            return Err(FAILURE.into());
        }
        self.next = self.next.checked_add(1).ok_or(FAILURE)?;
        let (sender, receiver) = sync_channel(1);
        let scheme = callback.split(':').next().ok_or(FAILURE)?;
        self.pending = Some(Pending {
            id,
            generation: self.next,
            created: Instant::now(),
            url: CString::new(url).map_err(|_| FAILURE)?,
            scheme: CString::new(scheme).map_err(|_| FAILURE)?,
            callback,
            canceled: Arc::new(AtomicBool::new(false)),
            sender,
            receiver: Some(receiver),
        });
        Ok(old)
    }
    fn reply(&mut self, generation: u64, callback: Option<&str>) {
        if self.pending.as_ref().map(|p| p.generation) != Some(generation) {
            return;
        }
        let pending = self.pending.take().expect("matched pending generation");
        let value = callback
            .filter(|text| {
                text.len() <= 8192 && text.split('?').next() == Some(pending.callback.as_str())
            })
            .map(str::to_owned)
            .ok_or_else(|| FAILURE.to_string());
        pending.canceled.store(true, Ordering::SeqCst);
        let _ = pending.sender.try_send(value);
    }
}
static BROKER: OnceLock<Mutex<Broker>> = OnceLock::new();
fn broker() -> &'static Mutex<Broker> {
    BROKER.get_or_init(|| Mutex::new(Broker::default()))
}
fn validate(url: &str, callback: &str, identifier: &str) -> Result<()> {
    let expected = match identifier {
        "com.peelnotes.desktop" => "com.peelnotes.desktop:/auth/callback",
        "app.synkies.iphone" => "app.synkies.iphone:/auth/callback",
        "app.synkies.iphone.dogfood" => "app.synkies.iphone.dogfood:/auth/callback",
        _ => return Err(FAILURE.into()),
    };
    let parsed = Url::parse(url).map_err(|_| FAILURE)?;
    let pairs: Vec<_> = parsed.query_pairs().collect();
    let names = [
        "response_type",
        "client_id",
        "redirect_uri",
        "scope",
        "state",
        "nonce",
        "code_challenge_method",
        "code_challenge",
    ];
    let value = |key: &str| {
        pairs
            .iter()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value.as_ref())
    };
    let base64 = |text: Option<&str>| {
        text.is_some_and(|s| {
            s.len() == 43
                && s.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        })
    };
    if url.len() > 8192
        || url.bytes().any(|b| b <= 32 || b == 127)
        || callback != expected
        || parsed.scheme() != "https"
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.fragment().is_some()
        || parsed.path() != "/oauth2/authorize"
        || pairs.len() != names.len()
        || names
            .iter()
            .any(|key| pairs.iter().filter(|(name, _)| name == key).count() != 1)
        || value("response_type") != Some("code")
        || value("redirect_uri") != Some(callback)
        || value("code_challenge_method") != Some("S256")
        || !base64(value("state"))
        || !base64(value("nonce"))
        || !base64(value("code_challenge"))
        || !value("client_id").is_some_and(|s| {
            !s.is_empty() && s.len() <= 128 && s.bytes().all(|b| b.is_ascii_alphanumeric())
        })
        || !value("scope").is_some_and(|s| {
            s.starts_with("openid ")
                && s.len() <= 263
                && s.bytes().all(|b| b.is_ascii_graphic() || b == b' ')
        })
    {
        return Err(FAILURE.into());
    }
    Ok(())
}
extern "C" {
    fn synkies_auth_browser_start(
        generation: u64,
        url: *const c_char,
        scheme: *const c_char,
        reply: extern "C" fn(u64, *const c_char, i32),
    );
    fn synkies_auth_browser_cancel(generation: u64);
}
extern "C" fn complete(generation: u64, raw: *const c_char, status: i32) {
    // The native bridge supplies a valid, bounded UTF-8 CString for this synchronous callback.
    let text = if status == 0 && !raw.is_null() {
        unsafe { CStr::from_ptr(raw) }.to_str().ok()
    } else {
        None
    };
    if let Ok(mut state) = broker().lock() {
        state.reply(generation, text);
    }
}
fn cancel_on_main(app: &tauri::AppHandle, generation: u64) {
    let _ = app.run_on_main_thread(move || unsafe { synkies_auth_browser_cancel(generation) });
}
#[tauri::command]
pub fn native_cloud_begin_authorize(
    app: tauri::AppHandle,
    request_id: String,
    url: String,
    callback_uri: String,
) -> Result<()> {
    validate(&url, &callback_uri, &app.config().identifier)?;
    let old = broker()
        .lock()
        .map_err(|_| FAILURE)?
        .begin(request_id, url, callback_uri)?;
    if let Some(generation) = old {
        cancel_on_main(&app, generation);
    }
    Ok(())
}
#[tauri::command]
pub fn native_cloud_cancel_authorize(app: tauri::AppHandle, request_id: String) -> Result<()> {
    let generation = broker().lock().map_err(|_| FAILURE)?.cancel(&request_id);
    if let Some(value) = generation {
        cancel_on_main(&app, value);
    }
    Ok(())
}
#[tauri::command]
pub async fn native_cloud_finish_authorize(
    app: tauri::AppHandle,
    request_id: String,
) -> Result<String> {
    let (generation, receiver, remaining, url, scheme, canceled) = {
        let mut state = broker().lock().map_err(|_| FAILURE)?;
        let p = state
            .pending
            .as_mut()
            .filter(|p| p.id == request_id)
            .ok_or(FAILURE)?;
        let remaining = LIFETIME.checked_sub(p.created.elapsed()).ok_or(FAILURE)?;
        (
            p.generation,
            p.receiver.take().ok_or(FAILURE)?,
            remaining,
            p.url.clone(),
            p.scheme.clone(),
            p.canceled.clone(),
        )
    };
    if app
        .run_on_main_thread(move || {
            if !canceled.load(Ordering::SeqCst) {
                unsafe {
                    synkies_auth_browser_start(generation, url.as_ptr(), scheme.as_ptr(), complete)
                };
            }
        })
        .is_err()
    {
        native_cloud_cancel_authorize(app, request_id)?;
        return Err(FAILURE.into());
    }
    let value = tauri::async_runtime::spawn_blocking(move || {
        receiver
            .recv_timeout(remaining)
            .unwrap_or_else(|_| Err(FAILURE.into()))
    })
    .await
    .map_err(|_| FAILURE)?;
    native_cloud_cancel_authorize(app, request_id)?;
    value
}
#[cfg(test)]
mod tests {
    use super::*;
    fn request(callback: &str) -> String {
        let mut url = Url::parse("https://synthetic-login.example/oauth2/authorize").unwrap();
        url.query_pairs_mut().extend_pairs([
            ("response_type", "code"),
            ("client_id", "syntheticclient"),
            ("redirect_uri", callback),
            ("scope", "openid peel/sync"),
            ("state", &"s".repeat(43)),
            ("nonce", &"n".repeat(43)),
            ("code_challenge_method", "S256"),
            ("code_challenge", &"c".repeat(43)),
        ]);
        url.into()
    }
    #[test]
    fn exact_app_callback_and_public_client_shape() {
        for app in [
            "com.peelnotes.desktop",
            "app.synkies.iphone",
            "app.synkies.iphone.dogfood",
        ] {
            let callback = format!("{app}:/auth/callback");
            assert!(validate(&request(&callback), &callback, app).is_ok());
            assert!(validate(&request(&callback), &callback, "other.app").is_err());
        }
        let callback = "com.peelnotes.desktop:/auth/callback";
        let url = request(callback);
        for bad in [
            url.replace("https:", "http:"),
            format!("{url}&client_secret=forbidden"),
            format!("{url}&state=duplicate"),
            url.replace("S256", "plain"),
            format!("{url}#fragment"),
        ] {
            assert!(validate(&bad, callback, "com.peelnotes.desktop").is_err());
        }
    }
    #[test]
    fn one_registration_cancel_and_late_reply_do_not_cross_attempts() {
        let mut state = Broker::default();
        let id = uuid::Uuid::new_v4().to_string();
        let cb = "com.peelnotes.desktop:/auth/callback";
        state.begin(id.clone(), request(cb), cb.into()).unwrap();
        let first = state.pending.as_ref().unwrap().generation;
        assert!(state
            .begin(uuid::Uuid::new_v4().to_string(), request(cb), cb.into())
            .is_err());
        let receiver = state.pending.as_mut().unwrap().receiver.take().unwrap();
        assert_eq!(state.cancel("foreign"), None);
        assert_eq!(state.cancel(&id), Some(first));
        assert!(receiver.recv().unwrap().is_err());
        let next = uuid::Uuid::new_v4().to_string();
        state.begin(next.clone(), request(cb), cb.into()).unwrap();
        state.reply(first, Some("old"));
        assert_eq!(state.pending.as_ref().unwrap().id, next);
        let generation = state.pending.as_ref().unwrap().generation;
        let receiver = state.pending.as_mut().unwrap().receiver.take().unwrap();
        state.reply(
            generation,
            Some(&format!("{cb}?state=synthetic&code=synthetic")),
        );
        assert!(receiver.recv().unwrap().is_ok());
        assert!(state.pending.is_none());
    }
    #[test]
    fn expired_registration_is_released_and_callback_origin_is_checked() {
        let mut state = Broker::default();
        let cb = "com.peelnotes.desktop:/auth/callback";
        state
            .begin(uuid::Uuid::new_v4().to_string(), request(cb), cb.into())
            .unwrap();
        let old = state.pending.as_ref().unwrap().generation;
        state.pending.as_mut().unwrap().created = Instant::now() - LIFETIME;
        assert_eq!(
            state
                .begin(uuid::Uuid::new_v4().to_string(), request(cb), cb.into())
                .unwrap(),
            Some(old)
        );
        let p = state.pending.as_mut().unwrap();
        let receiver = p.receiver.take().unwrap();
        let generation = p.generation;
        state.reply(generation, Some("other.app:/auth/callback?code=synthetic"));
        assert!(receiver.recv().unwrap().is_err());
    }
}
