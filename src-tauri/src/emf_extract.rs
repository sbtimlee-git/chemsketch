use std::io::{Cursor, Read};

pub const EMF_COMMENT_MAGIC: &[u8] = b"CSK_EMF_V1:";
const EMR_GDICOMMENT: u32 = 70; // 0x00000046
const PNG_SIGNATURE: &[u8] = &[137, 80, 78, 71, 13, 10, 26, 10];
const PNG_KEYWORD: &[u8] = b"ChemSketchData";
const MAX_PAYLOAD_BYTES: usize = 512 * 1024;

pub fn crc32(bytes: &[u8]) -> u32 {
    let mut c: u32 = 0xffff_ffff;
    for &b in bytes {
        c ^= b as u32;
        for _ in 0..8 {
            if (c & 1) != 0 {
                c = 0xedb8_8320 ^ (c >> 1);
            } else {
                c >>= 1;
            }
        }
    }
    !c
}

/// Encode lossless JSON payload into a self-verifying packet:
/// `[magic "CSK_EMF_V1:" (11B)][len u32 BE (4B)][utf8 json][crc32 u32 BE (4B)]`
pub fn encode_emf_comment_packet(json: &str) -> Vec<u8> {
    let body = json.as_bytes();
    let len = body.len() as u32;
    let mut out = Vec::with_capacity(EMF_COMMENT_MAGIC.len() + 4 + body.len() + 4);
    out.extend_from_slice(EMF_COMMENT_MAGIC);
    out.extend_from_slice(&len.to_be_bytes());
    out.extend_from_slice(body);
    let checksum = crc32(&out);
    out.extend_from_slice(&checksum.to_be_bytes());
    out
}

/// Decode a self-verifying `CSK_EMF_V1:` packet starting at `slice[0]`.
pub fn decode_emf_comment_packet(slice: &[u8]) -> Option<String> {
    let mlen = EMF_COMMENT_MAGIC.len();
    if slice.len() < mlen + 8 || !slice.starts_with(EMF_COMMENT_MAGIC) {
        return None;
    }
    let body_len = u32::from_be_bytes([
        slice[mlen],
        slice[mlen + 1],
        slice[mlen + 2],
        slice[mlen + 3],
    ]) as usize;
    if body_len == 0 || body_len > MAX_PAYLOAD_BYTES {
        return None;
    }
    let total_len = mlen + 4 + body_len + 4;
    if slice.len() < total_len {
        return None;
    }
    let expected_crc = u32::from_be_bytes([
        slice[mlen + 4 + body_len],
        slice[mlen + 4 + body_len + 1],
        slice[mlen + 4 + body_len + 2],
        slice[mlen + 4 + body_len + 3],
    ]);
    let actual_crc = crc32(&slice[..mlen + 4 + body_len]);
    if expected_crc != actual_crc {
        return None;
    }
    String::from_utf8(slice[mlen + 4..mlen + 4 + body_len].to_vec()).ok()
}

