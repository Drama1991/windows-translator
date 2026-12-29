use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

// ---------------------------------------------------------------- settings

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    /// "system" | "light" | "dark"
    pub theme: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            base_url: "https://api.openai.com/v1".into(),
            api_key: String::new(),
            model: "gpt-4o-mini".into(),
            theme: "system".into(),
        }
    }
}

fn settings_path(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_config_dir().ok()?;
    Some(dir.join("settings.json"))
}

#[tauri::command]
fn get_settings(app: AppHandle) -> Settings {
    // NOTE: the API key currently lives in this local JSON file. It is never
    // logged. TODO: move it to the Windows Credential Manager.
    if let Some(path) = settings_path(&app) {
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(s) = serde_json::from_str::<Settings>(&raw) {
                return s;
            }
        }
    }
    Settings::default()
}

#[tauri::command]
fn save_settings(app: AppHandle, settings: Settings) -> Result<(), String> {
    let path = settings_path(&app).ok_or("no config dir")?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let raw = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fs::write(&path, raw).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- clipboard / keys

fn clipboard_get() -> Option<String> {
    arboard::Clipboard::new().ok()?.get_text().ok()
}

fn clipboard_set(text: &str) {
    if let Ok(mut cb) = arboard::Clipboard::new() {
        let _ = cb.set_text(text.to_owned());
    }
}

fn clipboard_clear() {
    if let Ok(mut cb) = arboard::Clipboard::new() {
        let _ = cb.clear();
    }
}

/// Simulate Ctrl+<key> on Windows. No-op elsewhere (dev builds on Linux/macOS
/// still compile; selection capture is a Windows feature of this app).
#[cfg(windows)]
fn simulate_ctrl_key(key: u16) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY,
        VK_CONTROL, VK_MENU,
    };

    fn input(vk: VIRTUAL_KEY, up: bool) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    dwFlags: if up { KEYEVENTF_KEYUP } else { Default::default() },
                    ..Default::default()
                },
            },
        }
    }

    let inputs = [
        // The user may still be holding Alt from the hotkey; release it first
        // so the target app sees a plain Ctrl+<key>.
        input(VK_MENU, true),
        input(VK_CONTROL, false),
        input(VIRTUAL_KEY(key), false),
        input(VIRTUAL_KEY(key), true),
        input(VK_CONTROL, true),
    ];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

#[cfg(not(windows))]
fn simulate_ctrl_key(_key: u16) {}

const VK_C: u16 = 0x43;
const VK_V: u16 = 0x56;

// ---------------------------------------------------------------- window helpers

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

