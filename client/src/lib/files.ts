const SAFE_INLINE_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

function extractDataUrlMime(dataUrl: string): string | null {
  const [metadata] = dataUrl.split(",");
  if (!metadata || !metadata.startsWith("data:")) return null;
  const mimeMatch = metadata.match(/^data:([^;]+)(;base64)?$/i);
  return mimeMatch?.[1]?.trim().toLowerCase() || null;
}

function dataUrlToBlob(dataUrl: string, forcedMime?: string): Blob {
  const [metadata, payload] = dataUrl.split(",");
  if (!metadata || !payload || !metadata.startsWith("data:")) {
    throw new Error("Arquivo inválido.");
  }

  const mimeMatch = metadata.match(/^data:([^;]+)(;base64)?$/i);
  const mimeType = forcedMime || mimeMatch?.[1] || "application/octet-stream";
  const isBase64 = Boolean(mimeMatch?.[2]);
  const binary = isBase64 ? window.atob(payload) : decodeURIComponent(payload);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new Blob([bytes], { type: mimeType });
}

export function openDataUrlFile(dataUrl: string): boolean {
  try {
    const mime = extractDataUrlMime(dataUrl);
    // HTML/SVG/scripts nunca abrem inline (XSS). Força download como octet-stream.
    if (!mime || !SAFE_INLINE_MIME_TYPES.has(mime)) {
      return downloadDataUrlFile(dataUrl, "documento");
    }

    const blob = dataUrlToBlob(dataUrl, mime);
    const url = URL.createObjectURL(blob);
    const opened = window.open(url, "_blank", "noopener,noreferrer");
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return Boolean(opened);
  } catch {
    return false;
  }
}

export function downloadDataUrlFile(dataUrl: string, filename: string): boolean {
  try {
    const mime = extractDataUrlMime(dataUrl);
    const safeMime = mime && SAFE_INLINE_MIME_TYPES.has(mime) ? mime : "application/octet-stream";
    const blob = dataUrlToBlob(dataUrl, safeMime);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename || "documento";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}
