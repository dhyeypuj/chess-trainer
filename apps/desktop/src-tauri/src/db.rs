use rusqlite::{params, Connection, Result};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredGame {
    pub id: i64,
    pub white_name: String,
    pub black_name: String,
    pub white_elo: Option<i64>,
    pub black_elo: Option<i64>,
    pub source: String,
    pub external_id: Option<String>,
    pub external_url: Option<String>,
    pub eco_code: Option<String>,
    pub opening_name: Option<String>,
    pub initial_fen: String,
    pub pgn: String,
    pub result: String,
    pub time_control: Option<String>,
    pub white_accuracy: Option<f64>,
    pub black_accuracy: Option<f64>,
    pub played_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewGameInput {
    pub white_name: String,
    pub black_name: String,
    pub white_elo: Option<i64>,
    pub black_elo: Option<i64>,
    pub source: String,
    pub external_id: Option<String>,
    pub external_url: Option<String>,
    pub eco_code: Option<String>,
    pub opening_name: Option<String>,
    pub initial_fen: String,
    pub pgn: String,
    pub result: String,
    pub time_control: Option<String>,
    pub played_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredAnalysisRow {
    pub ply: i64,
    pub fen: String,
    pub move_uci: String,
    pub move_san: String,
    pub clock_ms: Option<i64>,
    pub time_spent_ms: Option<i64>,
    pub eval_cp: Option<i64>,
    pub eval_mate: Option<i64>,
    pub best_move_uci: Option<String>,
    pub pv_json: String,
    pub classification: String,
    pub win_pct_loss: f64,
    pub explanation: String,
}

pub fn init_db(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS games (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            white_name TEXT NOT NULL,
            black_name TEXT NOT NULL,
            white_elo INTEGER,
            black_elo INTEGER,
            source TEXT NOT NULL,
            external_id TEXT,
            external_url TEXT,
            eco_code TEXT,
            opening_name TEXT,
            initial_fen TEXT NOT NULL,
            pgn TEXT NOT NULL,
            result TEXT NOT NULL,
            time_control TEXT,
            white_accuracy REAL,
            black_accuracy REAL,
            played_at TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE(source, external_id)
        );

        CREATE TABLE IF NOT EXISTS game_analyses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            game_id INTEGER NOT NULL,
            ply INTEGER NOT NULL,
            fen TEXT NOT NULL,
            move_uci TEXT NOT NULL,
            move_san TEXT NOT NULL,
            clock_ms INTEGER,
            time_spent_ms INTEGER,
            eval_cp INTEGER,
            eval_mate INTEGER,
            best_move_uci TEXT,
            pv_json TEXT NOT NULL,
            classification TEXT NOT NULL,
            win_pct_loss REAL NOT NULL,
            explanation TEXT NOT NULL,
            FOREIGN KEY(game_id) REFERENCES games(id) ON DELETE CASCADE,
            UNIQUE(game_id, ply)
        );

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value_json TEXT NOT NULL
        );
        ",
    )
}

pub fn insert_or_get_game(conn: &Connection, input: &NewGameInput) -> Result<i64> {
    if let Some(ext_id) = &input.external_id {
        let existing: Option<i64> = conn
            .query_row(
                "SELECT id FROM games WHERE source = ?1 AND external_id = ?2",
                params![input.source, ext_id],
                |row| row.get(0),
            )
            .ok();
        if let Some(id) = existing {
            return Ok(id);
        }
    }

    conn.execute(
        "INSERT INTO games (
            white_name, black_name, white_elo, black_elo, source, external_id, external_url,
            eco_code, opening_name, initial_fen, pgn, result, time_control, played_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        params![
            input.white_name,
            input.black_name,
            input.white_elo,
            input.black_elo,
            input.source,
            input.external_id,
            input.external_url,
            input.eco_code,
            input.opening_name,
            input.initial_fen,
            input.pgn,
            input.result,
            input.time_control,
            input.played_at,
        ],
    )?;

    Ok(conn.last_insert_rowid())
}

