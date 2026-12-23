// =============================================================
// lib/shrink-photo.ts
// =============================================================
// Makes a photo ready for the web before it is uploaded, in the
// browser: at most 1600px on the long side, saved again as JPEG.
//
// Saving it again also drops what the phone wrote inside the file,
// such as the place where it was taken. Photos of a customer's home
// must not carry its location.
// =============================================================

const LONG_SIDE = 1600;

export async function shrinkPhoto(file: File): Promise<Blob> {
  // from-image: phone photos keep their upright position
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale   = Math.min(1, LONG_SIDE / Math.max(picture.width, picture.height));
  const canvas  = document.createElement("canvas");
  canvas.width  = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((done, fail) =>
    canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("The photo could not be saved"))), "image/jpeg", 0.86),
  );
}
