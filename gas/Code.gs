/**
 * BUDDY QUEUE — SMART RETAIL SERVICE MANAGEMENT
 * Store: Informa Cilegon Center Mall
 * Timezone: Asia/Jakarta (WIB)
 *
 * Cara Setup Cepat (Google Sheets + Apps Script):
 * 1. Buka Google Sheets baru (https://sheets.new) atau import file BUDDY_QUEUE_Informa_Cilegon.xlsx.
 * 2. Klik Extensions -> Apps Script -> ganti isi Code.gs dengan seluruh file ini.
 * 3. Jalankan fungsi `setupSpreadsheet` satu kali (atau reload Spreadsheet -> menu BUDDY QUEUE -> Inisialisasi 7 Sheet).
 * 4. Buka Project Settings -> Script Properties -> tambahkan:
 *      - GAS_SHARED_SECRET : secret acak yang sama dengan env GAS_SHARED_SECRET di Vercel/server
 * 5. Klik Deploy -> New deployment -> Web app:
 *      - Execute as : Me
 *      - Who has access : Anyone
 * 6. Salin URL Web App (`https://script.google.com/macros/s/.../exec`) ke env `GAS_WEBAPP_URL` di Vercel.
 */

var TIMEZONE = 'Asia/Jakarta';
var ROTATION_ORDER = ['L1-A', 'L1-B', 'L2-A'];

var SHEETS_SCHEMA = {
  SMT_MASTER: ['Employee_ID', 'SMT_Name', 'Photo_URL', 'Active_Status', 'Role', 'Specialty'],
  DAILY_QUEUE: ['Date', 'Queue_ID', 'Employee_ID', 'SMT_Name', 'Queue_Number', 'Queue_Status', 'Created_At', 'Updated_At'],
  BUDDY_SESSIONS: ['Session_ID', 'Date', 'Employee_ID', 'SMT_Name', 'Entrance', 'Standby_Slot', 'Start_Time', 'End_Time', 'Duration_Seconds', 'Session_Status', 'Transaction_Status'],
  TRANSACTIONS: ['Transaction_ID', 'Session_ID', 'Date', 'Employee_ID', 'SMT_Name', 'Transaction_Value', 'Transaction_Time', 'Entrance'],
  DAILY_REPORT: ['Date', 'Total_SMT', 'Total_Buddy', 'Successful_Transactions', 'No_Transactions', 'Unfinished_Sessions', 'Total_Sales', 'Average_Duration_Seconds', 'Closing_Time', 'Report_Status'],
  SYSTEM_SETTINGS: ['Setting_Key', 'Setting_Value'],
  AUDIT_LOG: ['Timestamp', 'User', 'Action', 'Previous_Value', 'New_Value'],
};

var DEFAULT_SMT_ROWS = [
  ['SMT-101', 'Rizky Pratama', '', 'ACTIVE', 'LEAD_SMT', 'Living & Sofa Specialist'],
  ['SMT-102', 'Nadia Kusuma', '', 'ACTIVE', 'SENIOR_SMT', 'Dining & Kitchen Design'],
  ['SMT-103', 'Fajar Ramadhan', '', 'ACTIVE', 'SMT', 'Mattress & Bedroom'],
  ['SMT-104', 'Siti Rahmawati', '', 'ACTIVE', 'SMT', 'Ashley & Nordia Collection'],
  ['SMT-105', 'Bagas Saputra', '', 'ACTIVE', 'SMT', 'Home Office & Shelving'],
  ['SMT-106', 'Dewi Lestari', '', 'ACTIVE', 'SENIOR_SMT', 'Lighting & Decor Styling'],
  ['SMT-107', 'Andika Wijaya', '', 'ACTIVE', 'SMT', 'Commercial & Custom Sets'],
  ['SMT-108', 'Putri Maharani', '', 'ACTIVE', 'SMT', 'Living & Recliner Sets'],
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('BUDDY QUEUE')
    .addItem('1. Inisialisasi 7 Sheet & Data Awal', 'setupSpreadsheet')
    .addItem('2. Cek Waktu WIB & Struktur Sheet', 'checkSpreadsheetHealth')
    .addToUi();
}

function setupSpreadsheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TIMEZONE);
  ensureSheetsInitialized_(ss);

  var wib = getWibNow_();
  var smtSheet = ss.getSheetByName('SMT_MASTER');
  if (smtSheet.getLastRow() <= 1) {
    smtSheet.getRange(2, 1, DEFAULT_SMT_ROWS.length, DEFAULT_SMT_ROWS[0].length).setValues(DEFAULT_SMT_ROWS);
  }

  var settingsSheet = ss.getSheetByName('SYSTEM_SETTINGS');
  var settingsFirstCell = settingsSheet.getLastRow() > 0 ? String(settingsSheet.getRange(1, 1).getValue()) : '';
  if (settingsSheet.getLastRow() === 0 || settingsFirstCell.indexOf('Setting_Key') === -1) {
    settingsSheet.clearContents();
    settingsSheet.getRange(1, 1, 1, 2).setValues([SHEETS_SCHEMA.SYSTEM_SETTINGS]);
    var sHeader = settingsSheet.getRange(1, 1, 1, 2);
    sHeader.setBackground('#233A2B');
    sHeader.setFontColor('#EADBBF');
    sHeader.setFontWeight('bold');
    settingsSheet.setFrozenRows(1);
  }
  if (settingsSheet.getLastRow() <= 1) {
    var defaultSettings = [
      ['store_name', 'Informa Cilegon Center Mall'],
      ['closing_time_wib', '22:10'],
      ['next_dispatch_index', '0'],
      ['system_status', 'OPEN'],
      ['report_status', 'IN_PROGRESS'],
      ['operational_date', wib.date],
      ['last_closing_timestamp', ''],
      ['store_latitude', '-6.0246'],
      ['store_longitude', '106.0699'],
      ['checkin_radius_meters', '200'],
    ];
    settingsSheet.getRange(2, 1, defaultSettings.length, 2).setValues(defaultSettings);
  }

  var queueSheet = ss.getSheetByName('DAILY_QUEUE');
  if (queueSheet.getLastRow() <= 1) {
    var queueRows = DEFAULT_SMT_ROWS.map(function (r, idx) {
      var qid = 'Q-' + wib.date + '-' + ('000' + (idx + 1)).slice(-3);
      return [wib.date, qid, r[0], r[1], idx + 1, 'WAITING', wib.isoWib, wib.isoWib];
    });
    queueSheet.getRange(2, 1, queueRows.length, queueRows[0].length).setValues(queueRows);
  }

  // Hapus sheet bawaan "Sheet1" / "Lembar1" jika tidak dibutuhkan dan sheet target sudah ada
  ['Sheet1', 'Lembar1'].forEach(function (defaultName) {
    var dummy = ss.getSheetByName(defaultName);
    if (dummy && ss.getSheets().length > 1) {
      ss.deleteSheet(dummy);
    }
  });

  return { ok: true, initializedAt: wib.isoWib, sheets: Object.keys(SHEETS_SCHEMA) };
}

function checkSpreadsheetHealth() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheetsInitialized_(ss);
  var wib = getWibNow_();
  SpreadsheetApp.getUi().alert(
    'BUDDY QUEUE Siap!\n\nWaktu Server WIB: ' + wib.isoWib + '\nJumlah Worksheet: ' + Object.keys(SHEETS_SCHEMA).length
  );
}

function ensureSheetsInitialized_(ss) {
  Object.keys(SHEETS_SCHEMA).forEach(function (name) {
    var headers = SHEETS_SCHEMA[name];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    }
    var firstCell = sheet.getLastRow() > 0 ? String(sheet.getRange(1, 1).getValue()).trim() : '';
    var expectedFirst = headers[0];
    var isCorruptedSettingsHeader =
      name === 'SYSTEM_SETTINGS' && firstCell !== '' && firstCell !== expectedFirst;
    if (sheet.getLastRow() === 0 || isCorruptedSettingsHeader) {
      if (isCorruptedSettingsHeader) {
        sheet.insertRowBefore(1);
      }
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      var headerRange = sheet.getRange(1, 1, 1, headers.length);
      headerRange.setBackground('#233A2B');
      headerRange.setFontColor('#EADBBF');
      headerRange.setFontWeight('bold');
      sheet.setFrozenRows(1);
      sheet.autoResizeColumns(1, headers.length);
    }
  });
}

