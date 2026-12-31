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
  SMT_MASTER: ['Employee_ID', 'SMT_Name', 'Photo_URL', 'Active_Status', 'Role', 'Specialty', 'WhatsApp_Number'],
  DAILY_QUEUE: ['Date', 'Queue_ID', 'Employee_ID', 'SMT_Name', 'Queue_Number', 'Queue_Status', 'Created_At', 'Updated_At'],
  BUDDY_SESSIONS: [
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
  TRANSACTIONS: [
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
  DAILY_REPORT: [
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
  SYSTEM_SETTINGS: ['Setting_Key', 'Setting_Value'],
  AUDIT_LOG: ['Timestamp', 'User', 'Action', 'Previous_Value', 'New_Value'],
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('BUDDY QUEUE')
    .addItem('1. Inisialisasi 7 Sheet & Header', 'setupSpreadsheet')
    .addItem('2. Cek Waktu WIB & Struktur Sheet', 'checkSpreadsheetHealth')
    .addToUi();
}

function setupSpreadsheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TIMEZONE);
  ensureSheetsInitialized_(ss);

  var wib = getWibNow_();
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
      ['checkin_radius_meters', '500'],
    ];
    var sRange = settingsSheet.getRange(2, 1, defaultSettings.length, 2);
    sRange.setNumberFormat('@');
    sRange.setValues(defaultSettings);
  }

  // SMT_MASTER diisi dengan data SMT asli toko Anda (tanpa akun dummy).
  // DAILY_QUEUE dibiarkan kosong saat setup awal agar terisi otomatis saat SMT login + absen GPS.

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
      var values = lastRow > 0 ? smtSheet.getRange(1, 1, lastRow, Math.max(7, smtSheet.getLastColumn())).getDisplayValues() : [];
      var rows = values.map(function (r) {
        return [
          String(r[0] || '').trim(),
          String(r[1] || '').trim(),
          String(r[2] || '').trim(),
          String(r[3] || '').trim(),
          String(r[4] || '').trim(),
          String(r[5] || '').trim(),
          String(r[6] || '').trim(),
        ];
      });
      return jsonResponse_({ ok: true, rows: rows, spreadsheetUrl: ss.getUrl(), syncedAt: getWibNow_().isoWib });
    }

    if (payload.action === 'UPDATE_SMT_WA') {
      var targetId = String(payload.employeeId || '').trim().toUpperCase();
      var targetWa = String(payload.whatsappNumber || '').trim();
      var waSheet = ss.getSheetByName('SMT_MASTER');
      if (!targetId || !waSheet) {
        return jsonResponse_({ ok: false, error: 'Employee ID atau sheet SMT_MASTER tidak valid.' });
      }
      var waLastRow = waSheet.getLastRow();
      var waIds = waLastRow > 1 ? waSheet.getRange(2, 1, waLastRow - 1, 1).getDisplayValues() : [];
      for (var wIdx = 0; wIdx < waIds.length; wIdx++) {
        if (String(waIds[wIdx][0] || '').trim().toUpperCase() === targetId) {
          var cell = waSheet.getRange(wIdx + 2, 7);
          cell.setNumberFormat('@');
          cell.setValue(targetWa);
          return jsonResponse_({ ok: true, employeeId: targetId, row: wIdx + 2, whatsappNumber: targetWa });
        }
      }
      return jsonResponse_({ ok: false, error: 'Employee ID tidak ditemukan di SMT_MASTER.' });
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
        var useDisplay = name === 'SMT_MASTER' || name === 'SYSTEM_SETTINGS';
        var range = sh.getRange(1, 1, sh.getLastRow(), Math.max(width, sh.getLastColumn()));
        var vals = useDisplay ? range.getDisplayValues() : range.getValues();
        var dateColIdx = name === 'DAILY_QUEUE' || name === 'DAILY_REPORT'
          ? 0
          : name === 'BUDDY_SESSIONS'
            ? 1
            : name === 'TRANSACTIONS'
              ? 2
              : -1;
        allData[name] = vals.map(function (row, rowIdx) {
          return row.slice(0, width).map(function (cell, colIdx) {
            if (cell instanceof Date) {
              var fmt = rowIdx > 0 && colIdx === dateColIdx ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss+07:00";
              return Utilities.formatDate(cell, TIMEZONE, fmt);
            }
            return String(cell === null || cell === undefined ? '' : cell).trim();
          });
        });
      });
      // Read-only reference tabs: REMINDER_AKUN (A-B) & SMT_SALES (A-T)
      ['REMINDER_AKUN', 'SMT_SALES'].forEach(function (refName) {
        var refSh = ss.getSheetByName(refName);
        if (!refSh || refSh.getLastRow() === 0) {
          allData[refName] = [];
          return;
        }
        var refCols = refName === 'SMT_SALES' ? 20 : 2;
        var refVals = refSh.getRange(1, 1, refSh.getLastRow(), Math.max(refCols, refSh.getLastColumn())).getDisplayValues();
        allData[refName] = refVals.map(function (row) {
          return row.slice(0, refCols).map(function (cell) {
            return String(cell === null || cell === undefined ? '' : cell).trim();
          });
        });
      });
      return jsonResponse_({ ok: true, data: allData, spreadsheetUrl: ss.getUrl(), syncedAt: getWibNow_().isoWib });
    }

    if (payload.action === 'SEND_WA') {
      var waEndpoint = PropertiesService.getScriptProperties().getProperty('WA_GATEWAY_URL') || '';
      var fonnteToken = PropertiesService.getScriptProperties().getProperty('FONNTE_TOKEN') || '';
      if (fonnteToken) {
        var fRes = UrlFetchApp.fetch('https://api.fonnte.com/send', {
          method: 'post',
          headers: { Authorization: fonnteToken },
          payload: { target: String(payload.to || ''), message: String(payload.message || ''), countryCode: '62' },
          muteHttpExceptions: true,
        });
        return jsonResponse_({ ok: fRes.getResponseCode() >= 200 && fRes.getResponseCode() < 300, response: fRes.getContentText() });
      }
      if (waEndpoint) {
        var wRes = UrlFetchApp.fetch(waEndpoint, {
          method: 'post',
          contentType: 'application/json',
          payload: JSON.stringify({ from: payload.from || '', to: payload.to || '', message: payload.message || '', type: payload.type || 'NEXT_QUEUE' }),
          muteHttpExceptions: true,
        });
        return jsonResponse_({ ok: wRes.getResponseCode() >= 200 && wRes.getResponseCode() < 300, response: wRes.getContentText() });
      }
      return jsonResponse_({ ok: false, error: 'FONNTE_TOKEN / WA_GATEWAY_URL belum disetel di Script Properties.' });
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
      ['checkin_radius_meters', String(db.settings.checkInRadiusMeters !== undefined ? db.settings.checkInRadiusMeters : 500)],
    ]
  );

  overwriteSheetRows_(
    ss.getSheetByName('SMT_MASTER'),
    SHEETS_SCHEMA.SMT_MASTER,
    (db.smtMaster || []).map(function (s) {
      return [s.employeeId, s.smtName, s.photoUrl || '', s.activeStatus, s.role, s.specialty || '', s.whatsappNumber || ''];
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
        b.fproCount || 0,
        b.comserValue || 0,
        b.pendingValue || 0,
        b.pendingReason || '',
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
        t.fproCount || 0,
        t.comserValue || 0,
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
        r.totalFpro || 0,
        r.totalComser || 0,
        r.totalPendingValue || 0,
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
    var fullRange = sheet.getRange(1, 1, allRows.length, headers.length);
    var name = sheet.getName();
    if (name === 'SYSTEM_SETTINGS' || name === 'SMT_MASTER') {
      // Force plain text '@' so Indonesian-locale Sheets never mangles coordinates or WA numbers
      fullRange.setNumberFormat('@');
    } else if (name === 'DAILY_QUEUE' || name === 'DAILY_REPORT') {
      sheet.getRange(1, 1, allRows.length, 1).setNumberFormat('@');
    } else if (name === 'BUDDY_SESSIONS') {
      sheet.getRange(1, 2, allRows.length, 1).setNumberFormat('@');
    } else if (name === 'TRANSACTIONS') {
      sheet.getRange(1, 3, allRows.length, 1).setNumberFormat('@');
    }
    fullRange.setValues(allRows);
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setBackground('#233A2B');
    headerRange.setFontColor('#EADBBF');
    headerRange.setFontWeight('bold');
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
