pub mod db;
pub mod engine;
pub mod importers;

use db::{NewGameInput, StoredAnalysisRow, StoredGame};
use engine::NativeStockfishState;
use rusqlite::Connection;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::ipc::Channel;
use tauri::{Manager, State};

pub struct AppState {
    pub db: Mutex<Connection>,
    pub stockfish: Arc<Mutex<NativeStockfishState>>,
}

#[tauri::command]
fn discover_stockfish() -> Vec<String> {
    engine::discover_stockfish_binaries()
}

#[tauri::command]
fn start_native_stockfish(
    state: State<'_, AppState>,
    binary_path: String,
    on_line: Channel<String>,
) -> Result<(), String> {
    engine::spawn_native_stockfish(state.stockfish.clone(), &binary_path, on_line)
}

#[tauri::command]
fn send_native_uci(state: State<'_, AppState>, command: String) -> Result<(), String> {
    engine::send_uci_command(&state.stockfish, &command)
}

#[tauri::command]
fn save_game(state: State<'_, AppState>, game: NewGameInput) -> Result<i64, String> {
    let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
    db::insert_or_get_game(&conn, &game).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_saved_games(state: State<'_, AppState>, limit: Option<i64>) -> Result<Vec<StoredGame>, String> {
    let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
    db::list_games(&conn, limit.unwrap_or(50)).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_game_review(
    state: State<'_, AppState>,
    game_id: i64,
    white_accuracy: f64,
    black_accuracy: f64,
    rows: Vec<StoredAnalysisRow>,
) -> Result<(), String> {
    let mut conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
    db::save_game_analysis(&mut conn, game_id, white_accuracy, black_accuracy, &rows)
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn import_chesscom_games(
    state: State<'_, AppState>,
    username: String,
    max_games: Option<usize>,
) -> Result<Vec<StoredGame>, String> {
    let fetched = importers::fetch_chesscom_recent_games(&username, max_games.unwrap_or(15)).await?;
    let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
    for g in &fetched {
        let _ = db::insert_or_get_game(&conn, g);
    }
    db::list_games(&conn, 50).map_err(|e| e.to_string())
}

#[tauri::command]
async fn import_lichess_games(
    state: State<'_, AppState>,
    username: String,
    max_games: Option<usize>,
) -> Result<Vec<StoredGame>, String> {
    let fetched = importers::fetch_lichess_recent_games(&username, max_games.unwrap_or(15)).await?;
    let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
    for g in &fetched {
        let _ = db::insert_or_get_game(&conn, g);
    }
    db::list_games(&conn, 50).map_err(|e| e.to_string())
}

#[tauri::command]
fn export_db_backup(app: tauri::AppHandle, dest_path: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let src = dir.join("chess_trainer.db");
    std::fs::copy(&src, &dest_path).map_err(|e| format!("Backup failed: {e}"))?;
    Ok(())
}

#[tauri::command]
fn import_db_backup(app: tauri::AppHandle, src_path: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let _ = std::fs::create_dir_all(&dir);
    let dest = dir.join("chess_trainer.db");
    std::fs::copy(&src_path, &dest).map_err(|e| format!("Restore failed: {e}"))?;
    Ok(())
}

fn resolve_db_path(app: &tauri::App) -> PathBuf {
    if let Ok(dir) = app.path().app_data_dir() {
        let _ = std::fs::create_dir_all(&dir);
        return dir.join("chess_trainer.db");
    }
    PathBuf::from("chess_trainer.db")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let db_path = resolve_db_path(app);
            let conn = Connection::open(db_path).expect("failed to open SQLite database");
            db::init_db(&conn).expect("failed to initialize SQLite schema");

            app.manage(AppState {
                db: Mutex::new(conn),
                stockfish: Arc::new(Mutex::new(NativeStockfishState::default())),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            discover_stockfish,
            start_native_stockfish,
            send_native_uci,
            save_game,
            list_saved_games,
            save_game_review,
            import_chesscom_games,
            import_lichess_games,
            export_db_backup,
            import_db_backup,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    #[test]
    fn tauri_shell_crate_links() {
        assert_eq!(env!("CARGO_PKG_NAME"), "chess-trainer");
    }
}
