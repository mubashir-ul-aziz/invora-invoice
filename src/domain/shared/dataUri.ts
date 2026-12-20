/** A parsed `data:` URI: its MIME type and its payload, either base64 or plain (already percent-decoded) text. */
export interface ParsedDataUri {
  mimeType: string;
  encoding: 'base64' | 'utf8';
  /** Base64 text when `encoding` is `'base64'`, otherwise the decoded text itself. */
  data: string;
}

const DATA_URI = /^data:([^;,]+)((?:;[^;,]*)*),([\s\S]*)$/;

/** Null for anything that isn't a well-formed `data:` URI. */
export function parseDataUri(uri: string | null | undefined): ParsedDataUri | null {
  if (!uri) return null;
  const match = DATA_URI.exec(uri);
  if (!match) return null;
  const mimeType = match[1].trim().toLowerCase();
  const isBase64 = match[2].toLowerCase().split(';').includes('base64');
  if (isBase64) {
    return { mimeType, encoding: 'base64', data: match[3] };
  }
  try {
    return { mimeType, encoding: 'utf8', data: decodeURIComponent(match[3]) };
  } catch {
    return null;
  }
}

export function isDataUri(uri: string | null | undefined): boolean {
  return !!uri && uri.startsWith('data:');
}
