use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::ipc::Channel;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub struct NativeStockfishState {
    pub child: Option<Child>,
    pub stdin: Option<ChildStdin>,
    pub binary_path: Option<String>,
}

impl Default for NativeStockfishState {
    fn default() -> Self {
        Self {
            child: None,
            stdin: None,
            binary_path: None,
        }
    }
}

fn scan_dir_for_stockfish(dir: &Path, depth: u8, out: &mut Vec<String>) {
    if depth == 0 || !dir.is_dir() {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                let lower = name.to_ascii_lowercase();
                if lower.starts_with("stockfish") && lower.ends_with(".exe") {
                    out.push(path.to_string_lossy().to_string());
                }
            }
        } else if path.is_dir() {
            scan_dir_for_stockfish(&path, depth - 1, out);
        }
    }
}

pub fn discover_stockfish_binaries() -> Vec<String> {
    let mut found = Vec::new();

    if let Ok(path_env) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_env) {
            let candidate = dir.join("stockfish.exe");
            if candidate.is_file() {
                found.push(candidate.to_string_lossy().to_string());
            }
        }
    }

    if let Ok(profile) = std::env::var("USERPROFILE") {
        let base = PathBuf::from(profile);
        scan_dir_for_stockfish(&base.join("Downloads"), 3, &mut found);
        scan_dir_for_stockfish(&base.join("Desktop"), 2, &mut found);
    }
    scan_dir_for_stockfish(Path::new("C:\\Program Files"), 2, &mut found);

    found.sort();
    found.dedup();
    found
}

pub fn spawn_native_stockfish(
    state_arc: Arc<Mutex<NativeStockfishState>>,
    binary_path: &str,
    on_line: Channel<String>,
) -> Result<(), String> {
    let mut guard = state_arc.lock().map_err(|_| "Lock poisoned".to_string())?;
    if let Some(mut old) = guard.child.take() {
        let _ = old.kill();
    }
    guard.stdin = None;

    let mut cmd = Command::new(binary_path);
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn Stockfish at {binary_path}: {e}"))?;

    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Failed to open Stockfish stdin".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to open Stockfish stdout".to_string())?;

    guard.child = Some(child);
    guard.stdin = Some(stdin);
    guard.binary_path = Some(binary_path.to_string());

    std::thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line in reader.lines().map_while(Result::ok) {
            let _ = on_line.send(line);
        }
    });

    Ok(())
}

pub fn send_uci_command(
    state_arc: &Arc<Mutex<NativeStockfishState>>,
    command: &str,
) -> Result<(), String> {
    let mut guard = state_arc.lock().map_err(|_| "Lock poisoned".to_string())?;
    let stdin = guard
        .stdin
        .as_mut()
        .ok_or_else(|| "Native Stockfish is not running".to_string())?;
    writeln!(stdin, "{command}").map_err(|e| format!("Failed writing UCI command: {e}"))?;
    stdin
        .flush()
        .map_err(|e| format!("Failed flushing UCI command: {e}"))?;
    Ok(())
}
