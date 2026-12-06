import JSZip from 'jszip';
import mammoth from 'mammoth';
import type { UploadedAttachment } from '../types/lesson';

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB per file

// Safety bounds against ZIP expansion bombs in OOXML archives (.pptx / .xlsx)
const MAX_ZIP_ENTRIES = 600;
const MAX_XML_ENTRY_CHARS = 5 * 1024 * 1024;
const MAX_TOTAL_EXTRACTED_CHARS = 450_000;
const MAX_PPTX_SLIDES = 200;
const MAX_XLSX_SHEETS = 30;

export const UNSUPPORTED_FILE_MESSAGE =
  "This file type isn't supported yet. Try PDF, image, DOCX, PPTX, XLSX or a text file.";

export const ACCEPTED_FILE_EXTENSIONS =
  '.png,.jpg,.jpeg,.webp,.heic,.pdf,.docx,.pptx,.xlsx,.xls,.txt,.md,.csv,.json,.html,.htm,.xml,.rtf,.py,.js,.jsx,.ts,.tsx,.java,.c,.cpp,.h,.hpp';

export type FileCategory =
  | 'image'
  | 'pdf'
  | 'docx'
  | 'spreadsheet'
  | 'pptx'
  | 'text'
  | 'unsupported';

const IMAGE_EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  heic: 'image/heic',
};

const SAFE_PREVIEW_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'json',
  'html',
  'htm',
  'xml',
  'rtf',
  'py',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'java',
  'c',
  'cpp',
  'cc',
  'cxx',
  'h',
  'hpp',
  'cs',
  'go',
  'rs',
  'rb',
  'php',
  'sql',
  'sh',
  'css',
  'yaml',
  'yml',
]);

/**
 * Verifies an image preview URL is a safe raster data URL (blocks SVG and javascript: URLs).
 */
export function isSafeImagePreviewUrl(url?: string): boolean {
  return typeof url === 'string' && SAFE_PREVIEW_DATA_URL.test(url);
}

export function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx < 0 || idx === fileName.length - 1) return '';
  return fileName.slice(idx + 1).toLowerCase();
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function classifyFile(
  fileName: string,
  mimeType = ''
): { category: FileCategory; resolvedMime: string } {
  const ext = getExtension(fileName);
  const lowerMime = mimeType.toLowerCase();

  if (ext in IMAGE_EXT_TO_MIME) {
    return { category: 'image', resolvedMime: IMAGE_EXT_TO_MIME[ext] };
  }
  if (
    lowerMime === 'image/png' ||
    lowerMime === 'image/jpeg' ||
    lowerMime === 'image/webp' ||
    lowerMime === 'image/heic' ||
    lowerMime === 'image/heif'
  ) {
    return {
      category: 'image',
      resolvedMime: lowerMime === 'image/heif' ? 'image/heic' : lowerMime,
    };
  }

  if (ext === 'pdf' || lowerMime === 'application/pdf') {
    return { category: 'pdf', resolvedMime: 'application/pdf' };
  }

  if (
    ext === 'docx' ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return {
      category: 'docx',
      resolvedMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  if (
    ext === 'xlsx' ||
    ext === 'xls' ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    lowerMime === 'application/vnd.ms-excel'
  ) {
    return { category: 'spreadsheet', resolvedMime: lowerMime || 'application/vnd.ms-excel' };
  }

  if (
    ext === 'pptx' ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    return {
      category: 'pptx',
      resolvedMime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    };
  }

  if (
    TEXT_EXTENSIONS.has(ext) ||
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/json' ||
    lowerMime === 'application/xml' ||
    lowerMime === 'application/rtf'
  ) {
    return { category: 'text', resolvedMime: lowerMime || 'text/plain' };
  }

  return { category: 'unsupported', resolvedMime: lowerMime || 'application/octet-stream' };
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

async function readZipEntryTextBounded(entry: JSZip.JSZipObject): Promise<string> {
  const internalData = (entry as unknown as { _data?: { uncompressedSize?: number } })._data;
  if (
    internalData &&
    typeof internalData.uncompressedSize === 'number' &&
    internalData.uncompressedSize > MAX_XML_ENTRY_CHARS
  ) {
    throw new Error('Archive entry exceeds safe decompressed size limit.');
  }

  const text = await entry.async('string');
  if (text.length > MAX_XML_ENTRY_CHARS) {
    throw new Error('Archive entry exceeds safe decompressed size limit.');
  }
  return text;
}

/**
 * Extracts readable plain text from an RTF document.
 */
export function stripRtf(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, ' ')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\{\\\*[^}]*\}/g, '')
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Unzips a .pptx file with JSZip (with zip-bomb bounds) and extracts ordered text from each slide XML.
 */
export async function extractPptxSlidesText(data: ArrayBuffer | Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(data);
  const allNames = Object.keys(zip.files);
  if (allNames.length > MAX_ZIP_ENTRIES) {
    throw new Error('Presentation archive contains too many entries.');
  }

  const slidePaths = allNames
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return numA - numB;
    })
    .slice(0, MAX_PPTX_SLIDES);

  const slideBlocks: string[] = [];
  let totalChars = 0;

  for (let i = 0; i < slidePaths.length; i++) {
    const xml = await readZipEntryTextBounded(zip.files[slidePaths[i]]);
    const paragraphs: string[] = [];
    const paraMatches = xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) ?? [];
    for (const para of paraMatches) {
      const textParts: string[] = [];
      const textMatches = para.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g);
      for (const m of textMatches) {
        if (m[1]) textParts.push(decodeXmlEntities(m[1]));
      }
      const line = textParts.join('').trim();
      if (line) paragraphs.push(line);
    }

    if (paragraphs.length > 0) {
      const block = `Slide ${i + 1}:\n${paragraphs.join('\n')}`;
      totalChars += block.length;
      slideBlocks.push(block);
      if (totalChars >= MAX_TOTAL_EXTRACTED_CHARS) break;
    }
  }

  return slideBlocks.join('\n\n').slice(0, MAX_TOTAL_EXTRACTED_CHARS).trim();
}

function columnLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      idx = idx * 26 + (code - 64);
    }
  }
  return Math.max(0, idx - 1);
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function parseXmlAttr(tag: string, attrName: string): string | undefined {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const match = tag.match(regex);
  return match ? decodeXmlEntities(match[1] ?? match[2] ?? '') : undefined;
}

function parseSharedStringsXml(xml: string): string[] {
  const strings: string[] = [];
  const siMatches = xml.match(/<si\b[\s\S]*?<\/si>/g) ?? [];
  for (const si of siMatches) {
    const parts: string[] = [];
    const tMatches = si.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g);
    for (const m of tMatches) {
      parts.push(decodeXmlEntities(m[1] ?? ''));
    }
    strings.push(parts.join(''));
  }
  return strings;
}

function parseWorksheetToCsv(xml: string, sharedStrings: readonly string[]): string {
  const rowMatches = xml.match(/<row\b[\s\S]*?<\/row>/g) ?? [];
  const csvLines: string[] = [];

  for (const rowXml of rowMatches) {
    const cells: string[] = [];
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let fallbackCol = 0;

    for (const match of rowXml.matchAll(cellRegex)) {
      const attrs = match[1] ?? '';
      const inner = match[2] ?? '';
      const ref = parseXmlAttr(attrs, 'r');
      const cellType = parseXmlAttr(attrs, 't') ?? '';

      let colIdx = fallbackCol;
      if (ref) {
        const colLetters = ref.match(/^([A-Z]+)/i)?.[1]?.toUpperCase();
        if (colLetters) colIdx = columnLettersToIndex(colLetters);
      }
      fallbackCol = colIdx + 1;

      if (colIdx > 200) continue; // Cap extreme sparse columns

      let value = '';
      if (cellType === 's') {
        const vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const idx = vMatch ? Number(vMatch[1].trim()) : -1;
        if (Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length) {
          value = sharedStrings[idx];
        }
      } else if (cellType === 'inlineStr') {
        const parts: string[] = [];
        for (const t of inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) {
          parts.push(decodeXmlEntities(t[1] ?? ''));
        }
        value = parts.join('');
      } else if (cellType === 'b') {
        const vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        value = vMatch && vMatch[1].trim() === '1' ? 'TRUE' : 'FALSE';
      } else {
        const vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        if (vMatch) {
          value = decodeXmlEntities(vMatch[1].trim());
        }
      }

      while (cells.length <= colIdx) cells.push('');
      cells[colIdx] = value;
    }

    // Trim trailing empty cells and skip completely empty rows
    while (cells.length > 0 && cells[cells.length - 1] === '') {
      cells.pop();
    }
    if (cells.length > 0) {
      csvLines.push(cells.map(escapeCsvCell).join(','));
    }
  }

  return csvLines.join('\n').trim();
}

function resolveSafeZipWorksheetPath(target: string): string | null {
  const cleaned = target.replace(/^\/+/, '').replace(/\\/g, '/');
  if (cleaned.includes('..')) return null;
  const full = cleaned.startsWith('xl/') ? cleaned : `xl/${cleaned}`;
  if (!/^xl\/worksheets\/[a-zA-Z0-9_-]+\.xml$/i.test(full)) {
    return null;
  }
  return full;
}

