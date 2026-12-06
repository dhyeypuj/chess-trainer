# Chess Trainer (Stockfish-Powered)

Local-first chess training, analysis, and study software powered by Stockfish.

> **Status:** Architecture and training plan finalized in planning; repository initialized ahead of Phase 1 implementation.

## Planned Modules
1. **Coach Play:** Adaptive Elo sparring, opponent style personas, Blunder Guard, progressive hints, threat arrows, and winning-position conversion drills.
2. **Chess.com-Style Game Review & Multi-Source Importer:** Direct Chess.com & Lichess username game fetching, PGN/FEN import, two-pass `MultiPV 3` analysis, move classifications (`!!`, `!`, `★`, `?!`, `?`, `??`, `✕`, `Book`), Key Moments with Retry Move & Show Follow-Up, and `[%clk]` time-management coaching.
3. **Tactical Trainer (SM-2 SRS & Woodpecker Method):** Auto-harvested game blunders with Stockfish uniqueness checks, filtered Lichess CC0 tactical packs, SM-2 spaced repetition, and multi-cycle Woodpecker Method speed/accuracy drills.
4. **Openings Trainer & Repertoire Studio:** CC0 ECO encyclopedia (`lichess-org/chess-openings`), cached Lichess Masters Explorer, offline Zobrist-indexed GM PGN & Polyglot `.bin` reference database with Model Games, Chessable-style SM-2 Move Trainer, Opening Gap Finder, Tabiya sparring, and Opening Traps Lab.
5. **Endgame Trainer & Tablebase Mastery Lab:** Structured endgame curriculum, guided key-square/opposition lessons, Stockfish + Syzygy WDL/DTZ Theory Guard, Win/Hold challenges, custom generator, and auto-harvested endgames from your games.
6. **Interactive Chess Book & Study Reader:** Multi-chapter PGN/Lichess Study importer (`[%cal]`/`[%csl]` + nested variations), book text/SAN extractor + Diagram Setup Editor, public-domain classics & composition studies, Guess-the-Move quizzes, and live Stockfish fact-checking.
7. **Board Vision & Visualization Lab:** Hanging-piece threat scan, coordinate speed drills, knight/diagonal path drills, and blindfold calculation.
8. **Daily Training Hub & Analytics Dashboard:** Personalized daily training queue, accuracy trends, time-trouble & tilt insights, command palette (`Ctrl+K`), clipboard FEN/PGN detection, and SQLite backup/restore.
