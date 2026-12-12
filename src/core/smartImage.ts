import { MoleculeGraph } from './types';

export const PNG_METADATA_KEYWORD = 'ChemSketchData';
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const LSB_MAGIC = new Uint8Array([0x43, 0x53, 0x4b, 0x31]); // "CSK1"
const MAX_SMART_PAYLOAD_BYTES = 262_144; // 256 KB safety cap

interface SmartImagePayloadV1 {
  v: 1;
  g: MoleculeGraph;
}

// IEEE 802.3 CRC-32 lookup table (used by PNG chunks and LSB packet integrity check)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function readUint32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  );
}

function writeUint32BE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = (value >>> 24) & 0xff;
  buf[offset + 1] = (value >>> 16) & 0xff;
  buf[offset + 2] = (value >>> 8) & 0xff;
  buf[offset + 3] = value & 0xff;
}

function isValidPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

/**
 * Serialize a MoleculeGraph into compact canonical JSON for embedding in PNG/SVG.
 * Rounds coordinates to 2 decimals to keep payload tiny while remaining visually lossless.
 */
export function serializeSmartGraph(graph: MoleculeGraph): string {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const compact: MoleculeGraph = {
    atoms: graph.atoms.map((a) => ({
      ...a,
      x: round2(a.x),
      y: round2(a.y),
    })),
    bonds: graph.bonds.map((b) => ({ ...b })),
    ...(graph.annotations && graph.annotations.length > 0
      ? {
          annotations: graph.annotations.map((ann) =>
            ann.type === 'arrow'
              ? {
                  ...ann,
                  x1: round2(ann.x1),
                  y1: round2(ann.y1),
                  x2: round2(ann.x2),
                  y2: round2(ann.y2),
                }
              : {
                  ...ann,
                  x: round2(ann.x),
                  y: round2(ann.y),
                }
          ),
        }
      : {}),
    ...(graph.stereoLabelOffsets && Object.keys(graph.stereoLabelOffsets).length > 0
      ? { stereoLabelOffsets: graph.stereoLabelOffsets }
      : {}),
    ...(graph.name ? { name: graph.name } : {}),
  };
  const payload: SmartImagePayloadV1 = { v: 1, g: compact };
  return JSON.stringify(payload);
}

/**
 * Deserialize and validate a smart image JSON payload back into a MoleculeGraph.
 */
export function deserializeSmartGraph(raw: string): MoleculeGraph | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SmartImagePayloadV1> | Partial<MoleculeGraph>;
    const candidate =
      parsed && typeof parsed === 'object' && 'v' in parsed && 'g' in parsed
        ? (parsed as SmartImagePayloadV1).g
        : (parsed as MoleculeGraph);
    if (!candidate || !Array.isArray(candidate.atoms) || !Array.isArray(candidate.bonds)) {
      return null;
    }
    if (candidate.atoms.length === 0 && (!candidate.annotations || candidate.annotations.length === 0)) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

/**
 * Layer 1 (PNG iTXt chunk): Inject a standard uncompressed UTF-8 iTXt metadata chunk
 * right before IEND. Preserved by image viewers, browsers, and PowerPoint "Save as Picture".
 */
