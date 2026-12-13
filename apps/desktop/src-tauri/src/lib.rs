#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    #[test]
    fn tauri_shell_crate_links() {
        // Ensures the Phase 1 Tauri shell library target compiles and links cleanly.
        assert_eq!(env!("CARGO_PKG_NAME"), "chess-trainer");
    }
}
