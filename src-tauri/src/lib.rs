mod clipboard_win;
mod emf_extract;

use clipboard_win::{
    read_native_clipboard, write_native_clipboard, NativeClipboardReadResponse,
    NativeClipboardWriteRequest, NativeClipboardWriteResponse,
};

#[tauri::command]
fn write_native_chem_clipboard(req: NativeClipboardWriteRequest) -> NativeClipboardWriteResponse {
    write_native_clipboard(req)
}

#[tauri::command]
fn read_native_chem_clipboard() -> NativeClipboardReadResponse {
    read_native_clipboard()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            write_native_chem_clipboard,
            read_native_chem_clipboard
        ])
        .run(tauri::generate_context!())
        .expect("error while running ChemSketch desktop application");
}