/// Extract embedded ChemSketch JSON from Windows EMF bytes:
/// 1) Official EMF record walk looking for EMR_GDICOMMENT (type 70).
/// 2) Fallback raw byte scan for `CSK_EMF_V1:` + CRC32 (handles EMF+ / nested metafile wrappers).
pub fn extract_from_emf_bytes(bytes: &[u8]) -> Option<String> {
    // 1. Official EMF record walk: [iType: u32 LE][nSize: u32 LE]
    let mut pos: usize = 0;
    while pos + 8 <= bytes.len() {
        let rec_type = u32::from_le_bytes([
            bytes[pos],
            bytes[pos + 1],
            bytes[pos + 2],
            bytes[pos + 3],
        ]);
        let rec_size = u32::from_le_bytes([
            bytes[pos + 4],
            bytes[pos + 5],
            bytes[pos + 6],
            bytes[pos + 7],
        ]) as usize;
        if rec_size < 8 || pos + rec_size > bytes.len() {
            break;
        }
        if rec_type == EMR_GDICOMMENT && rec_size >= 12 {
            let cb_data = u32::from_le_bytes([
                bytes[pos + 8],
                bytes[pos + 9],
                bytes[pos + 10],
                bytes[pos + 11],
            ]) as usize;
            if 12 + cb_data <= rec_size {
                let data_slice = &bytes[pos + 12..pos + 12 + cb_data];
                if let Some(json) = decode_emf_comment_packet(data_slice) {
                    return Some(json);
                }
            }
        }
        pos += rec_size;
        if rec_type == 14 {
            // EMR_EOF
            break;
        }
    }

    // 2. Fallback byte-scan for nested/wrapped EMF+ containers
    let mlen = EMF_COMMENT_MAGIC.len();
    if bytes.len() >= mlen + 8 {
        let mut i = 0;
        while i + mlen + 8 <= bytes.len() {
            if &bytes[i..i + mlen] == EMF_COMMENT_MAGIC {
                if let Some(json) = decode_emf_comment_packet(&bytes[i..]) {
                    return Some(json);
                }
            }
            i += 1;
        }
    }

    None
}

/// Extract ChemSketchData from standard PNG iTXt / tEXt ancillary chunk.
pub fn extract_from_png_itxt(bytes: &[u8]) -> Option<String> {
    if bytes.len() < 8 || &bytes[..8] != PNG_SIGNATURE {
        return None;
    }
    let mut pos: usize = 8;
    while pos + 12 <= bytes.len() {
        let len = u32::from_be_bytes([
            bytes[pos],
            bytes[pos + 1],
            bytes[pos + 2],
            bytes[pos + 3],
        ]) as usize;
        let total = 12 + len;
        if pos + total > bytes.len() {
            break;
        }
        let ctype = &bytes[pos + 4..pos + 8];
        if (ctype == b"iTXt" || ctype == b"tEXt") && len > PNG_KEYWORD.len() + 1 {
            let data = &bytes[pos + 8..pos + 8 + len];
            if data.starts_with(PNG_KEYWORD) && data[PNG_KEYWORD.len()] == 0 {
                if ctype == b"tEXt" {
                    return String::from_utf8(data[PNG_KEYWORD.len() + 1..].to_vec()).ok();
                }
                // iTXt: keyword\0 + compFlag(0) + compMethod(0) + lang\0 + trans\0 + text
                let comp_flag = data[PNG_KEYWORD.len() + 1];
                if comp_flag == 0 {
                    let mut cursor = PNG_KEYWORD.len() + 3;
                    while cursor < data.len() && data[cursor] != 0 {
                        cursor += 1;
                    }
                    cursor += 1; // past lang null
                    while cursor < data.len() && data[cursor] != 0 {
                        cursor += 1;
                    }
                    cursor += 1; // past translated keyword null
                    if cursor <= data.len() {
                        return String::from_utf8(data[cursor..].to_vec()).ok();
                    }
                }
            }
        }
        pos += total;
        if ctype == b"IEND" {
            break;
        }
    }
    None
}