export function injectPngMetadataChunk(
  pngBytes: Uint8Array,
  text: string,
  keyword: string = PNG_METADATA_KEYWORD
): Uint8Array {
  if (!isValidPngSignature(pngBytes)) return pngBytes;

  const encoder = new TextEncoder();
  const keyBytes = encoder.encode(keyword);
  const textBytes = encoder.encode(text);

  // iTXt layout: keyword + 0x00 + compressionFlag(0) + compressionMethod(0) + langTag("") + 0x00 + transKey("") + 0x00 + text
  const chunkData = new Uint8Array(keyBytes.length + 5 + textBytes.length);
  chunkData.set(keyBytes, 0);
  chunkData[keyBytes.length] = 0; // null separator after keyword
  chunkData[keyBytes.length + 1] = 0; // compression flag = 0 (uncompressed)
  chunkData[keyBytes.length + 2] = 0; // compression method = 0
  chunkData[keyBytes.length + 3] = 0; // null separator after empty language tag
  chunkData[keyBytes.length + 4] = 0; // null separator after empty translated keyword
  chunkData.set(textBytes, keyBytes.length + 5);

  const typeBytes = encoder.encode('iTXt');
  const crcInput = new Uint8Array(4 + chunkData.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(chunkData, 4);
  const crcVal = crc32(crcInput);

  const newChunk = new Uint8Array(12 + chunkData.length);
  writeUint32BE(newChunk, 0, chunkData.length);
  newChunk.set(typeBytes, 4);
  newChunk.set(chunkData, 8);
  writeUint32BE(newChunk, 8 + chunkData.length, crcVal);

  // Rebuild PNG chunks, stripping any older chunk with the same keyword and inserting before IEND
  const pieces: Uint8Array[] = [pngBytes.slice(0, 8)];
  let pos = 8;
  let inserted = false;

  while (pos + 12 <= pngBytes.length) {
    const len = readUint32BE(pngBytes, pos);
    const totalLen = 12 + len;
    if (pos + totalLen > pngBytes.length) break;

    const chunkType = String.fromCharCode(
      pngBytes[pos + 4],
      pngBytes[pos + 5],
      pngBytes[pos + 6],
      pngBytes[pos + 7]
    );

    // Skip pre-existing ChemSketchData chunks to avoid duplicates
    let skip = false;
    if ((chunkType === 'iTXt' || chunkType === 'tEXt') && len > keyBytes.length) {
      let matches = true;
      for (let i = 0; i < keyBytes.length; i++) {
        if (pngBytes[pos + 8 + i] !== keyBytes[i]) {
          matches = false;
          break;
        }
      }
      if (matches && pngBytes[pos + 8 + keyBytes.length] === 0) {
        skip = true;
      }
    }

    if (chunkType === 'IEND' && !inserted) {
      pieces.push(newChunk);
      inserted = true;
    }
    if (!skip) {
      pieces.push(pngBytes.slice(pos, pos + totalLen));
    }
    pos += totalLen;
    if (chunkType === 'IEND') break;
  }

  if (!inserted) {
    pieces.push(newChunk);
  }

  const totalSize = pieces.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(totalSize);
  let offset = 0;
  for (const p of pieces) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/**
 * Layer 1 decoder: Extract UTF-8 metadata text from PNG iTXt or tEXt chunk.
 */
export function extractPngMetadataChunk(
  pngBytes: Uint8Array,
  keyword: string = PNG_METADATA_KEYWORD
): string | null {
  if (!isValidPngSignature(pngBytes)) return null;

  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const keyBytes = encoder.encode(keyword);

  let pos = 8;
  while (pos + 12 <= pngBytes.length) {
    const len = readUint32BE(pngBytes, pos);
    const totalLen = 12 + len;
    if (pos + totalLen > pngBytes.length) break;

    const chunkType = String.fromCharCode(
      pngBytes[pos + 4],
      pngBytes[pos + 5],
      pngBytes[pos + 6],
      pngBytes[pos + 7]
    );

    if ((chunkType === 'iTXt' || chunkType === 'tEXt') && len > keyBytes.length + 1) {
      const dataStart = pos + 8;
      let matches = true;
      for (let i = 0; i < keyBytes.length; i++) {
        if (pngBytes[dataStart + i] !== keyBytes[i]) {
          matches = false;
          break;
        }
      }
      if (matches && pngBytes[dataStart + keyBytes.length] === 0) {
        if (chunkType === 'tEXt') {
          const textSlice = pngBytes.slice(dataStart + keyBytes.length + 1, dataStart + len);
          return decoder.decode(textSlice);
        }
        // iTXt: after keyword+\0 comes compressionFlag(1), compressionMethod(1), langTag+\0, translatedKeyword+\0, text
        const compFlag = pngBytes[dataStart + keyBytes.length + 1];
        if (compFlag === 0) {
          let cursor = dataStart + keyBytes.length + 3;
          const end = dataStart + len;
          // Skip language tag
          while (cursor < end && pngBytes[cursor] !== 0) cursor++;
          cursor++; // past null
          // Skip translated keyword
          while (cursor < end && pngBytes[cursor] !== 0) cursor++;
          cursor++; // past null
          if (cursor <= end) {
            return decoder.decode(pngBytes.slice(cursor, end));
          }
        }
      }
    }

    pos += totalLen;
    if (chunkType === 'IEND') break;
  }

  return null;
}

/**
 * Layer 2 (Re-encode-resilient invisible pixel LSB):
 * Encodes `[CSK1][4-byte len][UTF-8 payload][4-byte CRC32]` into the blank top margin pixels.
 * - On transparent PNGs: bit 0 -> RGBA(0,0,0,0), bit 1 -> RGBA(0,0,0,1) (0.39% opacity, invisible).
 *   Crucially, if PowerPoint flattens RGBA(0,0,0,1) onto a white slide, 255*(254/255) = 254,
 *   so the payload STILL survives white-background flattening!
 * - On white-background PNGs: bit 0 -> RGBA(255,255,255,255), bit 1 -> RGBA(254,254,254,255).
 */
export function embedLsbInImageData(
  imageData: { width: number; height: number; data: Uint8ClampedArray },
  payloadText: string,
  transparent: boolean
): boolean {
  const payloadBytes = new TextEncoder().encode(payloadText);
  if (payloadBytes.length === 0 || payloadBytes.length > MAX_SMART_PAYLOAD_BYTES) {
    return false;
  }

  const headerAndPayload = new Uint8Array(8 + payloadBytes.length);
  headerAndPayload.set(LSB_MAGIC, 0);
  writeUint32BE(headerAndPayload, 4, payloadBytes.length);
  headerAndPayload.set(payloadBytes, 8);

  const checksum = crc32(headerAndPayload);
  const packet = new Uint8Array(headerAndPayload.length + 4);
  packet.set(headerAndPayload, 0);
  writeUint32BE(packet, headerAndPayload.length, checksum);

  const totalBits = packet.length * 8;
  const totalPixels = imageData.width * imageData.height;
  if (totalBits > totalPixels) return false;

  // Verify the required top-margin pixel span contains background only (never corrupts drawn ink)
  const data = imageData.data;
  for (let p = 0; p < totalBits; p++) {
    const idx = p * 4;
    if (transparent) {
      if (data[idx + 3] > 2) return false;
    } else {
      if (data[idx] < 250 || data[idx + 1] < 250 || data[idx + 2] < 250) {
        return false;
      }
    }
  }

  for (let b = 0; b < packet.length; b++) {
    const byteVal = packet[b];
    for (let bitIdx = 0; bitIdx < 8; bitIdx++) {
      const bit = (byteVal >>> (7 - bitIdx)) & 1;
      const p = b * 8 + bitIdx;
      const idx = p * 4;
      if (transparent) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = bit; // 0 or 1 (invisible 0.39% opacity; flattens to 255 or 254 on white)
      } else {
        const v = bit === 1 ? 254 : 255;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
    }
  }

  return true;
}

function tryReadLsbPacket(
  totalPixels: number,
  readBit: (pixelIndex: number) => number
): string | null {
  if (totalPixels < 12 * 8) return null;

  const readByte = (byteIndex: number): number => {
    let val = 0;
    const base = byteIndex * 8;
    for (let k = 0; k < 8; k++) {
      val = (val << 1) | (readBit(base + k) & 1);
    }
    return val;
  };

  // Check 4-byte magic "CSK1"
  for (let i = 0; i < 4; i++) {
    if (readByte(i) !== LSB_MAGIC[i]) return null;
  }

  const lenBytes = new Uint8Array(4);
  for (let i = 0; i < 4; i++) lenBytes[i] = readByte(4 + i);
  const payloadLen = readUint32BE(lenBytes, 0);
  if (payloadLen === 0 || payloadLen > MAX_SMART_PAYLOAD_BYTES) return null;

  const totalPacketBytes = 8 + payloadLen + 4;
  if (totalPacketBytes * 8 > totalPixels) return null;

  const packet = new Uint8Array(totalPacketBytes);
  packet.set(LSB_MAGIC, 0);
  packet.set(lenBytes, 4);
  for (let i = 8; i < totalPacketBytes; i++) {
    packet[i] = readByte(i);
  }

  const expectedCrc = readUint32BE(packet, 8 + payloadLen);
  const actualCrc = crc32(packet.subarray(0, 8 + payloadLen));
  if (expectedCrc !== actualCrc) return null;

  return new TextDecoder('utf-8', { fatal: false }).decode(
    packet.subarray(8, 8 + payloadLen)
  );
}

/**
 * Layer 2 decoder: Automatically checks BOTH alpha-channel LSB (transparent PNGs)
 * and white-background RGB LSB (opaque white PNGs & PowerPoint white-flattened copies).
 */
export function extractLsbFromImageData(imageData: {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}): string | null {
  const { width, height, data } = imageData;
  const totalPixels = width * height;

  // 1. Alpha-LSB mode (transparent PNG: alpha 0 vs 1)
  const fromAlpha = tryReadLsbPacket(totalPixels, (p) => data[p * 4 + 3] & 1);
  if (fromAlpha) return fromAlpha;

  // 2. White-background / flattened RGB-LSB mode (255 -> 0, 254 -> 1)
  const fromWhiteRgb = tryReadLsbPacket(totalPixels, (p) => (data[p * 4] & 1) ^ 1);
  if (fromWhiteRgb) return fromWhiteRgb;

  return null;
}

/**
 * Browser-safe UTF-8 <-> Base64 helpers for Smart SVG <metadata> embedding.
 */
function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const binary = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

/**
 * Layer 3 (Smart SVG): Build an XML <metadata> element embedding the lossless MoleculeGraph.
 */
export function buildSvgMetadataElement(graph: MoleculeGraph): string {
  const json = serializeSmartGraph(graph);
  const b64 = utf8ToBase64(json);
  return `<metadata id="chemsketch-data">${b64}</metadata>`;
}

/**
 * Layer 3 decoder: Extract embedded MoleculeGraph from a ChemSketch Smart SVG string.
 */
export function extractGraphFromSvgText(svgText: string): MoleculeGraph | null {
  const match = svgText.match(/<metadata\s+id=["']chemsketch-data["'][^>]*>([\s\S]*?)<\/metadata>/i);
  if (!match || !match[1]) return null;
  try {
    const json = base64ToUtf8(match[1]);
    return deserializeSmartGraph(json);
  } catch {
    return null;
  }
}

/**
 * End-to-end Smart PNG reader for browser paste / file drop:
 * Tries Layer 1 (PNG iTXt chunk) first (instant, binary-level), then falls back to
 * Layer 2 (canvas pixel LSB decoding for PowerPoint re-encoded / white-flattened PNGs).
 */
export async function extractGraphFromPngBlob(
  blob: Blob
): Promise<{ graph: MoleculeGraph; layer: 'itxt' | 'lsb' } | null> {
  // Layer 1: PNG iTXt / tEXt chunk (instant, works even without decoding image)
  try {
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const metaText = extractPngMetadataChunk(bytes);
    if (metaText) {
      const g = deserializeSmartGraph(metaText);
      if (g) return { graph: g, layer: 'itxt' };
    }
  } catch {
    // Continue to Layer 2
  }

  // Layer 2: Invisible pixel LSB fallback (survives iTXt stripping & white flattening)
  if (typeof document === 'undefined' || typeof URL === 'undefined') return null;
  const objUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = (err) => reject(err);
      img.src = objUrl;
    });
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w <= 0 || h <= 0) return null;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, w, h);
    const lsbText = extractLsbFromImageData(imgData);
    if (lsbText) {
      const g = deserializeSmartGraph(lsbText);
      if (g) return { graph: g, layer: 'lsb' };
    }
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objUrl);
  }

  return null;
}
