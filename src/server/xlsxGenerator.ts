import zlib from 'node:zlib';
import type { BuddyQueueDatabase } from '../types/buddyQueue';

interface SheetInput {
  name: string;
  rows: Array<Array<string | number>>;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnLetter(colIndexZeroBased: number): string {
  let n = colIndexZeroBased + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildWorksheetXml(rows: Array<Array<string | number>>): string {
  const rowXml = rows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cells = row
        .map((cell, cIdx) => {
          const ref = `${columnLetter(cIdx)}${rNum}`;
          const styleAttr = rNum === 1 ? ' s="1"' : '';
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<c r="${ref}"${styleAttr}><v>${cell}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(String(cell ?? ''))}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cells}</row>`;
    })
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="20"/>' +
    `<sheetData>${rowXml}</sheetData>` +
    '</worksheet>'
  );
}

interface ZipEntry {
  name: string;
  data: Buffer;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Buffer(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Builds a valid ZIP archive using Node.js built-in zlib.deflateRawSync and portable CRC32.
 */
function buildZipBuffer(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed);
    const crc = crc32Buffer(uncompressed);

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // compression method: deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + name)
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0, 8); // flags
    central.writeUInt16LE(8, 10); // deflate
    central.writeUInt16LE(0, 12); // mod time
    central.writeUInt16LE(0x5421, 14); // mod date
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(uncompressed.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30); // extra len
    central.writeUInt16LE(0, 32); // comment len
    central.writeUInt16LE(0, 34); // disk start
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0, 38); // external attrs
    central.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(central, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export function generateBuddyQueueXlsx(db: BuddyQueueDatabase): Buffer {
  const sheets: SheetInput[] = [
    {
      name: 'SMT_MASTER',
      rows: [
        ['Employee_ID', 'SMT_Name', 'Photo_URL', 'Active_Status', 'Role', 'Specialty', 'WhatsApp_Number'],
        ...db.smtMaster.map((s) => [
          s.employeeId,
          s.smtName,
          s.photoUrl || '',
          s.activeStatus,
          s.role,
          s.specialty || '',
          s.whatsappNumber || '',
        ]),
      ],
    },
    {
      name: 'DAILY_QUEUE',
      rows: [
        ['Date', 'Queue_ID', 'Employee_ID', 'SMT_Name', 'Queue_Number', 'Queue_Status', 'Created_At', 'Updated_At'],
        ...db.dailyQueue.map((q) => [
          q.date,
          q.queueId,
          q.employeeId,
          q.smtName,
          q.queueNumber,
          q.queueStatus,
          q.createdAt,
          q.updatedAt,
        ]),
      ],
    },
    {
      name: 'BUDDY_SESSIONS',
      rows: [
        [
          'Session_ID',
          'Date',
          'Employee_ID',
          'SMT_Name',
          'Entrance',
          'Standby_Slot',
          'Start_Time',
          'End_Time',
          'Duration_Seconds',
          'Session_Status',
          'Transaction_Status',
          'Fpro_Count',
          'Comser_Value',
          'Pending_Value',
          'Pending_Reason',
        ],
        ...db.buddySessions.map((b) => [
          b.sessionId,
          b.date,
          b.employeeId,
          b.smtName,
          b.entrance,
          b.standbySlot,
          b.startTime,
          b.endTime ?? '',
          b.durationSeconds,
          b.sessionStatus,
          b.transactionStatus,
          b.fproCount ?? 0,
          b.comserValue ?? 0,
          b.pendingValue ?? 0,
          b.pendingReason ?? '',
        ]),
      ],
    },
    {
      name: 'TRANSACTIONS',
      rows: [
        [
          'Transaction_ID',
          'Session_ID',
          'Date',
          'Employee_ID',
          'SMT_Name',
          'Transaction_Value',
          'Transaction_Time',
          'Entrance',
          'Fpro_Count',
          'Comser_Value',
        ],
        ...db.transactions.map((t) => [
          t.transactionId,
          t.sessionId,
          t.date,
          t.employeeId,
          t.smtName,
          t.transactionValue,
          t.transactionTime,
          t.entrance,
          t.fproCount ?? 0,
          t.comserValue ?? 0,
        ]),
      ],
    },
    {
      name: 'DAILY_REPORT',
      rows: [
        [
          'Date',
          'Total_SMT',
          'Total_Buddy',
          'Successful_Transactions',
          'No_Transactions',
          'Unfinished_Sessions',
          'Total_Sales',
          'Average_Duration_Seconds',
          'Closing_Time',
          'Report_Status',
          'Total_Fpro',
          'Total_Comser',
          'Total_Pending_Value',
        ],
        ...db.dailyReports.map((r) => [
          r.date,
          r.totalSmt,
          r.totalBuddy,
          r.successfulTransactions,
          r.noTransactions,
          r.unfinishedSessions,
          r.totalSales,
          r.averageDurationSeconds,
          r.closingTime,
          r.reportStatus,
          r.totalFpro ?? 0,
          r.totalComser ?? 0,
          r.totalPendingValue ?? 0,
        ]),
      ],
    },
    {
      name: 'SYSTEM_SETTINGS',
      rows: [
        ['Setting_Key', 'Setting_Value'],
        ['store_name', db.settings.storeName],
        ['closing_time_wib', db.settings.closingTimeWib],
        ['next_dispatch_index', String(db.settings.nextDispatchIndex)],
        ['system_status', db.settings.systemStatus],
        ['report_status', db.settings.reportStatus],
        ['operational_date', db.settings.operationalDate],
        ['last_closing_timestamp', db.settings.lastClosingTimestamp ?? ''],
      ],
    },
    {
      name: 'AUDIT_LOG',
      rows: [
        ['Timestamp', 'User', 'Action', 'Previous_Value', 'New_Value'],
        ...db.auditLog.slice(0, 200).map((a) => [a.timestamp, a.user, a.action, a.previousValue, a.newValue]),
      ],
    },
  ];

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheets
      .map(
        (_s, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join('') +
    '</Types>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets>' +
    sheets
      .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('') +
    '</sheets>' +
    '</workbook>';

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheets
      .map(
        (_s, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join('') +
    `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';

  // Minimal styles.xml: xf 0 = default, xf 1 = dark pine header (#233A2B) with cream bold text (#EADBBF)
  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2">' +
    '<font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FFEADBBF"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="3">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF233A2B"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '</cellXfs>' +
    '</styleSheet>';

  const zipEntries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRels, 'utf8') },
    { name: 'xl/workbook.xml', data: Buffer.from(workbookXml, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(workbookRels, 'utf8') },
    { name: 'xl/styles.xml', data: Buffer.from(stylesXml, 'utf8') },
    ...sheets.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: Buffer.from(buildWorksheetXml(s.rows), 'utf8'),
    })),
  ];

  return buildZipBuffer(zipEntries);
}
