use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    ffi::{c_char, CStr, CString},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::{sync_channel, Receiver, SyncSender},
        Arc, Mutex, OnceLock,
    },
    time::{Duration, Instant},
};
use tauri::Url;
const FAILURE: &str = "Native Cloud HTTP unavailable.";
const LIFETIME: Duration = Duration::from_secs(10);
const MAX_REQUEST: usize = 2 * 1024 * 1024;
const MAX_RESPONSE: usize = 640 * 1024;
const MAX_REPLY: usize = 900 * 1024;
type Result<T> = std::result::Result<T, String>;
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicCapability {
    version: u8,
    profile_id: String,
    provider_origin: String,
    user_pool_id: String,
    client_id: String,
    api_origin: String,
    callback_uri: String,
    required_scope: String,
}
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Config {
    provider_origin: String,
    user_pool_id: String,
    client_id: String,
    api_origin: String,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Request {
    url: String,
    method: String,
    headers: BTreeMap<String, String>,
    body: Option<String>,
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Response {
    url: String,
    status: u16,
    content_type: Option<String>,
    content_length: Option<String>,
    body_base64: String,
}
fn origin(text: &str) -> Result<()> {
    let url = Url::parse(text).map_err(|_| FAILURE)?;
    if text.len() > 2048
        || url.scheme() != "https"
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.origin().ascii_serialization() != text
    {
        return Err(FAILURE.into());
    }
    Ok(())
}
fn ascii(text: &str, max: usize) -> bool {
    !text.is_empty() && text.len() <= max && text.bytes().all(|b| b.is_ascii_graphic())
}
fn base64url(text: &str) -> bool {
    text.len() == 43
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}
fn callback(identifier: &str) -> Result<String> {
    if ![
        "com.peelnotes.desktop",
        "app.synkies.iphone",
        "app.synkies.iphone.dogfood",
    ]
    .contains(&identifier)
    {
        return Err(FAILURE.into());
    }
    Ok(format!("{identifier}:/auth/callback"))
}
impl Config {
    fn checked(value: serde_json::Value) -> Result<Self> {
        let c: Self = serde_json::from_value(value).map_err(|_| FAILURE)?;
        origin(&c.provider_origin)?;
        origin(&c.api_origin)?;
        let pool = c.user_pool_id.strip_prefix("us-east-1_").ok_or(FAILURE)?;
        if pool.is_empty()
            || pool.len() > 128
            || !pool.bytes().all(|b| b.is_ascii_alphanumeric())
            || c.client_id.is_empty()
            || c.client_id.len() > 128
            || !c.client_id.bytes().all(|b| b.is_ascii_alphanumeric())
            || c.provider_origin == c.api_origin
            || [c.provider_origin.as_str(), c.api_origin.as_str()]
                .contains(&"https://cognito-idp.us-east-1.amazonaws.com")
        {
            return Err(FAILURE.into());
        }
        Ok(c)
    }
}
fn capability(config: &tauri::Config) -> Result<Option<PublicCapability>> {
    let Some(value) = config.plugins.0.get("synkiesCloudHTTP") else {
        return Ok(None);
    };
    let c = Config::checked(value.clone())?;
    let callback_uri = callback(&config.identifier)?;
    let required_scope = "peel/sync";
    let encoded = serde_json::to_vec(&(
        1,
        &config.identifier,
        &c.provider_origin,
        &c.user_pool_id,
        &c.client_id,
        &c.api_origin,
        required_scope,
        &callback_uri,
    ))
    .map_err(|_| FAILURE)?;
    let mut output = [0u8; 44];
    let result = unsafe {
        synkies_public_profile(
            encoded.as_ptr(),
            encoded.len(),
            output.as_mut_ptr().cast::<c_char>(),
            output.len(),
        )
    };
    if result != 1 || output[43] != 0 {
        return Err(FAILURE.into());
    }
    // The bridge writes exactly43 ASCII bytes followed by NUL into this caller-owned buffer.
    let profile_id = std::str::from_utf8(&output[..43])
        .map_err(|_| FAILURE)?
        .to_owned();
    if !base64url(&profile_id) {
        return Err(FAILURE.into());
    }
    Ok(Some(PublicCapability {
        version: 1,
        profile_id,
        provider_origin: c.provider_origin,
        user_pool_id: c.user_pool_id,
        client_id: c.client_id,
        api_origin: c.api_origin,
        callback_uri,
        required_scope: required_scope.into(),
    }))
}
pub fn cloud_cache_path(
    base: &std::path::Path,
    config: &tauri::Config,
) -> Result<std::path::PathBuf> {
    let value = capability(config)
        .map_err(|_| "Native Cloud storage is unavailable.".to_string())?
        .ok_or_else(|| "Native Cloud storage is unavailable.".to_string())?;
    Ok(base.join(format!("cloud-cache-{}.sqlite3", value.profile_id)))
}
#[tauri::command]
pub fn native_cloud_capability(app: tauri::AppHandle) -> Result<Option<PublicCapability>> {
    capability(app.config())
}
fn validate(c: &Config, r: &Request, identifier: &str) -> Result<()> {
    let url = Url::parse(&r.url).map_err(|_| FAILURE)?;
    if r.url.len() > 16384
        || r.url.bytes().any(|b| b <= 32 || b == 127)
        || url.as_str() != r.url
        || url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || r.body.as_ref().is_some_and(|b| b.len() > MAX_REQUEST)
        || !["GET", "POST"].contains(&r.method.as_str())
        || (r.method == "GET" && r.body.is_some())
        || r.headers.get("accept").map(String::as_str) != Some("application/json")
    {
        return Err(FAILURE.into());
    }
    let target = url.origin().ascii_serialization();
    let content_type = r.headers.get("content-type").map(String::as_str);
    if target == c.api_origin {
        let authorization = r
            .headers
            .get("authorization")
            .and_then(|v| v.strip_prefix("Bearer "))
            .ok_or(FAILURE)?;
        let parts: Vec<_> = authorization.split('.').collect();
        if r.headers.len() != 3
            || content_type != Some("application/json")
            || authorization.len() > 8185
            || parts.len() != 3
            || parts.iter().any(|p| {
                p.is_empty()
                    || !p
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
            })
        {
            return Err(FAILURE.into());
        }
        let query: Vec<_> = url.query_pairs().collect();
        let page = || {
            query.len() == 2
                && query
                    .iter()
                    .filter(|(k, v)| k == "limit" && v == "32")
                    .count()
                    == 1
                && query
                    .iter()
                    .filter(|(k, v)| k == "pageToken" && !v.is_empty() && v.len() <= 4096)
                    .count()
                    == 1
        };
        let allowed = match (r.method.as_str(), url.path()) {
            ("GET", "/v1/library-context") => url.query().is_none(),
            ("POST", "/v1/mutations" | "/v1/sync/bootstrap") => {
                url.query().is_none() && r.body.as_ref().is_some_and(|b| !b.is_empty())
            }
            ("GET", "/v1/notes") => page(),
            ("GET", "/v1/sync") => {
                page()
                    || (query.len() == 1
                        && query[0].0 == "after"
                        && !query[0].1.is_empty()
                        && query[0].1.len() <= 4096)
            }
            _ => false,
        };
        if !allowed {
            return Err(FAILURE.into());
        }
    } else if target == c.provider_origin {
        if r.method != "POST"
            || url.path() != "/oauth2/token"
            || url.query().is_some()
            || r.headers.len() != 2
            || content_type != Some("application/x-www-form-urlencoded")
        {
            return Err(FAILURE.into());
        }
        let body = r
            .body
            .as_ref()
            .filter(|b| b.len() <= 65536)
            .ok_or(FAILURE)?;
        let mut form = Url::parse("https://synthetic.invalid").map_err(|_| FAILURE)?;
        form.set_query(Some(body));
        let pairs: Vec<_> = form.query_pairs().collect();
        let value = |key: &str| {
            pairs
                .iter()
                .find(|(k, _)| k == key)
                .map(|(_, v)| v.as_ref())
        };
        let keys: &[&str] = match value("grant_type") {
            Some("authorization_code") => &[
                "grant_type",
                "client_id",
                "redirect_uri",
                "code",
                "code_verifier",
            ],
            Some("refresh_token") => &["grant_type", "client_id", "refresh_token"],
            _ => return Err(FAILURE.into()),
        };
        if pairs.len() != keys.len()
            || keys
                .iter()
                .any(|key| pairs.iter().filter(|(k, _)| k == key).count() != 1)
            || value("client_id") != Some(c.client_id.as_str())
        {
            return Err(FAILURE.into());
        }
        if value("grant_type") == Some("refresh_token") {
            if !value("refresh_token").is_some_and(|v| ascii(v, 16384)) {
                return Err(FAILURE.into());
            }
        } else if value("redirect_uri") != Some(callback(identifier)?.as_str())
            || !value("code").is_some_and(|v| ascii(v, 4096))
            || !value("code_verifier").is_some_and(base64url)
        {
            return Err(FAILURE.into());
        }
    } else if target == "https://cognito-idp.us-east-1.amazonaws.com" {
        if r.method != "GET"
            || url.path() != format!("/{}/.well-known/jwks.json", c.user_pool_id)
            || url.query().is_some()
            || r.headers.len() != 2
            || content_type != Some("application/json")
        {
            return Err(FAILURE.into());
        }
    } else {
        return Err(FAILURE.into());
    }
    Ok(())
}
impl Response {
    fn checked(raw: &str, target: &str) -> Result<Self> {
        if raw.len() > MAX_REPLY {
            return Err(FAILURE.into());
        }
        let r: Self = serde_json::from_str(raw).map_err(|_| FAILURE)?;
        let unpadded = r.body_base64.trim_end_matches('=');
        let padding = r.body_base64.len() - unpadded.len();
        let decoded = (r.body_base64.len() / 4 * 3).checked_sub(padding);
        if r.url != target
            || !(200..600).contains(&r.status)
            || (300..400).contains(&r.status)
            || r.content_type
                .as_ref()
                .is_some_and(|s| s.len() > 256 || !s.is_ascii())
            || r.content_length.as_ref().is_some_and(|s| {
                s.len() > 20
                    || s.is_empty()
                    || !s.bytes().all(|b| b.is_ascii_digit())
                    || s.parse::<usize>().map_or(true, |v| v > MAX_RESPONSE)
            })
            || r.body_base64.len() > MAX_RESPONSE.div_ceil(3) * 4
            || !r.body_base64.len().is_multiple_of(4)
            || padding > 2
            || decoded.is_none_or(|n| n > MAX_RESPONSE)
            || !unpadded
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"+/".contains(&b))
        {
            return Err(FAILURE.into());
        }
        Ok(r)
    }
}
struct Pending {
    id: String,
    generation: u64,
    created: Instant,
    request: CString,
    target: String,
    canceled: Arc<AtomicBool>,
    sender: SyncSender<Result<Response>>,
    receiver: Option<Receiver<Result<Response>>>,
}
#[derive(Default)]
struct Broker {
    next: u64,
    pending: BTreeMap<String, Pending>,
}
impl Broker {
    fn cancel(&mut self, id: &str) -> Option<u64> {
        let p = self.pending.remove(id)?;
        p.canceled.store(true, Ordering::SeqCst);
        let _ = p.sender.try_send(Err(FAILURE.into()));
        Some(p.generation)
    }
    fn begin(&mut self, id: String, request: Request) -> Result<Vec<u64>> {
        let uuid = uuid::Uuid::parse_str(&id).map_err(|_| FAILURE)?;
        if uuid.to_string() != id
            || uuid.get_version_num() != 4
            || uuid.get_variant() != uuid::Variant::RFC4122
            || self.pending.contains_key(&id)
        {
            return Err(FAILURE.into());
        }
        let expired: Vec<_> = self
            .pending
            .iter()
            .filter(|(_, p)| p.created.elapsed() >= LIFETIME)
            .map(|(id, _)| id.clone())
            .collect();
        let canceled = expired.iter().filter_map(|id| self.cancel(id)).collect();
        if self.pending.len() >= 8 {
            return Err(FAILURE.into());
        }
        self.next = self.next.checked_add(1).ok_or(FAILURE)?;
        let (sender, receiver) = sync_channel(1);
        let target = request.url.clone();
        let request = CString::new(serde_json::to_string(&request).map_err(|_| FAILURE)?)
            .map_err(|_| FAILURE)?;
        self.pending.insert(
            id.clone(),
            Pending {
                id,
                generation: self.next,
                created: Instant::now(),
                request,
                target,
                canceled: Arc::new(AtomicBool::new(false)),
                sender,
                receiver: Some(receiver),
            },
        );
        Ok(canceled)
    }
    fn reply(&mut self, generation: u64, raw: Option<&str>) {
        let Some(id) = self
            .pending
            .values()
            .find(|p| p.generation == generation)
            .map(|p| p.id.clone())
        else {
            return;
        };
        let p = self.pending.remove(&id).expect("matched generation");
        p.canceled.store(true, Ordering::SeqCst);
        let value = raw
            .ok_or_else(|| FAILURE.to_string())
            .and_then(|s| Response::checked(s, &p.target));
        let _ = p.sender.try_send(value);
    }
}
static BROKER: OnceLock<Mutex<Broker>> = OnceLock::new();
fn broker() -> &'static Mutex<Broker> {
    BROKER.get_or_init(|| Mutex::new(Broker::default()))
}
extern "C" {
    fn synkies_public_profile(
        input: *const u8,
        length: usize,
        output: *mut c_char,
        capacity: usize,
    ) -> i32;
    fn synkies_http_start(
        generation: u64,
        request: *const c_char,
        reply: extern "C" fn(u64, *const c_char),
    );
    fn synkies_http_cancel(generation: u64);
}
extern "C" fn complete(generation: u64, raw: *const c_char) {
    // Foundation owns a bounded valid CString for the duration of this synchronous callback.
    let text = if raw.is_null() {
        None
    } else {
        unsafe { CStr::from_ptr(raw) }.to_str().ok()
    };
    if let Ok(mut b) = broker().lock() {
        b.reply(generation, text);
    }
}
fn cancel_on_main(app: &tauri::AppHandle, generation: u64) {
    let _ = app.run_on_main_thread(move || unsafe { synkies_http_cancel(generation) });
}
#[tauri::command]
pub fn native_cloud_begin_http(
    app: tauri::AppHandle,
    request_id: String,
    request: Request,
) -> Result<()> {
    let c = Config::checked(
        app.config()
            .plugins
            .0
            .get("synkiesCloudHTTP")
            .cloned()
            .ok_or(FAILURE)?,
    )?;
    validate(&c, &request, &app.config().identifier)?;
    let expired = broker()
        .lock()
        .map_err(|_| FAILURE)?
        .begin(request_id, request)?;
    for generation in expired {
        cancel_on_main(&app, generation);
    }
    Ok(())
}
#[tauri::command]
pub fn native_cloud_cancel_http(app: tauri::AppHandle, request_id: String) -> Result<()> {
    let generation = broker().lock().map_err(|_| FAILURE)?.cancel(&request_id);
    if let Some(generation) = generation {
        cancel_on_main(&app, generation);
    }
    Ok(())
}
#[tauri::command]
pub async fn native_cloud_finish_http(
    app: tauri::AppHandle,
    request_id: String,
) -> Result<Response> {
    let (generation, receiver, remaining, request, canceled) = {
        let mut b = broker().lock().map_err(|_| FAILURE)?;
        let p = b.pending.get_mut(&request_id).ok_or(FAILURE)?;
        (
            p.generation,
            p.receiver.take().ok_or(FAILURE)?,
            LIFETIME.checked_sub(p.created.elapsed()).ok_or(FAILURE)?,
            p.request.clone(),
            p.canceled.clone(),
        )
    };
    if app
        .run_on_main_thread(move || {
            if !canceled.load(Ordering::SeqCst) {
                unsafe { synkies_http_start(generation, request.as_ptr(), complete) };
            }
        })
        .is_err()
    {
        native_cloud_cancel_http(app, request_id)?;
        return Err(FAILURE.into());
    }
    let value = tauri::async_runtime::spawn_blocking(move || {
        receiver
            .recv_timeout(remaining)
            .unwrap_or_else(|_| Err(FAILURE.into()))
    })
    .await
    .map_err(|_| FAILURE)?;
    native_cloud_cancel_http(app, request_id)?;
    value
}
#[cfg(test)]
mod tests {
    use super::*;
    fn config() -> Config {
        Config::checked(serde_json::json!({"providerOrigin":"https://login.synthetic.invalid","apiOrigin":"https://api.synthetic.invalid","userPoolId":"us-east-1_synthetic","clientId":"syntheticclient"})).unwrap_or_else(|_| panic!("synthetic config"))
    }
    fn request(path: &str, method: &str, body: Option<&str>) -> Request {
        Request {
            url: format!("https://api.synthetic.invalid{path}"),
            method: method.into(),
            headers: BTreeMap::from([
                ("accept".into(), "application/json".into()),
                ("content-type".into(), "application/json".into()),
                (
                    "authorization".into(),
                    "Bearer synthetic.payload.signature".into(),
                ),
            ]),
            body: body.map(str::to_owned),
        }
    }
    fn permitted(r: &Request) -> bool {
        validate(&config(), r, "app.synkies.iphone").is_ok()
    }
    fn provider(body: &str) -> Request {
        let mut r = request("/oauth2/token", "POST", Some(body));
        r.url = "https://login.synthetic.invalid/oauth2/token".into();
        r.headers.remove("authorization");
        r.headers.insert(
            "content-type".into(),
            "application/x-www-form-urlencoded".into(),
        );
        r
    }
    fn response(url: &str) -> String {
        serde_json::json!({"url":url,"status":200,"contentType":"application/json","contentLength":"2","bodyBase64":"e30="}).to_string()
    }
    #[test]
    fn bundled_public_configuration_is_exact_and_absence_refuses() {
        for value in [
            serde_json::Value::Null,
            serde_json::json!({}),
            serde_json::json!({"providerOrigin":"https://login.synthetic.invalid","apiOrigin":"https://api.synthetic.invalid","userPoolId":"us-east-1_synthetic","clientId":"syntheticclient","extra":true}),
        ] {
            assert!(Config::checked(value).is_err());
        }
        for (key, value) in [
            ("providerOrigin", "http://login.synthetic.invalid"),
            ("providerOrigin", "https://secret@login.synthetic.invalid"),
            ("apiOrigin", "https://api.synthetic.invalid/path"),
            ("apiOrigin", "https://login.synthetic.invalid"),
            ("apiOrigin", "https://cognito-idp.us-east-1.amazonaws.com"),
            ("userPoolId", "us-west-2_wrong"),
            ("clientId", ""),
        ] {
            let mut input = serde_json::json!({"providerOrigin":"https://login.synthetic.invalid","apiOrigin":"https://api.synthetic.invalid","userPoolId":"us-east-1_synthetic","clientId":"syntheticclient"});
            input[key] = value.into();
            assert!(Config::checked(input).is_err());
        }
    }
    #[test]
    fn fixed_api_routes_methods_queries_and_headers() {
        for (path, method, body) in [
            ("/v1/library-context", "GET", None),
            ("/v1/mutations", "POST", Some("{}")),
            ("/v1/sync/bootstrap", "POST", Some("{}")),
            ("/v1/notes?pageToken=synthetic&limit=32", "GET", None),
            ("/v1/sync?pageToken=synthetic&limit=32", "GET", None),
            ("/v1/sync?after=synthetic", "GET", None),
        ] {
            assert!(permitted(&request(path, method, body)));
        }
        for (path, method, body) in [
            ("/v1/library-context?extra=true", "GET", None),
            ("/v1/mutations", "GET", None),
            ("/v1/mutations", "POST", None),
            ("/v1/notes", "GET", None),
            ("/v1/sync?pageToken=x&limit=33", "GET", None),
            ("/v1/sync?after=x&after=y", "GET", None),
            ("/v1/unknown", "POST", Some("{}")),
            ("/v1/library-context", "GET", Some("")),
        ] {
            assert!(!permitted(&request(path, method, body)));
        }
        for url in [
            "http://api.synthetic.invalid/v1/library-context",
            "https://foreign.invalid/v1/library-context",
            "https://api.synthetic.invalid:8443/v1/library-context",
            "https://secret@api.synthetic.invalid/v1/library-context",
            "https://api.synthetic.invalid/v1/library-context#fragment",
            "https://api.synthetic.invalid/../v1/library-context",
        ] {
            let mut r = request("/v1/library-context", "GET", None);
            r.url = url.into();
            assert!(!permitted(&r));
        }
        for (key, value) in [
            ("cookie", "synthetic"),
            ("authorization", "Basic synthetic"),
            ("authorization", "Bearer wrong"),
            ("accept", "text/html"),
            ("content-type", "text/plain"),
        ] {
            let mut r = request("/v1/library-context", "GET", None);
            r.headers.insert(key.into(), value.into());
            assert!(!permitted(&r));
        }
    }
    #[test]
    fn provider_grants_are_captured_public_client_and_callback_only() {
        let mut form = Url::parse("https://synthetic.invalid").unwrap();
        form.query_pairs_mut()
            .append_pair("grant_type", "refresh_token")
            .append_pair("client_id", "syntheticclient")
            .append_pair("refresh_token", "x+=");
        let refresh = form.query().unwrap();
        assert!(permitted(&provider(refresh)));
        let code=format!("grant_type=authorization_code&client_id=syntheticclient&redirect_uri=app.synkies.iphone%3A%2Fauth%2Fcallback&code=synthetic&code_verifier={}","a".repeat(43));
        assert!(permitted(&provider(&code)));
        for body in [
            refresh.replace("syntheticclient", "foreignclient"),
            format!("{refresh}&client_secret=forbidden"),
            format!("{refresh}&refresh_token=duplicate"),
            refresh.replace("x%2B%3D", ""),
            code.replace("iphone%3A", "iphone.dogfood%3A"),
            code.replace(&"a".repeat(43), "short"),
        ] {
            assert!(!permitted(&provider(&body)));
        }
        let mut r = provider(refresh);
        r.headers.insert(
            "authorization".into(),
            "Bearer synthetic.payload.signature".into(),
        );
        assert!(!permitted(&r));
    }
    #[test]
    fn issuer_jwks_is_fixed_and_has_no_bearer() {
        let mut r = request("/v1/library-context", "GET", None);
        r.url =
            "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_synthetic/.well-known/jwks.json"
                .into();
        r.headers.remove("authorization");
        assert!(permitted(&r));
        for url in ["https://cognito-idp.us-east-1.amazonaws.com/us-east-1_foreign/.well-known/jwks.json","https://cognito-idp.us-east-1.amazonaws.com/us-east-1_synthetic/.well-known/jwks.json?extra=true"] {let mut bad=r.clone();bad.url=url.into();assert!(!permitted(&bad));}
        r.headers.insert(
            "authorization".into(),
            "Bearer synthetic.payload.signature".into(),
        );
        assert!(!permitted(&r));
    }
    #[test]
    fn byte_and_response_destination_bounds_refuse_without_raw_errors() {
        let mut r = request("/v1/mutations", "POST", Some("{}"));
        r.body = Some("x".repeat(MAX_REQUEST));
        assert!(permitted(&r));
        r.body.as_mut().unwrap().push('x');
        assert!(!permitted(&r));
        let target = "https://api.synthetic.invalid/v1/library-context";
        assert!(Response::checked(&response(target), target).is_ok());
        let base: serde_json::Value = serde_json::from_str(&response(target)).unwrap();
        for (key, value) in [
            ("url", serde_json::json!("https://foreign.invalid")),
            ("status", serde_json::json!(302)),
            (
                "contentLength",
                serde_json::json!((MAX_RESPONSE + 1).to_string()),
            ),
            ("bodyBase64", serde_json::json!("A===")),
            (
                "bodyBase64",
                serde_json::json!("A".repeat(MAX_RESPONSE.div_ceil(3) * 4)),
            ),
        ] {
            let mut bad = base.clone();
            bad[key] = value;
            assert_eq!(
                Response::checked(&bad.to_string(), target).err().as_deref(),
                Some(FAILURE)
            );
        }
    }
    #[test]
    fn bounded_broker_cancellation_and_late_generation_isolation() {
        let mut b = Broker::default();
        let id = uuid::Uuid::new_v4().to_string();
        assert!(b
            .begin(id.clone(), request("/v1/library-context", "GET", None))
            .is_ok());
        let p = b.pending.get_mut(&id).unwrap();
        let generation = p.generation;
        let canceled = p.canceled.clone();
        let receiver = p.receiver.take().unwrap();
        assert!(p.receiver.take().is_none());
        assert_eq!(b.cancel(&id), Some(generation));
        assert!(canceled.load(Ordering::SeqCst));
        assert!(receiver
            .recv_timeout(Duration::from_millis(10))
            .unwrap()
            .is_err());
        let next = uuid::Uuid::new_v4().to_string();
        assert!(b
            .begin(next.clone(), request("/v1/library-context", "GET", None))
            .is_ok());
        b.reply(
            generation,
            Some(&response(
                "https://api.synthetic.invalid/v1/library-context",
            )),
        );
        assert!(b.pending.contains_key(&next));
        for _ in 1..8 {
            assert!(b
                .begin(
                    uuid::Uuid::new_v4().to_string(),
                    request("/v1/library-context", "GET", None)
                )
                .is_ok());
        }
        assert!(b
            .begin(
                uuid::Uuid::new_v4().to_string(),
                request("/v1/library-context", "GET", None)
            )
            .is_err());
    }
    #[test]
    fn expired_registration_is_canceled_before_replacement_and_reply_consumed_once() {
        let mut b = Broker::default();
        let id = uuid::Uuid::new_v4().to_string();
        b.begin(id.clone(), request("/v1/library-context", "GET", None))
            .unwrap();
        let p = b.pending.get_mut(&id).unwrap();
        p.created = Instant::now() - LIFETIME - Duration::from_secs(1);
        let old = p.generation;
        let receiver = p.receiver.take().unwrap();
        let next = uuid::Uuid::new_v4().to_string();
        assert_eq!(
            b.begin(next.clone(), request("/v1/library-context", "GET", None))
                .unwrap(),
            vec![old]
        );
        assert!(receiver
            .recv_timeout(Duration::from_millis(10))
            .unwrap()
            .is_err());
        let p = b.pending.get_mut(&next).unwrap();
        let generation = p.generation;
        let receiver = p.receiver.take().unwrap();
        let target = p.target.clone();
        b.reply(generation, Some(&response(&target)));
        assert!(receiver
            .recv_timeout(Duration::from_millis(10))
            .unwrap()
            .is_ok());
        b.reply(generation, Some(&response(&target)));
        assert!(b.pending.is_empty());
    }
    fn app_config(identifier: &str) -> tauri::Config {
        let mut c = tauri::Config {
            identifier: identifier.into(),
            ..Default::default()
        };
        c.plugins.0.insert("synkiesCloudHTTP".into(), serde_json::json!({"providerOrigin":"https://login.synthetic.invalid","apiOrigin":"https://api.synthetic.invalid","userPoolId":"us-east-1_synthetic","clientId":"syntheticclient"}));
        c
    }
    #[test]
    fn public_profile_matches_versioned_reference_vectors() {
        for (identifier, expected) in [
            (
                "com.peelnotes.desktop",
                "tU3dXzy7NhkFT0oTpbp8rp8QTawTq032R2Rwo0ghs6U",
            ),
            (
                "app.synkies.iphone",
                "VQ12wCcXHvlOcRML5u4SSOzeLLPkO0uGTe4pZnSqCb0",
            ),
            (
                "app.synkies.iphone.dogfood",
                "21loVf-LLCpV6x_ZNV33eNPYT6eQ6rb8h0y4TaXcY6c",
            ),
        ] {
            let c = app_config(identifier);
            let value = capability(&c).unwrap().unwrap();
            assert_eq!(value.version, 1);
            assert_eq!(value.profile_id, expected);
            assert_eq!(value.callback_uri, format!("{identifier}:/auth/callback"));
            assert_eq!(value.required_scope, "peel/sync");
            let encoded = serde_json::to_value(value).unwrap();
            assert_eq!(encoded.as_object().unwrap().len(), 8);
        }
    }
    #[test]
    fn missing_capability_and_invalid_policy_do_not_grant_a_profile() {
        let mut c = tauri::Config::default();
        assert!(capability(&c).unwrap().is_none());
        assert!(cloud_cache_path(std::path::Path::new("/synthetic"), &c).is_err());
        c = app_config("foreign.application");
        assert!(capability(&c).is_err());
        c = app_config("app.synkies.iphone");
        c.plugins.0.get_mut("synkiesCloudHTTP").unwrap()["extra"] = true.into();
        assert!(capability(&c).is_err());
    }
    #[test]
    fn profile_path_keeps_legacy_cloud_and_local_files_untouched() {
        let folder = tempfile::tempdir().unwrap();
        let legacy = folder.path().join("cloud-cache.sqlite3");
        let local = folder.path().join("notes.sqlite3");
        std::fs::write(&legacy, b"synthetic legacy fixture").unwrap();
        std::fs::write(&local, b"synthetic Local fixture").unwrap();
        let c = app_config("app.synkies.iphone");
        let path = cloud_cache_path(folder.path(), &c).unwrap();
        assert_eq!(
            path.file_name().unwrap(),
            "cloud-cache-VQ12wCcXHvlOcRML5u4SSOzeLLPkO0uGTe4pZnSqCb0.sqlite3"
        );
        assert!(!path.exists());
        assert_eq!(std::fs::read(legacy).unwrap(), b"synthetic legacy fixture");
        assert_eq!(std::fs::read(local).unwrap(), b"synthetic Local fixture");
    }
    #[test]
    fn public_profile_bridge_refuses_invalid_buffer_bounds() {
        let mut output = [0u8; 44];
        assert_eq!(
            unsafe {
                synkies_public_profile(
                    std::ptr::null(),
                    1,
                    output.as_mut_ptr().cast::<c_char>(),
                    output.len(),
                )
            },
            0
        );
        assert_eq!(
            unsafe {
                synkies_public_profile(b"x".as_ptr(), 1, output.as_mut_ptr().cast::<c_char>(), 43)
            },
            0
        );
    }
}
