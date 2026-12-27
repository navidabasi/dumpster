import { isBare } from "./photo-notes";

/** Longer than any screen shows a photo here, also when it is enlarged. */
const LONGEST = 2048;
const FACE = 512;
const QUALITY = 0.82;

/**
 * A photo as small as it can be without looking any different, which is a tenth of what a phone's camera makes.
 * It also takes out everything the camera wrote into it, such as where it was taken. Rejects if this browser
 * can't open it.
 */
export async function shrink(file: Blob, face = false): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, (face ? FACE : LONGEST) / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const paint = canvas.getContext("2d");
    if (!paint) throw new Error("no canvas");
    // a jpeg has no see-through parts; without this they turn black
    paint.fillStyle = "#fff";
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.drawImage(image, 0, 0, canvas.width, canvas.height);
    const small = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!small) throw new Error("no jpeg");
    // small already, like a drawn face: leave it alone, unless a camera wrote something into it
    if (file.size <= small.size && isBare(new Uint8Array(await file.arrayBuffer()), file.type)) return file;
    return small;
  } finally {
    URL.revokeObjectURL(url);
  }
}