/// Extract ChemSketch JSON from PowerPoint Office 365's `Art::GVML ClipFormat` clipboard ZIP!
/// PowerPoint stores untouched `clipboard/media/image*.emf` and `clipboard/media/image*.png` inside this ZIP
/// even when the user resized, rotated, saved, and reopened the slide!
pub fn extract_from_gvml_zip(bytes: &[u8]) -> Option<String> {
    let cursor = Cursor::new(bytes);
    let mut archive = zip::ZipArchive::new(cursor).ok()?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).ok()?;
        let name = entry.name().to_ascii_lowercase();
        if !(name.ends_with(".emf") || name.ends_with(".png") || name.ends_with(".svg")) {
            continue;
        }
        let mut buf = Vec::new();
        if entry.read_to_end(&mut buf).is_err() {
            continue;
        }
        if name.ends_with(".emf") {
            if let Some(json) = extract_from_emf_bytes(&buf) {
                return Some(json);
            }
        } else if name.ends_with(".png") {
            if let Some(json) = extract_from_png_itxt(&buf) {
                return Some(json);
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn build_fake_emf_with_comment(comment: &[u8]) -> Vec<u8> {
        let mut emf = Vec::new();
        // Minimal EMR_HEADER (type 1, size 16)
        emf.extend_from_slice(&1u32.to_le_bytes());
        emf.extend_from_slice(&16u32.to_le_bytes());
        emf.extend_from_slice(&[0u8; 8]);

        // EMR_GDICOMMENT (type 70): [type 4B][nSize 4B][cbData 4B][data][pad to 4B]
        let pad = (4 - (comment.len() % 4)) % 4;
        let rec_size = (12 + comment.len() + pad) as u32;
        emf.extend_from_slice(&EMR_GDICOMMENT.to_le_bytes());
        emf.extend_from_slice(&rec_size.to_le_bytes());
        emf.extend_from_slice(&(comment.len() as u32).to_le_bytes());
        emf.extend_from_slice(comment);
        emf.resize(emf.len() + pad, 0);

        // EMR_EOF (type 14, size 20)
        emf.extend_from_slice(&14u32.to_le_bytes());
        emf.extend_from_slice(&20u32.to_le_bytes());
        emf.extend_from_slice(&[0u8; 12]);
        emf
    }

    #[test]
    fn round_trips_emf_gdicomment_and_gvml_zip() {
        let sample_json = r#"{"v":1,"g":{"atoms":[{"id":"a1","element":"C","x":0,"y":0,"charge":0}],"bonds":[],"name":"Aspirin"}}"#;
        let packet = encode_emf_comment_packet(sample_json);
        let emf = build_fake_emf_with_comment(&packet);

        // 1. Direct EMF record extraction
        assert_eq!(extract_from_emf_bytes(&emf).as_deref(), Some(sample_json));

        // 2. Wrapped/nested arbitrary prefix extraction (simulating EMF+ container)
        let mut wrapped = vec![0xDE, 0xAD, 0xBE, 0xEF, 0x01, 0x02];
        wrapped.extend_from_slice(&packet);
        wrapped.extend_from_slice(&[0xFF, 0x00]);
        assert_eq!(extract_from_emf_bytes(&wrapped).as_deref(), Some(sample_json));

        // 3. Office 365 PowerPoint Art::GVML ClipFormat ZIP extraction
        let mut zip_buf = Cursor::new(Vec::new());
        {
            let mut zw = zip::ZipWriter::new(&mut zip_buf);
            let opts = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated);
            zw.start_file("clipboard/media/image1.emf", opts).unwrap();
            zw.write_all(&emf).unwrap();
            zw.finish().unwrap();
        }
        let gvml_bytes = zip_buf.into_inner();
        assert_eq!(extract_from_gvml_zip(&gvml_bytes).as_deref(), Some(sample_json));
    }

    #[test]
    fn extracts_png_itxt_chunk() {
        let sample_json = r#"{"v":1,"g":{"atoms":[],"bonds":[]}}"#;
        let mut chunk_data = Vec::new();
        chunk_data.extend_from_slice(PNG_KEYWORD);
        chunk_data.extend_from_slice(&[0, 0, 0, 0, 0]);
        chunk_data.extend_from_slice(sample_json.as_bytes());

        let mut png = Vec::new();
        png.extend_from_slice(PNG_SIGNATURE);
        png.extend_from_slice(&(chunk_data.len() as u32).to_be_bytes());
        png.extend_from_slice(b"iTXt");
        png.extend_from_slice(&chunk_data);
        png.extend_from_slice(&0u32.to_be_bytes()); // dummy crc for reader
        png.extend_from_slice(&0u32.to_be_bytes());
        png.extend_from_slice(b"IEND");
        png.extend_from_slice(&0u32.to_be_bytes());

        assert_eq!(extract_from_png_itxt(&png).as_deref(), Some(sample_json));
    }
}