function getWibNow_() {
  var now = new Date();
  var date = Utilities.formatDate(now, TIMEZONE, 'yyyy-MM-dd');
  var time = Utilities.formatDate(now, TIMEZONE, 'HH:mm:ss');
  var hours = Number(Utilities.formatDate(now, TIMEZONE, 'HH'));
  var minutes = Number(Utilities.formatDate(now, TIMEZONE, 'mm'));
  return {
    date: date,
    time: time,
    minutesOfDay: hours * 60 + minutes,
    isoWib: date + 'T' + time + '+07:00',
  };
}

function setSetting_(sheet, key, value) {
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === key) {
      sheet.getRange(i + 1, 2).setValue(String(value));
      return;
    }
  }
  sheet.appendRow([key, String(value)]);
}

function doGet(e) {
  var wib = getWibNow_();
  return jsonResponse_({
    ok: true,
    service: 'BUDDY QUEUE Google Apps Script LockService',
    store: 'Informa Cilegon Center Mall',
    timezone: TIMEZONE,
    wib: wib,
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
  } catch (err) {
    return jsonResponse_({
      ok: false,
      code: 'LOCK_TIMEOUT',
      error: 'Server sibuk (LockService timeout). Silakan coba lagi.',
    });
  }

  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);
    var expectedSecret = PropertiesService.getScriptProperties().getProperty('GAS_SHARED_SECRET') || '';
    if (expectedSecret && payload.secret !== expectedSecret) {
      return jsonResponse_({ ok: false, code: 'UNAUTHORIZED', error: 'Invalid GAS shared secret' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureSheetsInitialized_(ss);

    if (payload.action === 'PING') {
      return jsonResponse_({ ok: true, wib: getWibNow_(), spreadsheetUrl: ss.getUrl() });
    }

    if (payload.action === 'INIT_SHEETS') {
      var initRes = setupSpreadsheet();
      return jsonResponse_(initRes);
    }

    if (payload.action === 'READ_SMT_MASTER') {
      var smtSheet = ss.getSheetByName('SMT_MASTER');
      var lastRow = smtSheet.getLastRow();
      var values = lastRow > 0 ? smtSheet.getRange(1, 1, lastRow, 6).getValues() : [];
      var rows = values.map(function (r) {
        return [
          String(r[0] || '').trim(),
          String(r[1] || '').trim(),
          String(r[2] || '').trim(),
          String(r[3] || '').trim(),
          String(r[4] || '').trim(),
          String(r[5] || '').trim(),
        ];
      });
      return jsonResponse_({ ok: true, rows: rows, spreadsheetUrl: ss.getUrl(), syncedAt: getWibNow_().isoWib });
    }

    if (payload.action === 'READ_ALL') {
      var allData = {};
      Object.keys(SHEETS_SCHEMA).forEach(function (name) {
        var sh = ss.getSheetByName(name);
        if (!sh || sh.getLastRow() === 0) {
          allData[name] = [];
          return;
        }
        var width = SHEETS_SCHEMA[name].length;
        var vals = sh.getRange(1, 1, sh.getLastRow(), Math.max(width, sh.getLastColumn())).getValues();
        allData[name] = vals.map(function (row) {
          return row.slice(0, width).map(function (cell) {
            return cell instanceof Date
              ? Utilities.formatDate(cell, TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss+07:00")
              : String(cell === null || cell === undefined ? '' : cell).trim();
          });
        });
      });
      return jsonResponse_({ ok: true, data: allData, spreadsheetUrl: ss.getUrl(), syncedAt: getWibNow_().isoWib });
    }

    if (payload.action === 'SYNC_SNAPSHOT') {
      syncSnapshotToSheets_(ss, payload.db);
      return jsonResponse_({ ok: true, syncedAt: getWibNow_().isoWib });
    }

    return jsonResponse_({
      ok: false,
      code: 'UNKNOWN_ACTION',
      error: 'Unsupported action: ' + payload.action,
    });
  } catch (error) {
    return jsonResponse_({ ok: false, code: 'GAS_ERROR', error: String(error) });
  } finally {
    lock.releaseLock();
  }
}

function syncSnapshotToSheets_(ss, db) {
  if (!db) return;

  overwriteSheetRows_(
    ss.getSheetByName('SYSTEM_SETTINGS'),
    SHEETS_SCHEMA.SYSTEM_SETTINGS,
    [
      ['store_name', db.settings.storeName],
      ['closing_time_wib', db.settings.closingTimeWib],
      ['next_dispatch_index', String(db.settings.nextDispatchIndex)],
      ['system_status', db.settings.systemStatus],
      ['report_status', db.settings.reportStatus],
      ['operational_date', db.settings.operationalDate],
      ['last_closing_timestamp', db.settings.lastClosingTimestamp || ''],
      ['store_latitude', String(db.settings.storeLatitude !== undefined ? db.settings.storeLatitude : -6.0246)],
      ['store_longitude', String(db.settings.storeLongitude !== undefined ? db.settings.storeLongitude : 106.0699)],
      ['checkin_radius_meters', String(db.settings.checkInRadiusMeters !== undefined ? db.settings.checkInRadiusMeters : 200)],
    ]
  );

  overwriteSheetRows_(
    ss.getSheetByName('SMT_MASTER'),
    SHEETS_SCHEMA.SMT_MASTER,
    (db.smtMaster || []).map(function (s) {
      return [s.employeeId, s.smtName, s.photoUrl || '', s.activeStatus, s.role, s.specialty || ''];
    })
  );

  overwriteSheetRows_(
    ss.getSheetByName('DAILY_QUEUE'),
    SHEETS_SCHEMA.DAILY_QUEUE,
    (db.dailyQueue || []).map(function (q) {
      return [q.date, q.queueId, q.employeeId, q.smtName, q.queueNumber, q.queueStatus, q.createdAt, q.updatedAt];
    })
  );

  overwriteSheetRows_(
    ss.getSheetByName('BUDDY_SESSIONS'),
    SHEETS_SCHEMA.BUDDY_SESSIONS,
    (db.buddySessions || []).map(function (b) {
      return [
        b.sessionId,
        b.date,
        b.employeeId,
        b.smtName,
        b.entrance,
        b.standbySlot,
        b.startTime,
        b.endTime || '',
        b.durationSeconds,
        b.sessionStatus,
        b.transactionStatus,
      ];
    })
  );

  overwriteSheetRows_(
    ss.getSheetByName('TRANSACTIONS'),
    SHEETS_SCHEMA.TRANSACTIONS,
    (db.transactions || []).map(function (t) {
      return [
        t.transactionId,
        t.sessionId,
        t.date,
        t.employeeId,
        t.smtName,
        t.transactionValue,
        t.transactionTime,
        t.entrance,
      ];
    })
  );

  overwriteSheetRows_(
    ss.getSheetByName('DAILY_REPORT'),
    SHEETS_SCHEMA.DAILY_REPORT,
    (db.dailyReports || []).map(function (r) {
      return [
        r.date,
        r.totalSmt,
        r.totalBuddy,
        r.successfulTransactions,
        r.noTransactions,
        r.unfinishedSessions || 0,
        r.totalSales,
        r.averageDurationSeconds,
        r.closingTime,
        r.reportStatus || 'FINALIZED',
      ];
    })
  );

  overwriteSheetRows_(
    ss.getSheetByName('AUDIT_LOG'),
    SHEETS_SCHEMA.AUDIT_LOG,
    (db.auditLog || []).slice(0, 200).map(function (a) {
      return [a.timestamp, a.user, a.action, a.previousValue, a.newValue];
    })
  );
}

function overwriteSheetRows_(sheet, headers, rows) {
  sheet.clearContents();
  var allRows = [headers].concat(rows);
  if (allRows.length > 0) {
    sheet.getRange(1, 1, allRows.length, headers.length).setValues(allRows);
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setBackground('#233A2B');
    headerRange.setFontColor('#EADBBF');
    headerRange.setFontWeight('bold');
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
