// The desktop shell. Everything Cartwright does happens in the web page it
// shows; this adds a native Save window, updates, and a place in the
// computer's keychain for the AI keys.

/** The keychain entry's service name: the app's identifier. */
const SERVICE: &str = "dev.borck.cartwright";
/** Maximum length for an API key stored in the OS keychain (fits Windows Credential Manager). */
const MAX_SECRET_BYTES: usize = 2048;

/** Only these two keys can be stored, so the page cannot use the keychain for anything else. */
fn entry(name: &str) -> Result<keyring::Entry, String> {
    match name {
        "anthropic" | "openai" => keyring::Entry::new(SERVICE, name).map_err(|e| e.to_string()),
        _ => Err(format!("no such key: {name}")),
    }
}

#[tauri::command]
async fn secret_get(name: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || match entry(&name)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn secret_set(name: String, value: String) -> Result<(), String> {
    if value.len() > MAX_SECRET_BYTES {
        return Err("API key is too long to store in the keychain.".to_string());
    }
    if value.bytes().any(|b| b == 0) {
        return Err("API key contains an invalid character.".to_string());
    }
    tauri::async_runtime::spawn_blocking(move || {
        entry(&name)?
            .set_password(&value)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn secret_delete(name: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || match entry(&name)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            secret_get,
            secret_set,
            secret_delete
        ])
        .run(tauri::generate_context!())
        .expect("error while running Cartwright");
}
