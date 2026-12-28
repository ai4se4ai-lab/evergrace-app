"use client";

/**
 * Sends a file as the raw request body. XMLHttpRequest because fetch cannot
 * report upload progress. Resolves with the parsed answer, if there is one.
 */
export function sendFile<T>(
  url: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    if (file.type) request.setRequestHeader("Content-Type", file.type);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => {
      let body: { error?: string } = {};
      try {
        body = JSON.parse(request.responseText);
      } catch {
        // Mux answers with an empty body.
      }
      if (request.status >= 200 && request.status < 300) resolve(body as T);
      else reject(new Error(body.error ?? "The upload failed. Please try again."));
    };
    request.onerror = () => reject(new Error("The upload was interrupted. Please try again."));
    request.send(file);
  });
}

const LARGE = 1.5 * 1024 ** 2;
const LONGEST_SIDE = 2000;

/**
 * Uploads a picture and resolves with its address. Photos straight from a phone
 * are made smaller first, so they fit the limit and pages stay quick. That also
 * drops the place where a photo was taken.
 */
export async function sendPicture(file: File): Promise<string> {
  return (await sendFile<{ url: string }>("/api/admin/uploads/image", await shrink(file))).url;
}

async function shrink(file: File): Promise<File> {
  if (file.size <= LARGE) return file;
  try {
    // WebP keeps transparency, which JPEG would turn black.
    const smaller = await redraw(file, file.type === "image/jpeg" ? "image/jpeg" : "image/webp", LONGEST_SIDE);
    return smaller.size < file.size ? new File([smaller], file.name, { type: smaller.type }) : file;
  } catch {
    // Not a picture this browser can read: the server says what is accepted.
    return file;
  }
}

const EXTENSION: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
/** Screenshots keep more detail than photos for a page, so small text stays readable. */
const LONGEST_SCREENSHOT = 3000;

/**
 * A picture without what a camera hides in it, such as where it was taken.
 * Always redrawn, whatever its size, and refused if it can't be. Other files,
 * and GIFs (which would stop moving), come back as they are.
 */
export async function cleanPicture(file: File): Promise<File> {
  if (!EXTENSION[file.type]) return file;
  const type = file.type === "image/png" && file.size > LARGE ? "image/webp" : file.type;
  const drawn = await redraw(file, type, LONGEST_SCREENSHOT);
  // The browser may have chosen another format than the one asked for.
  const name = `${file.name.replace(/\.[^.]*$/, "")}.${EXTENSION[drawn.type]}`;
  return new File([drawn], name, { type: drawn.type });
}

/** Only what is visible survives being drawn again. */
async function redraw(file: File, type: string, longestSide: number): Promise<Blob> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, longestSide / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
  if (!blob) throw new Error("The picture could not be drawn.");
  return blob;
}
