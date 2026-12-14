use crate::db::NewGameInput;
use serde::Deserialize;

#[derive(Debug, Deserialize)]
struct ChessComArchivesResp {
    archives: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct ChessComGamesResp {
    games: Vec<ChessComGame>,
}

#[derive(Debug, Deserialize)]
struct ChessComPlayer {
    username: String,
    rating: Option<i64>,
}

#[derive(Debug, Deserialize)]
struct ChessComGame {
    url: String,
    pgn: Option<String>,
    time_control: Option<String>,
    end_time: Option<i64>,
    rules: Option<String>,
    white: ChessComPlayer,
    black: ChessComPlayer,
}

pub async fn fetch_chesscom_recent_games(
    username: &str,
    max_games: usize,
) -> Result<Vec<NewGameInput>, String> {
    let client = reqwest::Client::builder()
        .user_agent("ChessTrainer/0.1 (Windows Desktop)")
        .build()
        .map_err(|e| e.to_string())?;

    let archives_url = format!(
        "https://api.chess.com/pub/player/{}/games/archives",
        username.trim().to_ascii_lowercase()
    );
    let archives_resp = client
        .get(&archives_url)
        .send()
        .await
        .map_err(|e| format!("Chess.com request failed: {e}"))?;

    if !archives_resp.status().is_success() {
        return Err(format!(
            "Chess.com returned HTTP {} for user '{}'",
            archives_resp.status(),
            username
        ));
    }

    let archives: ChessComArchivesResp = archives_resp
        .json()
        .await
        .map_err(|e| format!("Invalid Chess.com archives JSON: {e}"))?;

    let mut results = Vec::new();
    for archive_url in archives.archives.iter().rev() {
        if results.len() >= max_games {
            break;
        }
        let resp = client
            .get(archive_url)
            .send()
            .await
            .map_err(|e| format!("Chess.com archive fetch failed: {e}"))?;
        if !resp.status().is_success() {
            continue;
        }
        let parsed: ChessComGamesResp = resp
            .json()
            .await
            .map_err(|e| format!("Invalid Chess.com games JSON: {e}"))?;

        for g in parsed.games.into_iter().rev() {
            if g.rules.as_deref() != Some("chess") {
                continue;
            }
            let Some(pgn) = g.pgn else {
                continue;
            };
            results.push(NewGameInput {
                white_name: g.white.username,
                black_name: g.black.username,
                white_elo: g.white.rating,
                black_elo: g.black.rating,
                source: "chesscom".to_string(),
                external_id: Some(g.url.clone()),
                external_url: Some(g.url),
                eco_code: None,
                opening_name: None,
                initial_fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
                    .to_string(),
                pgn,
                result: "*".to_string(),
                time_control: g.time_control,
                played_at: g.end_time.map(|t| t.to_string()),
            });
            if results.len() >= max_games {
                break;
            }
        }
    }

    Ok(results)
}

#[derive(Debug, Deserialize)]
struct LichessOpening {
    eco: Option<String>,
    name: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LichessUser {
    name: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LichessPlayer {
    user: Option<LichessUser>,
    rating: Option<i64>,
}

#[derive(Debug, Deserialize)]
struct LichessPlayers {
    white: LichessPlayer,
    black: LichessPlayer,
}

#[derive(Debug, Deserialize)]
struct LichessNdjsonGame {
    id: String,
    variant: Option<String>,
    pgn: Option<String>,
    #[serde(rename = "createdAt")]
    created_at: Option<i64>,
    players: LichessPlayers,
    opening: Option<LichessOpening>,
}

pub fn parse_lichess_ndjson(body: &str, max_games: usize) -> Vec<NewGameInput> {
    let mut out = Vec::new();
    for line in body.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(g) = serde_json::from_str::<LichessNdjsonGame>(trimmed) else {
            continue;
        };
        if g.variant.as_deref() != Some("standard") {
            continue;
        }
        let Some(pgn) = g.pgn else {
            continue;
        };
        let white_name = g
            .players
            .white
            .user
            .and_then(|u| u.name)
            .unwrap_or_else(|| "White".to_string());
        let black_name = g
            .players
            .black
            .user
            .and_then(|u| u.name)
            .unwrap_or_else(|| "Black".to_string());

        out.push(NewGameInput {
            white_name,
            black_name,
            white_elo: g.players.white.rating,
            black_elo: g.players.black.rating,
            source: "lichess".to_string(),
            external_id: Some(g.id.clone()),
            external_url: Some(format!("https://lichess.org/{}", g.id)),
            eco_code: g.opening.as_ref().and_then(|o| o.eco.clone()),
            opening_name: g.opening.and_then(|o| o.name),
            initial_fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
                .to_string(),
            pgn,
            result: "*".to_string(),
            time_control: None,
            played_at: g.created_at.map(|t| t.to_string()),
        });
        if out.len() >= max_games {
            break;
        }
    }
    out
}

pub async fn fetch_lichess_recent_games(
    username: &str,
    max_games: usize,
) -> Result<Vec<NewGameInput>, String> {
    let client = reqwest::Client::builder()
        .user_agent("ChessTrainer/0.1 (Windows Desktop)")
        .build()
        .map_err(|e| e.to_string())?;

    let url = format!(
        "https://lichess.org/api/games/user/{}?max={}&pgnInJson=true&clocks=true&opening=true",
        username.trim(),
        max_games
    );
    let resp = client
        .get(&url)
        .header("Accept", "application/x-ndjson")
        .send()
        .await
        .map_err(|e| format!("Lichess request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Lichess returned HTTP {} for user '{}'",
            resp.status(),
            username
        ));
    }

    let body = resp.text().await.map_err(|e| e.to_string())?;
    Ok(parse_lichess_ndjson(&body, max_games))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_lichess_ndjson_standard_games() {
        let sample = r#"{"id":"abcd1234","variant":"standard","pgn":"1. e4 e5 *","createdAt":1700000000,"players":{"white":{"user":{"name":"GM1"},"rating":2600},"black":{"user":{"name":"GM2"},"rating":2590}},"opening":{"eco":"C20","name":"King's Pawn Game"}}"#;
        let parsed = parse_lichess_ndjson(sample, 10);
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].white_name, "GM1");
        assert_eq!(parsed[0].eco_code.as_deref(), Some("C20"));
    }
}
