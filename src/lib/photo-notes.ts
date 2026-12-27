const text = (bytes: Uint8Array, at: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(at, at + length));

/** The parts of a photo that hold notes about it, or null if it isn't the kind of photo it says it is. */
function notes(bytes: Uint8Array, type: string): Uint8Array[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found: Uint8Array[] = [];
  if (type === "image/jpeg") {
    if (view.getUint16(0) !== 0xffd8) return null;
    // one marked piece after the other, until the picture itself starts
    for (let at = 2; view.getUint8(at) === 0xff && view.getUint8(at + 1) !== 0xda; at += 2 + view.getUint16(at + 2))
      if ([0xe1, 0xed, 0xfe].includes(view.getUint8(at + 1)))
        found.push(bytes.subarray(at + 4, at + 2 + view.getUint16(at + 2)));
    return found;
  }
  if (type === "image/png") {
    if (view.getUint32(0) !== 0x89504e47) return null;
    for (let at = 8; at + 8 <= bytes.length; at += 12 + view.getUint32(at))
      if (/^(eXIf|[iz]?[tT]Xt)$/.test(text(bytes, at + 4, 4)))
        found.push(bytes.subarray(at + 8, at + 8 + view.getUint32(at)));
    return found;
  }
  if (text(bytes, 0, 4) !== "RIFF" || text(bytes, 8, 4) !== "WEBP") return null;
  for (let at = 12; at + 8 <= bytes.length; at += 8 + view.getUint32(at + 4, true) + (view.getUint32(at + 4, true) % 2))
    if (/^(EXIF|XMP )$/.test(text(bytes, at, 4)))
      found.push(bytes.subarray(at + 8, at + 8 + view.getUint32(at + 4, true)));
  return found;
}

/** Whether these notes say where the photo was taken. */
function saysWhere(note: Uint8Array): boolean {
  if (/GPSL/.test(new TextDecoder("latin1").decode(note))) return true;
  const start = text(note, 0, 4) === "Exif" ? 6 : 0;
  const order = text(note, start, 2);
  if (order !== "II" && order !== "MM") return false;
  const little = order === "II";
  const view = new DataView(note.buffer, note.byteOffset + start, note.byteLength - start);
  const list = view.getUint32(4, little);
  for (let k = 0; k < view.getUint16(list, little); k++)
    if (view.getUint16(list + 2 + k * 12, little) === 0x8825) return true;
  return false;
}

/** Whether nobody wrote anything into this photo: no camera, no time, no place, no caption. */
export function isBare(bytes: Uint8Array, type: string): boolean {
  try {
    return notes(bytes, type)?.length === 0;
  } catch {
    return false;
  }
}

/**
 * Whether this is what it says it is, and doesn't give away a place. The app takes that out before sending
 * (src/lib/shrink.ts); this makes sure.
 */
export function isFine(bytes: Uint8Array, type: string): boolean {
  try {
    return notes(bytes, type)?.every((note) => !saysWhere(note)) ?? false;
  } catch {
    return false; // it ends in the middle of something
  }
}
