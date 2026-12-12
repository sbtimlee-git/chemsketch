use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VecPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum VectorPrimitive {
    Line {
        x1: f64,
        y1: f64,
        x2: f64,
        y2: f64,
        color: String,
        width: f64,
        #[serde(default)]
        dashed: bool,
    },
    Polygon {
        points: Vec<VecPoint>,
        fill: String,
    },
    QuadBezier {
        x1: f64,
        y1: f64,
        cx: f64,
        cy: f64,
        x2: f64,
        y2: f64,
        color: String,
        width: f64,
        #[serde(default)]
        dashed: bool,
    },
    Circle {
        cx: f64,
        cy: f64,
        r: f64,
        fill: Option<String>,
        stroke: Option<String>,
        #[serde(rename = "strokeWidth")]
        stroke_width: Option<f64>,
    },
    Text {
        x: f64,
        y: f64,
        text: String,
        #[serde(rename = "fontSize")]
        font_size: f64,
        color: String,
        #[serde(default)]
        bold: bool,
        #[serde(default)]
        italic: bool,
        align: String,
    },
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VectorDrawList {
    pub width: f64,
    pub height: f64,
    #[serde(default = "default_true")]
    pub transparent: bool,
    pub primitives: Vec<VectorPrimitive>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeClipboardWriteRequest {
    pub vector_list: VectorDrawList,
    pub smart_json: String,
    pub png_base64: Option<String>,
    pub molfile: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeClipboardWriteResponse {
    pub ok: bool,
    pub formats: Vec<String>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeClipboardReadResponse {
    pub kind: String,
    pub source: Option<String>,
    pub payload: Option<String>,
}

#[cfg(windows)]
mod win_impl {
    use super::*;
    use crate::emf_extract::{
        encode_emf_comment_packet, extract_from_emf_bytes, extract_from_gvml_zip,
        extract_from_png_itxt,
    };
    use base64::Engine;
    use std::ptr;
    use std::thread;
    use std::time::Duration;
    use windows_sys::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL, POINT, RECT};
    use windows_sys::Win32::Graphics::Gdi::{
        CloseEnhMetaFile, CreateEnhMetaFileW, CreateFontW, CreateSolidBrush, DeleteEnhMetaFile,
        DeleteObject, Ellipse, ExtCreatePen, GdiComment, GetDC, GetEnhMetaFileBits, GetStockObject,
        LineTo, MoveToEx, PolyBezier, Polygon, ReleaseDC, SelectObject, SetBkMode, SetMapMode,
        SetTextAlign, SetTextColor, SetViewportExtEx, SetWindowExtEx, TextOutW, BS_SOLID,
        CLEARTYPE_QUALITY, CLIP_DEFAULT_PRECIS, DEFAULT_CHARSET, DEFAULT_PITCH, FF_SWISS, FW_BOLD,
        FW_NORMAL, HENHMETAFILE, LOGBRUSH, MM_ANISOTROPIC, NULL_BRUSH, NULL_PEN, OUT_TT_PRECIS,
        PS_DASH, PS_ENDCAP_ROUND, PS_GEOMETRIC, PS_JOIN_ROUND, PS_SOLID, TA_BASELINE, TA_CENTER,
        TA_LEFT, TA_RIGHT, TRANSPARENT,
    };
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, GetClipboardData, IsClipboardFormatAvailable,
        OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE,
    };

    const CF_ENHMETAFILE: u32 = 14;
    // 10x logical coordinate scale for crisp 0.1px vector precision in integer GDI
    const GDI_SCALE: f64 = 10.0;

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn parse_hex_colorref(hex: &str) -> u32 {
        let s = hex.trim().trim_start_matches('#');
        if s.len() == 6 {
            if let (Ok(r), Ok(g), Ok(b)) = (
                u32::from_str_radix(&s[0..2], 16),
                u32::from_str_radix(&s[2..4], 16),
                u32::from_str_radix(&s[4..6], 16),
            ) {
                return (b << 16) | (g << 8) | r;
            }
        }
        0x002a_170f // #0f172a
    }

    fn open_clipboard_retry() -> bool {
        for _ in 0..8 {
            unsafe {
                if OpenClipboard(ptr::null_mut()) != 0 {
                    return true;
                }
            }
            thread::sleep(Duration::from_millis(12));
        }
        false
    }

    fn register_format(name: &str) -> u32 {
        let wide = to_wide(name);
        unsafe { RegisterClipboardFormatW(wide.as_ptr()) }
    }

    unsafe fn set_global_bytes(format: u32, bytes: &[u8]) -> bool {
        if format == 0 || bytes.is_empty() {
            return false;
        }
        let hmem: HGLOBAL = GlobalAlloc(GMEM_MOVEABLE, bytes.len());
        if hmem.is_null() {
            return false;
        }
        let locked = GlobalLock(hmem) as *mut u8;
        if locked.is_null() {
            GlobalFree(hmem);
            return false;
        }
        ptr::copy_nonoverlapping(bytes.as_ptr(), locked, bytes.len());
        GlobalUnlock(hmem);
        if SetClipboardData(format, hmem as HANDLE).is_null() {
            GlobalFree(hmem);
            return false;
        }
        true
    }

    unsafe fn get_global_bytes(format: u32) -> Option<Vec<u8>> {
        if format == 0 || IsClipboardFormatAvailable(format) == 0 {
            return None;
        }
        let handle = GetClipboardData(format);
        if handle.is_null() {
            return None;
        }
        let hmem = handle as HGLOBAL;
        let size = GlobalSize(hmem);
        if size == 0 {
            return None;
        }
        let locked = GlobalLock(hmem) as *const u8;
        if locked.is_null() {
            return None;
        }
        let slice = std::slice::from_raw_parts(locked, size);
        let vec = slice.to_vec();
        GlobalUnlock(hmem);
        Some(vec)
    }

    /// Build a genuine Win32 Enhanced Metafile (EMF) handle with vector graphics + lossless EMR_GDICOMMENT.
    unsafe fn create_emf_handle(
        vector_list: &VectorDrawList,
        smart_json: &str,
    ) -> Option<HENHMETAFILE> {
        let ref_dc = GetDC(ptr::null_mut());
        let w_px = vector_list.width.max(40.0);
        let h_px = vector_list.height.max(40.0);

        // rcFrame is in 0.01 mm (HIMETRIC) units: at 96 DPI, 1 CSS px = 2540 / 96 = 26.45833
        let rc_frame = RECT {
            left: 0,
            top: 0,
            right: (w_px * 26.45833).round() as i32,
            bottom: (h_px * 26.45833).round() as i32,
        };
        let desc: Vec<u16> = "ChemSketch\0Chemical Structure\0\0"
            .encode_utf16()
            .collect();

        let hdc = CreateEnhMetaFileW(ref_dc, ptr::null(), &rc_frame, desc.as_ptr());
        if !ref_dc.is_null() {
            ReleaseDC(ptr::null_mut(), ref_dc);
        }
        if hdc.is_null() {
            return None;
        }

        let log_w = (w_px * GDI_SCALE).round() as i32;
        let log_h = (h_px * GDI_SCALE).round() as i32;
        SetMapMode(hdc, MM_ANISOTROPIC as i32);
        SetWindowExtEx(hdc, log_w, log_h, ptr::null_mut());
        SetViewportExtEx(hdc, w_px.round() as i32, h_px.round() as i32, ptr::null_mut());
        SetBkMode(hdc, TRANSPARENT as i32);

        // 1. Embed lossless ChemSketch structure inside official EMR_GDICOMMENT record
        let comment_packet = encode_emf_comment_packet(smart_json);
        GdiComment(hdc, comment_packet.len() as u32, comment_packet.as_ptr());

        // Optional solid white background if non-transparent
        if !vector_list.transparent {
            let white_brush = CreateSolidBrush(0x00ff_ffff);
            let old_brush = SelectObject(hdc, white_brush);
            let old_pen = SelectObject(hdc, GetStockObject(NULL_PEN as i32));
            let bg_pts = [
                POINT { x: 0, y: 0 },
                POINT { x: log_w, y: 0 },
                POINT { x: log_w, y: log_h },
                POINT { x: 0, y: log_h },
            ];
            Polygon(hdc, bg_pts.as_ptr(), 4);
            SelectObject(hdc, old_pen);
            SelectObject(hdc, old_brush);
            DeleteObject(white_brush);
        }

        let sx = |v: f64| (v * GDI_SCALE).round() as i32;
        let font_face = to_wide("Arial");

        // 2. Render every vector primitive with native GDI
        for prim in &vector_list.primitives {
            match prim {
                VectorPrimitive::Line {
                    x1,
                    y1,
                    x2,
                    y2,
                    color,
                    width,
                    dashed,
                } => {
                    let lb = LOGBRUSH {
                        lbStyle: BS_SOLID,
                        lbColor: parse_hex_colorref(color),
                        lbHatch: 0,
                    };
                    let style = (PS_GEOMETRIC
                        | if *dashed { PS_DASH } else { PS_SOLID }
                        | PS_ENDCAP_ROUND
                        | PS_JOIN_ROUND) as u32;
                    let pen_w = (width * GDI_SCALE).round().max(1.0) as u32;
                    let pen = ExtCreatePen(style, pen_w, &lb, 0, ptr::null());
                    if !pen.is_null() {
                        let old = SelectObject(hdc, pen);
                        MoveToEx(hdc, sx(*x1), sx(*y1), ptr::null_mut());
                        LineTo(hdc, sx(*x2), sx(*y2));
                        SelectObject(hdc, old);
                        DeleteObject(pen);
                    }
                }
                VectorPrimitive::Polygon { points, fill } => {
                    if points.len() >= 3 {
                        let gdi_pts: Vec<POINT> = points
                            .iter()
                            .map(|p| POINT {
                                x: sx(p.x),
                                y: sx(p.y),
                            })
                            .collect();
                        let brush = CreateSolidBrush(parse_hex_colorref(fill));
                        let old_b = SelectObject(hdc, brush);
                        let old_p = SelectObject(hdc, GetStockObject(NULL_PEN as i32));
                        Polygon(hdc, gdi_pts.as_ptr(), gdi_pts.len() as i32);
                        SelectObject(hdc, old_p);
                        SelectObject(hdc, old_b);
                        DeleteObject(brush);
                    }
                }
                VectorPrimitive::QuadBezier {
                    x1,
                    y1,
                    cx,
                    cy,
                    x2,
                    y2,
                    color,
                    width,
                    dashed,
                } => {
                    // Exact degree elevation: quadratic (P0, C, P2) -> cubic (P0, CP1, CP2, P2)
                    let cp1x = x1 + (2.0 / 3.0) * (cx - x1);
                    let cp1y = y1 + (2.0 / 3.0) * (cy - y1);
                    let cp2x = x2 + (2.0 / 3.0) * (cx - x2);
                    let cp2y = y2 + (2.0 / 3.0) * (cy - y2);
                    let pts = [
                        POINT { x: sx(*x1), y: sx(*y1) },
                        POINT { x: sx(cp1x), y: sx(cp1y) },
                        POINT { x: sx(cp2x), y: sx(cp2y) },
                        POINT { x: sx(*x2), y: sx(*y2) },
                    ];
                    let lb = LOGBRUSH {
                        lbStyle: BS_SOLID,
                        lbColor: parse_hex_colorref(color),
                        lbHatch: 0,
                    };
                    let style = (PS_GEOMETRIC
                        | if *dashed { PS_DASH } else { PS_SOLID }
                        | PS_ENDCAP_ROUND
                        | PS_JOIN_ROUND) as u32;
                    let pen_w = (width * GDI_SCALE).round().max(1.0) as u32;
                    let pen = ExtCreatePen(style, pen_w, &lb, 0, ptr::null());
                    if !pen.is_null() {
                        let old = SelectObject(hdc, pen);
                        PolyBezier(hdc, pts.as_ptr(), 4);
                        SelectObject(hdc, old);
                        DeleteObject(pen);
                    }
                }
                VectorPrimitive::Circle {
                    cx,
                    cy,
                    r,
                    fill,
                    stroke,
                    stroke_width,
                } => {
                    let fill_brush = fill.as_deref().map(|c| CreateSolidBrush(parse_hex_colorref(c)));
                    let old_b = if let Some(b) = fill_brush {
                        SelectObject(hdc, b)
                    } else {
                        SelectObject(hdc, GetStockObject(NULL_BRUSH as i32))
                    };

                    let stroke_pen = stroke.as_deref().map(|c| {
                        let lb = LOGBRUSH {
                            lbStyle: BS_SOLID,
                            lbColor: parse_hex_colorref(c),
                            lbHatch: 0,
                        };
                        let pw = (stroke_width.unwrap_or(1.2) * GDI_SCALE).round().max(1.0) as u32;
                        ExtCreatePen(
                            (PS_GEOMETRIC | PS_SOLID | PS_ENDCAP_ROUND | PS_JOIN_ROUND) as u32,
                            pw,
                            &lb,
                            0,
                            ptr::null(),
                        )
                    });
                    let old_p = if let Some(p) = stroke_pen {
                        SelectObject(hdc, p)
                    } else {
                        SelectObject(hdc, GetStockObject(NULL_PEN as i32))
                    };

                    Ellipse(
                        hdc,
                        sx(cx - r),
                        sx(cy - r),
                        sx(cx + r),
                        sx(cy + r),
                    );

                    SelectObject(hdc, old_p);
                    SelectObject(hdc, old_b);
                    if let Some(p) = stroke_pen {
                        DeleteObject(p);
                    }
                    if let Some(b) = fill_brush {
                        DeleteObject(b);
                    }
                }
                VectorPrimitive::Text {
                    x,
                    y,
                    text,
                    font_size,
                    color,
                    bold,
                    italic,
                    align,
                } => {
                    if text.is_empty() {
                        continue;
                    }
                    let height = -((font_size * GDI_SCALE).round().max(10.0) as i32);
                    let weight = if *bold { FW_BOLD } else { FW_NORMAL } as i32;
                    let font = CreateFontW(
                        height,
                        0,
                        0,
                        0,
                        weight,
                        if *italic { 1 } else { 0 },
                        0,
                        0,
                        DEFAULT_CHARSET as u32,
                        OUT_TT_PRECIS as u32,
                        CLIP_DEFAULT_PRECIS as u32,
                        CLEARTYPE_QUALITY as u32,
                        (DEFAULT_PITCH | FF_SWISS) as u32,
                        font_face.as_ptr(),
                    );
                    if !font.is_null() {
                        let old_f = SelectObject(hdc, font);
                        SetTextColor(hdc, parse_hex_colorref(color));
                        let align_flag = match align.as_str() {
                            "left" => TA_LEFT,
                            "right" => TA_RIGHT,
                            _ => TA_CENTER,
                        };
                        SetTextAlign(hdc, TA_BASELINE | align_flag);
                        let wide_txt: Vec<u16> = text.encode_utf16().collect();
                        TextOutW(hdc, sx(*x), sx(*y), wide_txt.as_ptr(), wide_txt.len() as i32);
                        SelectObject(hdc, old_f);
                        DeleteObject(font);
                    }
                }
            }
        }

        let hemf = CloseEnhMetaFile(hdc);
        if hemf.is_null() {
            None
        } else {
            Some(hemf)
        }
    }

    pub fn write_clipboard(req: NativeClipboardWriteRequest) -> NativeClipboardWriteResponse {
        let mut formats_written = Vec::new();
        unsafe {
            let hemf = match create_emf_handle(&req.vector_list, &req.smart_json) {
                Some(h) => h,
                None => {
                    return NativeClipboardWriteResponse {
                        ok: false,
                        formats: formats_written,
                        error: Some("Failed to create Win32 EMF metafile".into()),
                    };
                }
            };

            if !open_clipboard_retry() {
                DeleteEnhMetaFile(hemf);
                return NativeClipboardWriteResponse {
                    ok: false,
                    formats: formats_written,
                    error: Some("Failed to open Windows clipboard".into()),
                };
            }

            EmptyClipboard();

            // 1. Native Vector EMF with EMR_GDICOMMENT (PowerPoint pastes as sharp vector!)
            if !SetClipboardData(CF_ENHMETAFILE, hemf as HANDLE).is_null() {
                formats_written.push("CF_ENHMETAFILE".into());
            } else {
                DeleteEnhMetaFile(hemf);
            }

            // 2. Direct lossless ChemSketchJSON format
            let fmt_json = register_format("ChemSketchJSON");
            if set_global_bytes(fmt_json, req.smart_json.as_bytes()) {
                formats_written.push("ChemSketchJSON".into());
            }

            // 3. Smart PNG fallback for apps that only read PNG (Slack/browsers)
            if let Some(b64) = req.png_base64.as_deref() {
                if let Ok(png_bytes) = base64::engine::general_purpose::STANDARD.decode(b64) {
                    let fmt_png = register_format("PNG");
                    if set_global_bytes(fmt_png, &png_bytes) {
                        formats_written.push("PNG".into());
                    }
                }
            }

            // 4. MDL Molfile registered format (for ChemDraw, WITHOUT CF_UNICODETEXT so PowerPoint never pastes text!)
            if let Some(mol) = req.molfile.as_deref() {
                if !mol.is_empty() {
                    let fmt_mol = register_format("MDL Molfile");
                    if set_global_bytes(fmt_mol, mol.as_bytes()) {
                        formats_written.push("MDL Molfile".into());
                    }
                }
            }

            CloseClipboard();
        }

        NativeClipboardWriteResponse {
            ok: !formats_written.is_empty(),
            formats: formats_written,
            error: None,
        }
    }

    pub fn read_clipboard() -> NativeClipboardReadResponse {
        if !open_clipboard_retry() {
            return NativeClipboardReadResponse {
                kind: "none".into(),
                source: None,
                payload: None,
            };
        }

        let result = unsafe {
            // Priority 1: Direct ChemSketchJSON
            let fmt_json = register_format("ChemSketchJSON");
            if let Some(bytes) = get_global_bytes(fmt_json) {
                if let Ok(s) = String::from_utf8(bytes) {
                    let trimmed = s.trim_end_matches('\0').to_string();
                    if !trimmed.is_empty() {
                        Some(NativeClipboardReadResponse {
                            kind: "smart-json".into(),
                            source: Some("ChemSketch".into()),
                            payload: Some(trimmed),
                        })
                    } else {
                        None
                    }
                } else {
                    None
                }
            } else {
                None
            }
            // Priority 2: CF_ENHMETAFILE (EMR_GDICOMMENT — survives PowerPoint resize, move, rotate, save!)
            .or_else(|| {
                if IsClipboardFormatAvailable(CF_ENHMETAFILE) == 0 {
                    return None;
                }
                let hemf = GetClipboardData(CF_ENHMETAFILE) as HENHMETAFILE;
                if hemf.is_null() {
                    return None;
                }
                let size = GetEnhMetaFileBits(hemf, 0, ptr::null_mut());
                if size == 0 {
                    return None;
                }
                let mut buf = vec![0u8; size as usize];
                let copied = GetEnhMetaFileBits(hemf, size, buf.as_mut_ptr());
                if copied == 0 {
                    return None;
                }
                extract_from_emf_bytes(&buf[..copied as usize]).map(|json| {
                    NativeClipboardReadResponse {
                        kind: "smart-json".into(),
                        source: Some("EMF".into()),
                        payload: Some(json),
                    }
                })
            })
            // Priority 3: Office 365 PowerPoint `Art::GVML ClipFormat` ZIP (untouched clipboard/media/*.emf or *.png!)
            .or_else(|| {
                let fmt_gvml = register_format("Art::GVML ClipFormat");
                let bytes = get_global_bytes(fmt_gvml)?;
                extract_from_gvml_zip(&bytes).map(|json| NativeClipboardReadResponse {
                    kind: "smart-json".into(),
                    source: Some("PowerPoint".into()),
                    payload: Some(json),
                })
            })
            // Priority 4: Raw PNG format (`ChemSketchData` iTXt chunk)
            .or_else(|| {
                let fmt_png = register_format("PNG");
                let bytes = get_global_bytes(fmt_png)?;
                extract_from_png_itxt(&bytes).map(|json| NativeClipboardReadResponse {
                    kind: "smart-json".into(),
                    source: Some("PNG".into()),
                    payload: Some(json),
                })
            })
            // Priority 5: ChemDraw CDXML
            .or_else(|| {
                for name in ["ChemDraw Interchange Format", "CDXML", "chemical/x-cdxml"] {
                    let fmt = register_format(name);
                    if let Some(bytes) = get_global_bytes(fmt) {
                        if let Ok(s) = String::from_utf8(bytes) {
                            if s.contains("<CDXML") || s.contains("<cdxml") {
                                return Some(NativeClipboardReadResponse {
                                    kind: "cdxml".into(),
                                    source: Some("ChemDraw".into()),
                                    payload: Some(s.trim_end_matches('\0').to_string()),
                                });
                            }
                        }
                    }
                }
                None
            })
            // Priority 6: MDL Molfile
            .or_else(|| {
                for name in ["MDL Molfile", "chemical/x-mdl-molfile"] {
                    let fmt = register_format(name);
                    if let Some(bytes) = get_global_bytes(fmt) {
                        if let Ok(s) = String::from_utf8(bytes) {
                            let clean = s.trim_end_matches('\0').to_string();
                            if clean.contains("M  END") {
                                return Some(NativeClipboardReadResponse {
                                    kind: "mol".into(),
                                    source: Some("MOL".into()),
                                    payload: Some(clean),
                                });
                            }
                        }
                    }
                }
                None
            })
        };

        unsafe {
            CloseClipboard();
        }

        result.unwrap_or(NativeClipboardReadResponse {
            kind: "none".into(),
            source: None,
            payload: None,
        })
    }
}

#[cfg(not(windows))]
mod win_impl {
    use super::*;

    pub fn write_clipboard(_req: NativeClipboardWriteRequest) -> NativeClipboardWriteResponse {
        NativeClipboardWriteResponse {
            ok: false,
            formats: vec![],
            error: Some("Native Win32 EMF clipboard is only available on Windows".into()),
        }
    }

    pub fn read_clipboard() -> NativeClipboardReadResponse {
        NativeClipboardReadResponse {
            kind: "none".into(),
            source: None,
            payload: None,
        }
    }
}

pub fn write_native_clipboard(req: NativeClipboardWriteRequest) -> NativeClipboardWriteResponse {
    win_impl::write_clipboard(req)
}

pub fn read_native_clipboard() -> NativeClipboardReadResponse {
    win_impl::read_clipboard()
}
