/** Minimal header parsing: enough to validate uploads without decoding them. */
export interface ImageInfo {
  type: 'image/png' | 'image/jpeg' | 'image/webp';
  width: number | null;
  height: number | null;
}

export function inspectImage(bytes: Uint8Array): ImageInfo | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    return { type: 'image/png', width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.length >= 4 && view.getUint16(0) === 0xffd8) {
    let at = 2;
    while (at + 9 < bytes.length && bytes[at] === 0xff) {
      const marker = bytes[at + 1]!;
      // Start-of-frame markers carry the dimensions (C4, C8 and CC are not frames).
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { type: 'image/jpeg', height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
      }
      at += 2 + view.getUint16(at + 2);
    }
    return { type: 'image/jpeg', width: null, height: null };
  }
  if (bytes.length >= 16 && view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) {
    return { type: 'image/webp', width: null, height: null };
  }
  return null;
}

/** YouTube's rules for channelBanners.insert. Returns a reason, or null when valid. */
export function bannerProblem(bytes: Uint8Array): string | null {
  if (bytes.length > 6 * 1024 * 1024) return 'The image is larger than 6 MB.';
  const info = inspectImage(bytes);
  if (!info || info.type === 'image/webp') return 'The banner must be a PNG or JPEG.';
  const { width, height } = info;
  if (!width || !height) return 'The image dimensions could not be read.';
  if (width < 2048 || height < 1152) return 'The banner must be at least 2048×1152.';
  if (Math.abs(width / height - 16 / 9) > 0.01) return 'The banner must have a 16:9 aspect ratio.';
  return null;
}
