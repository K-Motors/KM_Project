use std::path::Path;
use std::sync::Mutex;

use tauri::Manager;
use tauri_plugin_fs::FsExt;

/// File the application was launched with (e.g. double-click on a .kmproj file),
/// waiting for the UI to open it.
#[derive(Default)]
struct PendingFile(Mutex<Option<String>>);

/// Returns, once, the file the application was launched with.
#[tauri::command]
fn take_pending_file(state: tauri::State<PendingFile>) -> Option<String> {
    state.0.lock().unwrap().take()
}

/// The UI can only read and write the files chosen in the system dialogs.
/// A file opened from outside the app (file manager, command line) is allowed explicitly.
fn set_pending_file(app: &tauri::AppHandle, path: &Path) -> String {
    let _ = app.fs_scope().allow_file(path);
    let path = path.to_string_lossy().into_owned();
    *app.state::<PendingFile>().0.lock().unwrap() = Some(path.clone());
    path
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        // Keeps access to the files opened or saved by the user across restarts
        // (recent files, last file reopened at startup). Must come after the fs plugin.
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(PendingFile::default())
        .invoke_handler(tauri::generate_handler![take_pending_file])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            // Linux and Windows pass the file to open as a command-line argument.
            if let Some(arg) = std::env::args().skip(1).find(|a| !a.starts_with('-')) {
                let path = Path::new(&arg);
                if path.is_file() {
                    set_pending_file(app.handle(), path);
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, _event| {
            // macOS sends the files to open as an event, also while the app is running.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                use tauri::Emitter;
                for url in urls {
                    if let Ok(path) = url.to_file_path() {
                        let path = set_pending_file(_app, &path);
                        let _ = _app.emit("open-file", path);
                    }
                }
            }
        });
}
