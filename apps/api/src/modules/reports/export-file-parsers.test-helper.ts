import { inflateRawSync } from 'node:zlib';

export interface ParsedXlsxCell {
  ref: string;
  colIndex: number;
  type: string | null;
  value: string;
}

export interface ParsedXlsxWorkbook {
  entryNames: string[];
  sheetNames: string[];
  rows: ParsedXlsxCell[][];
}

/**
 * RFC 4180 CSV parser handling UTF-8 BOM, quoted fields, doubled quotes,
 * embedded commas, and embedded CR/LF newlines.
 */
export function parseCsvRfc4180(buffer: Buffer): string[][] {
  let text = buffer.toString('utf8');
  if (text.startsWith('\uFEFF')) {
    text = text.slice(1);
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error('Malformed CSV: unterminated quoted field');
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function unzipEntries(buffer: Buffer): Map<string, Buffer> {
  // Locate End of Central Directory signature (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid XLSX/ZIP buffer: EOCD record not found');
  }

  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  const cdCount = buffer.readUInt16LE(eocdOffset + 10);
  const entries = new Map<string, Buffer>();

  let offset = cdOffset;
  for (let idx = 0; idx < cdCount; idx += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error(`Invalid ZIP central directory signature at ${offset}`);
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawData = buffer.subarray(dataStart, dataStart + compressedSize);

    let data: Buffer;
    if (method === 0) {
      data = rawData;
    } else if (method === 8) {
      data = inflateRawSync(rawData);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${name}`);
    }
    entries.set(name, data);
    offset += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

function colRefToIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A';
  let idx = 0;
  for (const ch of letters) {
    idx = idx * 26 + (ch.charCodeAt(0) - 64);
  }
  return idx - 1;
}

/**
 * Pure Node.js OOXML (.xlsx) workbook reader (zero external dependencies).
 * Extracts worksheet names, rows, exact cell types, and decoded cell text.
 */
export function parseXlsxWorkbook(buffer: Buffer): ParsedXlsxWorkbook {
  const entries = unzipEntries(buffer);
  const workbookXml = entries.get('xl/workbook.xml')?.toString('utf8');
  if (!workbookXml) {
    throw new Error('Invalid XLSX: missing xl/workbook.xml');
  }

  const sheetNames: string[] = [];
  for (const match of workbookXml.matchAll(/<sheet\b[^>]*\bname="([^"]*)"[^>]*>/g)) {
    sheetNames.push(decodeXmlEntities(match[1] ?? ''));
  }

  const sharedStrings: string[] = [];
  const sharedStringsXml = entries.get('xl/sharedStrings.xml')?.toString('utf8');
  if (sharedStringsXml) {
    for (const siMatch of sharedStringsXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      const inner = siMatch[1] ?? '';
      let text = '';
      for (const tMatch of inner.matchAll(/<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g)) {
        text += decodeXmlEntities(tMatch[1] ?? '');
      }
      sharedStrings.push(text);
    }
  }

  const sheetXml = entries.get('xl/worksheets/sheet1.xml')?.toString('utf8');
  if (!sheetXml) {
    throw new Error('Invalid XLSX: missing xl/worksheets/sheet1.xml');
  }

  const rows: ParsedXlsxCell[][] = [];
  for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const rowInner = rowMatch[1] ?? '';
    const cells: ParsedXlsxCell[] = [];
    for (const cellMatch of rowInner.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cellMatch[1] ?? '';
      const body = cellMatch[2] ?? '';
      const ref = /\br="([^"]+)"/.exec(attrs)?.[1] ?? '';
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? null;

      let value = '';
      if (type === 's') {
        const idx = Number(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '0');
        value = sharedStrings[idx] ?? '';
      } else if (type === 'inlineStr') {
        const parts: string[] = [];
        for (const tMatch of body.matchAll(/<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g)) {
          parts.push(decodeXmlEntities(tMatch[1] ?? ''));
        }
        value = parts.join('');
      } else if (type === 'str' || type === null || type === 'n' || type === 'b') {
        const vRaw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '';
        value = decodeXmlEntities(vRaw);
      }

      cells.push({
        ref,
        colIndex: colRefToIndex(ref),
        type,
        value,
      });
    }
    rows.push(cells);
  }

  return {
    entryNames: Array.from(entries.keys()),
    sheetNames,
    rows,
  };
}
