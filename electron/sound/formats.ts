// The parts of Windows' sound settings that are plain bytes and text.

/** What a device records or plays: "16-bit, 48 kHz". */
export interface SoundFormat { rate: number; bits: number; channels: number; float: boolean }

const EXTENSIBLE = 0xfffe, PCM = 1, FLOAT = 3;
/** 00000001-0000-0010-8000-00aa00389b71 is PCM; the first number names the kind. */
const KIND_TAIL = "00001000800000aa00389b71";

/** WAVEFORMATEX or WAVEFORMATEXTENSIBLE. */
export function readFormat(b: Buffer): SoundFormat | null {
  if (b.length < 16) return null;
  const tag = b.readUInt16LE(0), long = tag === EXTENSIBLE && b.length >= 40, kind = long ? b.readUInt32LE(24) : tag;
  const box = b.readUInt16LE(14), bits = long ? b.readUInt16LE(18) || box : box;
  return { rate: b.readUInt32LE(4), bits, channels: b.readUInt16LE(2), float: kind === FLOAT };
}

/** `box`: the bits each sample takes up; 24-bit sound often comes in boxes of 32. */
export function writeFormat({ rate, bits, channels, float }: SoundFormat, box = bits): Buffer {
  const b = Buffer.alloc(40), block = (channels * box) / 8;
  b.writeUInt16LE(EXTENSIBLE, 0); b.writeUInt16LE(channels, 2); b.writeUInt32LE(rate, 4); b.writeUInt32LE(rate * block, 8);
  b.writeUInt16LE(block, 12); b.writeUInt16LE(box, 14); b.writeUInt16LE(22, 16); b.writeUInt16LE(bits, 18);
  b.writeUInt32LE(channels === 1 ? 4 : channels === 2 ? 3 : (1 << channels) - 1, 20); // which speaker each channel is
  b.writeUInt32LE(float ? FLOAT : PCM, 24); b.write(KIND_TAIL, 28, "hex");
  return b;
}

export const formatName = (f: SoundFormat): string => `${f.bits}-bit, ${f.rate / 1000} kHz`;

export function guid(text: string): Buffer {
  const h = text.replace(/[{}-]/g, ""), b = Buffer.from(h, "hex");
  if (b.length !== 16) throw new Error(`not a GUID: ${text}`);
  return Buffer.concat([b.subarray(0, 4).reverse(), b.subarray(4, 6).reverse(), b.subarray(6, 8).reverse(), b.subarray(8)]);
}
export function guidText(b: Buffer): string {
  const h = (from: number, to: number, turned = false) => (turned ? Buffer.from(b.subarray(from, to)).reverse() : b.subarray(from, to)).toString("hex");
  return `{${h(0, 4, true)}-${h(4, 6, true)}-${h(6, 8, true)}-${h(8, 10)}-${h(10, 16)}}`;
}

/** Windows names the hardware behind a sound device like "{1}.USB\VID_B58E&PID_9E84&MI_00\…". */
export function usbOf(path: string | null): { vendorId: number; productId: number } | null {
  const m = /USB\\VID_([0-9A-F]{4})&PID_([0-9A-F]{4})/i.exec(path ?? "");
  return m ? { vendorId: parseInt(m[1], 16), productId: parseInt(m[2], 16) } : null;
}