/// Show the popup near the mouse cursor, clamped to the monitor it is on.
fn show_near_cursor(app: &AppHandle) {
    let Some(win) = main_window(app) else { return };
    if let Ok(cursor) = win.cursor_position() {
        let scale = win.scale_factor().unwrap_or(1.0);
        let size = win.outer_size().unwrap_or(PhysicalSize::new(420, 300));
        let mut x = cursor.x + 14.0 * scale;
        let mut y = cursor.y + 18.0 * scale;
        if let Ok(Some(monitor)) = app.monitor_from_point(cursor.x, cursor.y) {
            let mpos = monitor.position();
            let msize = monitor.size();
            let right = mpos.x as f64 + msize.width as f64;
            let bottom = mpos.y as f64 + msize.height as f64;
            if x + size.width as f64 > right {
                x = (cursor.x - size.width as f64 - 14.0 * scale).max(mpos.x as f64);
            }
            if y + size.height as f64 > bottom {
                y = (cursor.y - size.height as f64 - 18.0 * scale).max(mpos.y as f64);
            }
        }
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
    let _ = win.show();
    let _ = win.set_focus();
}

/// Show the popup centered on the monitor containing the cursor.
fn show_centered(app: &AppHandle) {
    let Some(win) = main_window(app) else { return };
    if let Ok(cursor) = win.cursor_position() {
        if let Ok(Some(monitor)) = app.monitor_from_point(cursor.x, cursor.y) {
            let mpos = monitor.position();
            let msize = monitor.size();
            let size = win.outer_size().unwrap_or(PhysicalSize::new(420, 300));
            let x = mpos.x as f64 + (msize.width as f64 - size.width as f64) / 2.0;
            let y = mpos.y as f64 + (msize.height as f64 - size.height as f64) / 3.0;
            let _ = win.set_position(PhysicalPosition::new(x, y));
        }
    }
    let _ = win.show();
    let _ = win.set_focus();
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ShowPayload {
    mode: &'static str, // "selection" | "input" | "settings" | "ocr"
    text: String,
}

fn emit_show(app: &AppHandle, mode: &'static str, text: String) {
    let _ = app.emit("show", ShowPayload { mode, text });
}

/// Alt+D: grab the current selection via a synthetic Ctrl+C, then pop up.
fn capture_selection(app: AppHandle) {
    std::thread::spawn(move || {
        let previous = clipboard_get();
        clipboard_clear();
        std::thread::sleep(Duration::from_millis(60));
        simulate_ctrl_key(VK_C);

        // Give the foreground app time to write the clipboard; retry once.
        let mut selected = String::new();
        for _ in 0..2 {
            std::thread::sleep(Duration::from_millis(140));
            if let Some(t) = clipboard_get() {
                if !t.trim().is_empty() {
                    selected = t;
                    break;
                }
            }
        }

        // Restore whatever the user had on the clipboard before.
        match &previous {
            Some(old) => clipboard_set(old),
            None => clipboard_clear(),
        }

        show_near_cursor(&app);
        emit_show(&app, "selection", selected);
    });
}

fn open_input(app: &AppHandle) {
    show_centered(app);
    emit_show(app, "input", String::new());
}

fn open_settings(app: &AppHandle) {
    show_centered(app);
    emit_show(app, "settings", String::new());
}

fn ocr_placeholder(app: &AppHandle) {
    // Screenshot OCR is intentionally not implemented in this first slice;
    // the frontend shows a "coming soon" notice instead of pretending.
    show_centered(app);
    emit_show(app, "ocr", String::new());
}

// ---------------------------------------------------------------- commands

static HEIGHT_ANIM_GEN: AtomicU64 = AtomicU64::new(0);

/// Frontend measures its content and asks for a new logical height; animate
/// the native window height so growth/shrinkage feels smooth, not jumpy.
#[tauri::command]
fn set_window_height(window: WebviewWindow, height: f64) {
    let scale = window.scale_factor().unwrap_or(1.0);
    let target = (height * scale).round().clamp(160.0 * scale, 720.0 * scale) as u32;
    let Ok(current) = window.inner_size() else { return };
    if current.height.abs_diff(target) < 2 {
        return;
    }
    let gen = HEIGHT_ANIM_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    let width = current.width;
    let start = current.height as f64;
    std::thread::spawn(move || {
        let steps = 14;
        for i in 1..=steps {
            if HEIGHT_ANIM_GEN.load(Ordering::SeqCst) != gen {
                return; // superseded by a newer resize
            }
            let t = i as f64 / steps as f64;
            // ease-out cubic
            let eased = 1.0 - (1.0 - t).powi(3);
            let h = (start + (target as f64 - start) * eased).round() as u32;
            let _ = window.set_size(PhysicalSize::new(width, h));
            std::thread::sleep(Duration::from_millis(12));
        }
    });
}

#[tauri::command]
fn hide_window(window: WebviewWindow) {
    let _ = window.hide();
}

#[tauri::command]
fn copy_text(text: String) {
    clipboard_set(&text);
}

/// Copy the translation, hide, and paste it back into the previously focused
/// app. Best effort: fails silently if the target app rejects synthetic
/// input (e.g. elevated/admin windows, some games, secure desktops).
#[tauri::command]
fn paste_back(app: AppHandle, text: String) {
    std::thread::spawn(move || {
        let previous = clipboard_get();
        clipboard_set(&text);
        if let Some(win) = main_window(&app) {
            let _ = win.hide();
        }
        std::thread::sleep(Duration::from_millis(220));
        simulate_ctrl_key(VK_V);
        std::thread::sleep(Duration::from_millis(600));
        if let Some(old) = previous {
            clipboard_set(&old);
        }
    });
}

// ---------------------------------------------------------------- app

#[cfg(windows)]
fn apply_window_effects(window: &WebviewWindow) {
    use tauri::window::{Effect, EffectState, EffectsBuilder};
    // Acrylic reads as the Bob-like frosted popup; Mica is the fallback on
    // builds where Acrylic misbehaves.
    let acrylic = EffectsBuilder::new()
        .effect(Effect::Acrylic)
        .state(EffectState::Active)
        .build();
    if window.set_effects(acrylic).is_err() {
        let mica = EffectsBuilder::new()
            .effect(Effect::Mica)
            .state(EffectState::Active)
            .build();
        let _ = window.set_effects(mica);
    }
}

pub fn run() {
    let shortcut_plugin = tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
            if event.state() != ShortcutState::Pressed {
                return;
            }
            match shortcut.key {
                Code::KeyD => capture_selection(app.clone()),
                Code::KeyA => open_input(app),
                Code::KeyS => ocr_placeholder(app),
                _ => {}
            }
        })
        .build();

    tauri::Builder::default()
        .plugin(shortcut_plugin)
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            set_window_height,
            hide_window,
            copy_text,
            paste_back
        ])
        .setup(|app| {
            #[cfg(windows)]
            if let Some(win) = main_window(app.handle()) {
                apply_window_effects(&win);
            }

            // Global shortcuts: Alt+D selection, Alt+A input, Alt+S OCR (placeholder).
            for code in [Code::KeyD, Code::KeyA, Code::KeyS] {
                let shortcut = Shortcut::new(Some(Modifiers::ALT), code);
                if let Err(e) = app.global_shortcut().register(shortcut) {
                    eprintln!("failed to register shortcut {code:?}: {e}");
                }
            }

            // Tray icon + menu.
            let input_item = MenuItem::with_id(app, "input", "输入翻译  Alt+A", true, None::<&str>)?;
            let selection_item =
                MenuItem::with_id(app, "selection", "划词翻译  Alt+D", true, None::<&str>)?;
            let ocr_item = MenuItem::with_id(app, "ocr", "截图翻译  Alt+S", true, None::<&str>)?;
            let settings_item = MenuItem::with_id(app, "settings", "设置", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &selection_item,
                    &input_item,
                    &ocr_item,
                    &PredefinedMenuItem::separator(app)?,
                    &settings_item,
                    &PredefinedMenuItem::separator(app)?,
                    &quit_item,
                ],
            )?;

            let mut tray = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("翻译")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "input" => open_input(app),
                    "selection" => capture_selection(app.clone()),
                    "ocr" => ocr_placeholder(app),
                    "settings" => open_settings(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        open_input(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon().cloned() {
                tray = tray.icon(icon);
            }
            tray.build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
