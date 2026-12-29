/**
 * Normalizes profile photo URLs from Google Sheets (including Google Drive share links).
 */
export function normalizePhotoUrl(rawUrl: string | undefined | null): string {
  const url = (rawUrl ?? '').trim().replace(
    /lh3\.googleusercontent\.comd\//i,
    'lh3.googleusercontent.com/d/',
  );
  if (!url) return '';

  // Match https://drive.google.com/file/d/<FILE_ID>/...
  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch?.[1]) {
    return `https://lh3.googleusercontent.com/d/${fileMatch[1]}`;
  }

  // Match https://drive.google.com/open?id=<FILE_ID> or uc?id=<FILE_ID>
  const idMatch = url.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i);
  if (idMatch?.[1]) {
    return `https://lh3.googleusercontent.com/d/${idMatch[1]}`;
  }

  // Only allow http(s), relative /, or data:image URLs
  if (
    url.startsWith('/') ||
    url.startsWith('https://') ||
    url.startsWith('http://') ||
    url.startsWith('data:image/')
  ) {
    return url;
  }

  return '';
}

/**
 * Extracts a Google Spreadsheet ID from either a full URL or raw ID string.
 */
export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return '';
}
