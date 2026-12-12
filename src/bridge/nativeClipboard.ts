import { VectorDrawList } from '../core/svgExport';

interface TauriInternals {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInvoke(): TauriInternals['invoke'] | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    __TAURI_INTERNALS__?: Partial<TauriInternals>;
    __TAURI__?: { core?: Partial<TauriInternals> };
  };
  if (typeof w.__TAURI_INTERNALS__?.invoke === 'function') {
    return w.__TAURI_INTERNALS__.invoke;
  }
  if (typeof w.__TAURI__?.core?.invoke === 'function') {
    return w.__TAURI__.core.invoke;
  }
  return null;
}

export function isNativeDesktopApp(): boolean {
  return getTauriInvoke() !== null;
}

export interface NativeClipboardWriteRequest {
  vectorList: VectorDrawList;
  smartJson: string;
  pngBase64?: string;
  molfile?: string;
}

export interface NativeClipboardReadResponse {
  kind: 'smart-json' | 'mol' | 'cdxml' | 'none';
  source?: string;
  payload?: string;
}

export async function writeNativeChemClipboard(
  req: NativeClipboardWriteRequest
): Promise<{ ok: boolean; formats?: string[]; error?: string }> {
  const invoke = getTauriInvoke();
  if (!invoke) return { ok: false, error: 'Not running in desktop shell' };
  try {
    const res = await invoke<{ ok: boolean; formats?: string[]; error?: string }>(
      'write_native_chem_clipboard',
      { req }
    );
    return res;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function readNativeChemClipboard(): Promise<NativeClipboardReadResponse> {
  const invoke = getTauriInvoke();
  if (!invoke) return { kind: 'none' };
  try {
    return await invoke<NativeClipboardReadResponse>('read_native_chem_clipboard');
  } catch {
    return { kind: 'none' };
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}