/**
 * Safely parses an .xlsx OpenXML workbook into labeled CSV text per sheet using JSZip,
 * avoiding vulnerable legacy spreadsheet dependencies and enforcing ZIP expansion bounds.
 */
async function extractXlsxText(data: ArrayBuffer | Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(data);
  const allNames = Object.keys(zip.files);
  if (allNames.length > MAX_ZIP_ENTRIES) {
    throw new Error('Spreadsheet archive contains too many entries.');
  }

  let sharedStrings: string[] = [];
  const sharedEntry = zip.files['xl/sharedStrings.xml'];
  if (sharedEntry) {
    const sharedXml = await readZipEntryTextBounded(sharedEntry);
    sharedStrings = parseSharedStringsXml(sharedXml);
  }

  // Map relationship IDs to safe worksheet paths
  const relTargets = new Map<string, string>();
  const relsEntry = zip.files['xl/_rels/workbook.xml.rels'];
  if (relsEntry) {
    const relsXml = await readZipEntryTextBounded(relsEntry);
    for (const m of relsXml.matchAll(/<Relationship\b([^>]*?)\/?\s*>/g)) {
      const id = parseXmlAttr(m[1], 'Id');
      const target = parseXmlAttr(m[1], 'Target');
      if (id && target) {
        const safePath = resolveSafeZipWorksheetPath(target);
        if (safePath) relTargets.set(id, safePath);
      }
    }
  }

  const orderedSheets: Array<{ name: string; path: string }> = [];
  const workbookEntry = zip.files['xl/workbook.xml'];
  if (workbookEntry) {
    const wbXml = await readZipEntryTextBounded(workbookEntry);
    for (const m of wbXml.matchAll(/<sheet\b([^>]*?)\/?\s*>/g)) {
      const sheetName = parseXmlAttr(m[1], 'name') || `Sheet${orderedSheets.length + 1}`;
      const relId = parseXmlAttr(m[1], 'r:id') || parseXmlAttr(m[1], 'id');
      const mappedPath = relId ? relTargets.get(relId) : undefined;
      if (mappedPath && zip.files[mappedPath]) {
        orderedSheets.push({ name: sheetName, path: mappedPath });
      }
    }
  }

  // Fallback to direct worksheet listing if workbook metadata was omitted
  if (orderedSheets.length === 0) {
    const sheetPaths = allNames
      .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n))
      .sort((a, b) => {
        const numA = Number(a.match(/sheet(\d+)\.xml/i)?.[1] ?? 0);
        const numB = Number(b.match(/sheet(\d+)\.xml/i)?.[1] ?? 0);
        return numA - numB;
      });
    sheetPaths.forEach((p, idx) => {
      orderedSheets.push({ name: `Sheet${idx + 1}`, path: p });
    });
  }

  const sheetBlocks: string[] = [];
  let totalChars = 0;

  for (const sheet of orderedSheets.slice(0, MAX_XLSX_SHEETS)) {
    const entry = zip.files[sheet.path];
    if (!entry) continue;
    const sheetXml = await readZipEntryTextBounded(entry);
    const csv = parseWorksheetToCsv(sheetXml, sharedStrings);
    if (csv) {
      const block = `Sheet: ${sheet.name}\n${csv}`;
      totalChars += block.length;
      sheetBlocks.push(block);
      if (totalChars >= MAX_TOTAL_EXTRACTED_CHARS) break;
    }
  }

  return sheetBlocks.join('\n\n').slice(0, MAX_TOTAL_EXTRACTED_CHARS).trim();
}

/**
 * Safely extracts readable text from legacy .xls spreadsheets (supports plain-text/TSV
 * exports and binary OLE2/BIFF8 string content without unsafe third-party parsers).
 */
function extractLegacyXlsText(bytes: Uint8Array): string {
  // Check if file is actually plain UTF-8 text/TSV/CSV saved with .xls extension
  let nonPrintable = 0;
  const probeLen = Math.min(bytes.length, 1024);
  for (let i = 0; i < probeLen; i++) {
    const b = bytes[i];
    if (b === 0 || (b < 9) || (b > 13 && b < 32)) {
      nonPrintable += 1;
    }
  }
  if (probeLen > 0 && nonPrintable / probeLen < 0.05) {
    return new TextDecoder('utf-8', { fatal: false })
      .decode(bytes)
      .slice(0, MAX_TOTAL_EXTRACTED_CHARS)
      .trim();
  }

  // Binary BIFF8 (.xls): extract readable ASCII runs cleanly
  const chunks: string[] = [];
  let current = '';
  for (let i = 0; i < bytes.length && chunks.length < 4000; i++) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 9) {
      current += String.fromCharCode(b);
    } else {
      const cleaned = current.trim();
      if (cleaned.length >= 2 && !/^(Root Entry|Workbook|SummaryInformation|DocumentSummaryInformation|Microsoft Excel)$/i.test(cleaned)) {
        chunks.push(cleaned);
      }
      current = '';
    }
  }
  if (current.trim().length >= 2) chunks.push(current.trim());
  return chunks.join('\n').slice(0, MAX_TOTAL_EXTRACTED_CHARS).trim();
}