pub fn list_games(conn: &Connection, limit: i64) -> Result<Vec<StoredGame>> {
    let mut stmt = conn.prepare(
        "SELECT id, white_name, black_name, white_elo, black_elo, source, external_id, external_url,
                eco_code, opening_name, initial_fen, pgn, result, time_control,
                white_accuracy, black_accuracy, played_at, created_at
         FROM games
         ORDER BY id DESC
         LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![limit], |row| {
        Ok(StoredGame {
            id: row.get(0)?,
            white_name: row.get(1)?,
            black_name: row.get(2)?,
            white_elo: row.get(3)?,
            black_elo: row.get(4)?,
            source: row.get(5)?,
            external_id: row.get(6)?,
            external_url: row.get(7)?,
            eco_code: row.get(8)?,
            opening_name: row.get(9)?,
            initial_fen: row.get(10)?,
            pgn: row.get(11)?,
            result: row.get(12)?,
            time_control: row.get(13)?,
            white_accuracy: row.get(14)?,
            black_accuracy: row.get(15)?,
            played_at: row.get(16)?,
            created_at: row.get(17)?,
        })
    })?;

    rows.collect()
}

pub fn save_game_analysis(
    conn: &mut Connection,
    game_id: i64,
    white_accuracy: f64,
    black_accuracy: f64,
    rows: &[StoredAnalysisRow],
) -> Result<()> {
    let tx = conn.transaction()?;
    tx.execute(
        "UPDATE games SET white_accuracy = ?1, black_accuracy = ?2 WHERE id = ?3",
        params![white_accuracy, black_accuracy, game_id],
    )?;
    tx.execute("DELETE FROM game_analyses WHERE game_id = ?1", params![game_id])?;

    {
        let mut stmt = tx.prepare(
            "INSERT INTO game_analyses (
                game_id, ply, fen, move_uci, move_san, clock_ms, time_spent_ms,
                eval_cp, eval_mate, best_move_uci, pv_json, classification, win_pct_loss, explanation
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        )?;
        for r in rows {
            stmt.execute(params![
                game_id,
                r.ply,
                r.fen,
                r.move_uci,
                r.move_san,
                r.clock_ms,
                r.time_spent_ms,
                r.eval_cp,
                r.eval_mate,
                r.best_move_uci,
                r.pv_json,
                r.classification,
                r.win_pct_loss,
                r.explanation,
            ])?;
        }
    }

    tx.commit()
}

pub fn get_setting(conn: &Connection, key: &str) -> Result<Option<String>> {
    let mut stmt = conn.prepare("SELECT value_json FROM settings WHERE key = ?1")?;
    let mut rows = stmt.query(params![key])?;
    if let Some(row) = rows.next()? {
        Ok(Some(row.get(0)?))
    } else {
        Ok(None)
    }
}

pub fn set_setting(conn: &Connection, key: &str, value_json: &str) -> Result<()> {
    conn.execute(
        "INSERT INTO settings (key, value_json) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
        params![key, value_json],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schema_and_deduplication_work() {
        let mut conn = Connection::open_in_memory().unwrap();
        init_db(&conn).unwrap();

        let g = NewGameInput {
            white_name: "Alice".into(),
            black_name: "Bob".into(),
            white_elo: Some(1500),
            black_elo: Some(1520),
            source: "chesscom".into(),
            external_id: Some("https://chess.com/game/live/123".into()),
            external_url: Some("https://chess.com/game/live/123".into()),
            eco_code: Some("C50".into()),
            opening_name: Some("Italian Game".into()),
            initial_fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1".into(),
            pgn: "1. e4 e5 *".into(),
            result: "*".into(),
            time_control: Some("600+5".into()),
            played_at: None,
        };

        let id1 = insert_or_get_game(&conn, &g).unwrap();
        let id2 = insert_or_get_game(&conn, &g).unwrap();
        assert_eq!(id1, id2);

        let games = list_games(&conn, 10).unwrap();
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].white_name, "Alice");

        save_game_analysis(&mut conn, id1, 88.5, 81.2, &[]).unwrap();
        let updated = list_games(&conn, 10).unwrap();
        assert_eq!(updated[0].white_accuracy, Some(88.5));
    }
}
