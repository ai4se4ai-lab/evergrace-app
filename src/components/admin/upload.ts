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