/**
 * Converts an .xlsx or .xls workbook into labeled CSV/text safely in the browser.
 */
export async function extractSpreadsheetText(data: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  // ZIP signature ("PK\x03\x04") identifies modern .xlsx OpenXML workbooks
  const isZipArchive =
    bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

  if (isZipArchive) {
    return extractXlsxText(bytes);
  }
  return extractLegacyXlsText(bytes);
}

/**
 * Extracts raw text from a .docx document in the browser via mammoth.
 */
export async function extractDocxText(data: ArrayBuffer): Promise<string> {
  const result = await mammoth.extractRawText({ arrayBuffer: data });
  return (result.value ?? '').slice(0, MAX_TOTAL_EXTRACTED_CHARS).trim();
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export type ParseFileResult =
  | { ok: true; attachment: UploadedAttachment }
  | { ok: false; error: string };

/**
 * Validates and converts a browser File object into an UploadedAttachment ready for Gemini.
 */
export async function parseUploadedFile(file: File): Promise<ParseFileResult> {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: `"${file.name}" is ${formatFileSize(file.size)}, which exceeds the 15 MB per-file limit.`,
    };
  }

  const { category, resolvedMime } = classifyFile(file.name, file.type);
  if (category === 'unsupported') {
    return { ok: false, error: `${file.name}: ${UNSUPPORTED_FILE_MESSAGE}` };
  }

  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  try {
    if (category === 'image') {
      const buffer = await file.arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);
      const canBrowserPreview = resolvedMime !== 'image/heic';
      const candidatePreview = canBrowserPreview
        ? `data:${resolvedMime};base64,${base64}`
        : undefined;
      return {
        ok: true,
        attachment: {
          id,
          name: file.name,
          size: file.size,
          kind: 'image',
          mimeType: resolvedMime,
          data: base64,
          previewUrl:
            candidatePreview && isSafeImagePreviewUrl(candidatePreview)
              ? candidatePreview
              : undefined,
        },
      };
    }

    if (category === 'pdf') {
      const buffer = await file.arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);
      return {
        ok: true,
        attachment: {
          id,
          name: file.name,
          size: file.size,
          kind: 'pdf',
          mimeType: 'application/pdf',
          data: base64,
        },
      };
    }

    if (category === 'docx') {
      const buffer = await file.arrayBuffer();
      const text = await extractDocxText(buffer);
      if (!text) {
        return { ok: false, error: `"${file.name}" does not contain readable text.` };
      }
      return {
        ok: true,
        attachment: {
          id,
          name: file.name,
          size: file.size,
          kind: 'text',
          mimeType: 'text/plain',
          data: text,
        },
      };
    }

    if (category === 'spreadsheet') {
      const buffer = await file.arrayBuffer();
      const text = await extractSpreadsheetText(buffer);
      if (!text) {
        return { ok: false, error: `"${file.name}" has no readable spreadsheet data.` };
      }
      return {
        ok: true,
        attachment: {
          id,
          name: file.name,
          size: file.size,
          kind: 'text',
          mimeType: 'text/csv',
          data: text,
        },
      };
    }

    if (category === 'pptx') {
      const buffer = await file.arrayBuffer();
      const text = await extractPptxSlidesText(buffer);
      if (!text) {
        return { ok: false, error: `"${file.name}" has no readable slide text.` };
      }
      return {
        ok: true,
        attachment: {
          id,
          name: file.name,
          size: file.size,
          kind: 'text',
          mimeType: 'text/plain',
          data: text,
        },
      };
    }

    // Plain text / code / RTF
    let text = await file.text();
    if (getExtension(file.name) === 'rtf') {
      text = stripRtf(text);
    }
    text = text.slice(0, MAX_TOTAL_EXTRACTED_CHARS);
    if (!text.trim()) {
      return { ok: false, error: `"${file.name}" appears to be empty.` };
    }

    return {
      ok: true,
      attachment: {
        id,
        name: file.name,
        size: file.size,
        kind: 'text',
        mimeType: resolvedMime,
        data: text,
      },
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unable to read file.';
    return {
      ok: false,
      error: `Could not process "${file.name}": ${detail}`,
    };
  }
}
