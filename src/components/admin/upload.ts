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
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    // WebP keeps transparency, which JPEG would turn black.
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name, { type: blob.type }) : file;
  } catch {
    // Not a picture this browser can read: the server says what is accepted.
    return file;
  }
}
