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
      ['checkin_radius_meters', '1000'],
      ['state_version', '1'],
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
    lock.waitLock(25000);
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

    if (payload.action === 'REGISTER_QUEUE_ENTRY') {
      var entry = payload.entry || {};
      var regDate = normalizeDateStr_(entry.date) || getWibNow_().date;
      var regEmpId = String(entry.employeeId || '').trim().toUpperCase();
      var regName = String(entry.smtName || regEmpId).trim();
      var nowWib = getWibNow_().isoWib;
      if (!regEmpId) {
        return jsonResponse_({ ok: false, error: 'Employee ID wajib diisi.' });
      }
      var regSheet = ss.getSheetByName('DAILY_QUEUE');
      var regRows = readExistingDataRows_(regSheet, SHEETS_SCHEMA.DAILY_QUEUE.length, 0);
      var regMap = {};
      var maxSeqForDay = 0;
      regRows.forEach(function (r) {
        var d = normalizeDateStr_(r[0]);
        var eid = String(r[2] || '').trim().toUpperCase();
        if (!d || !eid) return;
        var qNum = Math.round(Number(String(r[4] || '').replace(/[^\d]/g, ''))) || 1;
        if (d === regDate && qNum > maxSeqForDay) maxSeqForDay = qNum;
        regMap[d + '::' + eid] = [
          d,
          String(r[1] || ('Q-' + d + '-' + eid)).trim(),
          eid,
          String(r[3] || eid).trim(),
          qNum,
          String(r[5] || 'WAITING').trim().toUpperCase(),
          String(r[6] || nowWib).trim(),
          String(r[7] || nowWib).trim(),
        ];
      });
      var regKey = regDate + '::' + regEmpId;
      var alreadyExists = Boolean(regMap[regKey] && regMap[regKey][5] !== 'OFFLINE');
      if (!alreadyExists) {
        var assignedSeq = maxSeqForDay + 1;
        regMap[regKey] = [
          regDate,
          'Q-' + regDate + '-' + regEmpId,
          regEmpId,
          regName,
          assignedSeq,
          'WAITING',
          String(entry.createdAt || nowWib).trim(),
          String(entry.updatedAt || nowWib).trim(),
        ];
      }
      var outRegRows = Object.keys(regMap).map(function (k) { return regMap[k]; });
      outRegRows.sort(function (a, b) {
        if (a[0] !== b[0]) return a[0] < b[0] ? 1 : -1;
        if (a[4] !== b[4]) return a[4] - b[4];
        return parseTsWibMs_(a[6]) - parseTsWibMs_(b[6]);
      });
      overwriteSheetRows_(regSheet, SHEETS_SCHEMA.DAILY_QUEUE, outRegRows);
      var regSettings = ss.getSheetByName('SYSTEM_SETTINGS');
      var curVer = Number(getSettingValue_(regSettings, 'state_version') || '1') || 1;
      var nextVer = alreadyExists ? curVer : curVer + 1;
      if (!alreadyExists) {
        setSetting_(regSettings, 'state_version', String(nextVer));
      }
      return jsonResponse_({
        ok: true,
        alreadyQueued: alreadyExists,
        entry: regMap[regKey],
        dailyQueue: outRegRows.filter(function (r) { return r[0] === regDate; }),
        stateVersion: nextVer,
        syncedAt: nowWib,
      });
    }

    if (payload.action === 'SYNC_SNAPSHOT') {
      var syncMeta = syncSnapshotToSheets_(ss, payload.db, {
        allowQueueDelete: payload.allowQueueDelete === true,
      });
      return jsonResponse_({
        ok: true,
        syncedAt: getWibNow_().isoWib,
        stateVersion: syncMeta.stateVersion,
        dailyQueueCount: syncMeta.dailyQueueCount,
      });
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

function normalizeDateStr_(raw) {
  if (raw instanceof Date) {
    return Utilities.formatDate(raw, TIMEZONE, 'yyyy-MM-dd');
  }
  var s = String(raw === null || raw === undefined ? '' : raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) {
    if (/\+07:?00$/i.test(s)) return s.slice(0, 10);
    var parsedIso = new Date(s);
    if (!isNaN(parsedIso.getTime())) {
      return Utilities.formatDate(parsedIso, TIMEZONE, 'yyyy-MM-dd');
    }
    return s.slice(0, 10);
  }
  var ymd = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (ymd) {
    return ymd[1] + '-' + ('0' + ymd[2]).slice(-2) + '-' + ('0' + ymd[3]).slice(-2);
  }
  var dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);
  if (dmy) {
    var a = Number(dmy[1]);
    var b = Number(dmy[2]);
    var day = a > 12 && b <= 12 ? a : (b > 12 && a <= 12 ? b : a);
    var month = a > 12 && b <= 12 ? b : (b > 12 && a <= 12 ? a : b);
    return dmy[3] + '-' + ('0' + month).slice(-2) + '-' + ('0' + day).slice(-2);
  }
  return s;
}

function parseTsWibMs_(raw) {
  var s = String(raw === null || raw === undefined ? '' : raw).trim();
  if (!s) return 0;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    var p = Date.parse(s);
    return isNaN(p) ? 0 : p;
  }
  var m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/);
  if (m) {
    var pw = Date.parse(m[1] + 'T' + m[2] + '+07:00');
    return isNaN(pw) ? 0 : pw;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    var pd = Date.parse(s + 'T00:00:00+07:00');
    return isNaN(pd) ? 0 : pd;
  }
  var fb = Date.parse(s);
  return isNaN(fb) ? 0 : fb;
}

function readExistingDataRows_(sheet, width, dateColIdx) {
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var vals = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(width, sheet.getLastColumn())).getValues();
  return vals.map(function (row) {
    return row.slice(0, width).map(function (cell, colIdx) {
      if (cell instanceof Date) {
        var fmt = colIdx === dateColIdx ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss+07:00";
        return Utilities.formatDate(cell, TIMEZONE, fmt);
      }
      return String(cell === null || cell === undefined ? '' : cell).trim();
    });
  });
}

function getSettingValue_(sheet, key) {
  if (!sheet || sheet.getLastRow() <= 1) return '';
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === key) {
      return String(rows[i][1] || '').trim();
    }
  }
  return '';
}

function syncSnapshotToSheets_(ss, db, options) {
  if (!db) return { stateVersion: 1, dailyQueueCount: 0 };
  var allowQueueDelete = options && options.allowQueueDelete === true;
  var opDate = normalizeDateStr_(db.settings && db.settings.operationalDate) || getWibNow_().date;

  // 1. SYSTEM_SETTINGS (preserve populated values when incoming is blank, enforce min 1000m radius)
  var settingsSheet = ss.getSheetByName('SYSTEM_SETTINGS');
  var existingSettings = {};
  if (settingsSheet && settingsSheet.getLastRow() > 1) {
    var esVals = settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 2).getDisplayValues();
    esVals.forEach(function (r) {
      var k = String(r[0] || '').trim();
      var v = String(r[1] || '').trim();
      if (k) existingSettings[k] = v;
    });
  }
  var keepSetting = function (key, incoming) {
    var s = String(incoming === null || incoming === undefined ? '' : incoming).trim();
    return s !== '' ? s : (existingSettings[key] || '');
  };
  var rawRadius = Number(db.settings.checkInRadiusMeters !== undefined ? db.settings.checkInRadiusMeters : (existingSettings['checkin_radius_meters'] || 1000));
  var safeRadius = (!isNaN(rawRadius) && rawRadius >= 1000 && rawRadius <= 5000) ? Math.round(rawRadius) : 1000;
  var prevStateVer = Number(existingSettings['state_version'] || '1') || 1;
  var inStateVer = Number(db.stateVersion || '1') || 1;
  var nextStateVer = Math.max(prevStateVer, inStateVer);
  overwriteSheetRows_(
    settingsSheet,
    SHEETS_SCHEMA.SYSTEM_SETTINGS,
    [
      ['store_name', keepSetting('store_name', db.settings.storeName || 'Informa Cilegon Center Mall')],
      ['closing_time_wib', keepSetting('closing_time_wib', db.settings.closingTimeWib || '22:10')],
      ['next_dispatch_index', String(db.settings.nextDispatchIndex !== undefined ? db.settings.nextDispatchIndex : 0)],
      ['system_status', keepSetting('system_status', db.settings.systemStatus || 'OPEN')],
      ['report_status', keepSetting('report_status', db.settings.reportStatus || 'IN_PROGRESS')],
      ['operational_date', opDate],
      ['last_closing_timestamp', db.settings.lastClosingTimestamp || ''],
      ['store_latitude', String(db.settings.storeLatitude !== undefined ? db.settings.storeLatitude : -6.0246)],
      ['store_longitude', String(db.settings.storeLongitude !== undefined ? db.settings.storeLongitude : 106.0699)],
      ['checkin_radius_meters', String(safeRadius)],
      ['state_version', String(nextStateVer)],
    ]
  );

  // 2. SMT_MASTER (preserve existing Col G WhatsApp number if incoming is blank)
  var smtSheet = ss.getSheetByName('SMT_MASTER');
  var existingWa = {};
  if (smtSheet && smtSheet.getLastRow() > 1) {
    var eSmtVals = smtSheet.getRange(2, 1, smtSheet.getLastRow() - 1, Math.max(7, smtSheet.getLastColumn())).getDisplayValues();
    eSmtVals.forEach(function (r) {
      var eid = String(r[0] || '').trim().toUpperCase();
      var wa = String(r[6] || '').trim();
      if (eid && wa) existingWa[eid] = wa;
    });
  }
  if (Array.isArray(db.smtMaster) && db.smtMaster.length > 0) {
    overwriteSheetRows_(
      smtSheet,
      SHEETS_SCHEMA.SMT_MASTER,
      db.smtMaster.map(function (s) {
        var eid = String(s.employeeId || '').trim().toUpperCase();
        var wa = String(s.whatsappNumber || '').trim() || existingWa[eid] || '';
        return [s.employeeId, s.smtName, s.photoUrl || '', s.activeStatus, s.role, s.specialty || '', wa];
      })
    );
  }

  // 3. DAILY_QUEUE (lock-safe union merge by date + employeeId; NEVER wipe another SMT's row!)
  var queueSheet = ss.getSheetByName('DAILY_QUEUE');
  var queueMap = {};
  var statusRank = function (st) {
    return st === 'BUDDY' ? 5 : (st === 'PAUSED' ? 4 : (st === 'WAITING' ? 3 : (st === 'FROZEN' ? 2 : 1)));
  };
  var upsertQueueRow = function (row) {
    var d = normalizeDateStr_(row[0]);
    var eid = String(row[2] || '').trim().toUpperCase();
    if (!d || !eid) return;
    var qNum = Math.round(Number(String(row[4] || '').replace(/[^\d]/g, ''))) || 1;
    var qStatus = String(row[5] || 'WAITING').trim().toUpperCase();
    var normalized = [
      d,
      String('Q-' + d + '-' + eid).trim(),
      eid,
      String(row[3] || eid).trim(),
      qNum,
      qStatus,
      String(row[6] || getWibNow_().isoWib).trim(),
      String(row[7] || getWibNow_().isoWib).trim(),
    ];
    var key = d + '::' + eid;
    var prev = queueMap[key];
    if (!prev) {
      queueMap[key] = normalized;
      return;
    }
    var tNew = parseTsWibMs_(normalized[7]) || parseTsWibMs_(normalized[6]);
    var tOld = parseTsWibMs_(prev[7]) || parseTsWibMs_(prev[6]);
    if (tNew > tOld) {
      queueMap[key] = normalized;
    } else if (tNew === tOld) {
      var rDiff = statusRank(normalized[5]) - statusRank(prev[5]);
      if (rDiff > 0 || (rDiff === 0 && normalized[4] > prev[4])) {
        queueMap[key] = normalized;
      }
    }
  };
  if (!allowQueueDelete) {
    readExistingDataRows_(queueSheet, SHEETS_SCHEMA.DAILY_QUEUE.length, 0).forEach(upsertQueueRow);
  }
  (db.dailyQueue || []).forEach(function (q) {
    upsertQueueRow([q.date, q.queueId, q.employeeId, q.smtName, q.queueNumber, q.queueStatus, q.createdAt, q.updatedAt]);
  });
  var mergedQueueRows = Object.keys(queueMap).map(function (k) { return queueMap[k]; });
  // Sort newest operational date FIRST so today's 40 SMT rows always live at the very top of DAILY_QUEUE
  mergedQueueRows.sort(function (a, b) {
    if (a[0] !== b[0]) return a[0] < b[0] ? 1 : -1;
    if (a[4] !== b[4]) return a[4] - b[4];
    return parseTsWibMs_(a[6]) - parseTsWibMs_(b[6]);
  });
  overwriteSheetRows_(queueSheet, SHEETS_SCHEMA.DAILY_QUEUE, mergedQueueRows);

  // 4. BUDDY_SESSIONS (lock-safe union merge by sessionId)
  var sessionSheet = ss.getSheetByName('BUDDY_SESSIONS');
  var sessionMap = {};
  var sessRank = function (st) {
    return st === 'COMPLETED' ? 4 : (st === 'CANCELLED' ? 3 : (st === 'UNFINISHED' ? 2 : 1));
  };
  var upsertSessionRow = function (row) {
    var sid = String(row[0] || '').trim();
    var d = normalizeDateStr_(row[1]);
    if (!sid || !d) return;
    var norm = row.slice(0, SHEETS_SCHEMA.BUDDY_SESSIONS.length);
    norm[0] = sid;
    norm[1] = d;
    var prev = sessionMap[sid];
    if (!prev) {
      sessionMap[sid] = norm;
      return;
    }
    var rNew = sessRank(String(norm[9] || '').toUpperCase());
    var rOld = sessRank(String(prev[9] || '').toUpperCase());
    if (rNew > rOld || (rNew === rOld && parseTsWibMs_(norm[7] || norm[6]) >= parseTsWibMs_(prev[7] || prev[6]))) {
      sessionMap[sid] = norm;
    }
  };
  readExistingDataRows_(sessionSheet, SHEETS_SCHEMA.BUDDY_SESSIONS.length, 1).forEach(upsertSessionRow);
  (db.buddySessions || []).forEach(function (b) {
    upsertSessionRow([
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
    ]);
  });
  var mergedSessionRows = Object.keys(sessionMap).map(function (k) { return sessionMap[k]; });
  mergedSessionRows.sort(function (a, b) {
    return parseTsWibMs_(b[6]) - parseTsWibMs_(a[6]);
  });
  overwriteSheetRows_(sessionSheet, SHEETS_SCHEMA.BUDDY_SESSIONS, mergedSessionRows);

  // 5. TRANSACTIONS (lock-safe union merge by transactionId)
  var txSheet = ss.getSheetByName('TRANSACTIONS');
  var txMap = {};
  var upsertTxRow = function (row) {
    var tid = String(row[0] || '').trim();
    if (!tid) return;
    var norm = row.slice(0, SHEETS_SCHEMA.TRANSACTIONS.length);
    norm[0] = tid;
    norm[2] = normalizeDateStr_(norm[2]);
    txMap[tid] = norm;
  };
  readExistingDataRows_(txSheet, SHEETS_SCHEMA.TRANSACTIONS.length, 2).forEach(upsertTxRow);
  (db.transactions || []).forEach(function (t) {
    upsertTxRow([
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
    ]);
  });
  var mergedTxRows = Object.keys(txMap).map(function (k) { return txMap[k]; });
  mergedTxRows.sort(function (a, b) {
    return parseTsWibMs_(b[6]) - parseTsWibMs_(a[6]);
  });
  overwriteSheetRows_(txSheet, SHEETS_SCHEMA.TRANSACTIONS, mergedTxRows);

  // 6. DAILY_REPORT (lock-safe union merge by date; prefer FINALIZED)
  var reportSheet = ss.getSheetByName('DAILY_REPORT');
  var reportMap = {};
  var repRank = function (st) {
    return st === 'FINALIZED' ? 3 : (st === 'PENDING_RECONCILIATION' ? 2 : 1);
  };
  var upsertReportRow = function (row) {
    var d = normalizeDateStr_(row[0]);
    if (!d) return;
    var norm = row.slice(0, SHEETS_SCHEMA.DAILY_REPORT.length);
    norm[0] = d;
    var prev = reportMap[d];
    if (!prev || repRank(String(norm[9] || '').toUpperCase()) >= repRank(String(prev[9] || '').toUpperCase())) {
      reportMap[d] = norm;
    }
  };
  readExistingDataRows_(reportSheet, SHEETS_SCHEMA.DAILY_REPORT.length, 0).forEach(upsertReportRow);
  (db.dailyReports || []).forEach(function (r) {
    upsertReportRow([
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
    ]);
  });
  var mergedReportRows = Object.keys(reportMap).map(function (k) { return reportMap[k]; });
  mergedReportRows.sort(function (a, b) {
    return a[0] < b[0] ? 1 : (a[0] > b[0] ? -1 : 0);
  });
  overwriteSheetRows_(reportSheet, SHEETS_SCHEMA.DAILY_REPORT, mergedReportRows);

  // 7. AUDIT_LOG
  overwriteSheetRows_(
    ss.getSheetByName('AUDIT_LOG'),
    SHEETS_SCHEMA.AUDIT_LOG,
    (db.auditLog || []).slice(0, 200).map(function (a) {
      return [a.timestamp, a.user, a.action, a.previousValue, a.newValue];
    })
  );

  return { stateVersion: nextStateVer, dailyQueueCount: mergedQueueRows.length };
}

function overwriteSheetRows_(sheet, headers, rows) {
  var allRows = [headers].concat(rows);
  var prevLastRow = sheet.getLastRow();
  var prevLastCol = Math.max(headers.length, sheet.getLastColumn());
  if (allRows.length > 0) {
    var fullRange = sheet.getRange(1, 1, allRows.length, headers.length);
    var name = sheet.getName();
    if (name === 'SYSTEM_SETTINGS' || name === 'SMT_MASTER') {
      // Force plain text '@' so Indonesian-locale Sheets never mangles coordinates or WA numbers
      fullRange.setNumberFormat('@');
    } else if (name === 'DAILY_QUEUE' || name === 'DAILY_REPORT') {
      sheet.getRange(1, 1, allRows.length, 1).setNumberFormat('@');
      if (name === 'DAILY_QUEUE') {
        sheet.getRange(1, 3, allRows.length, 1).setNumberFormat('@');
      }
    } else if (name === 'BUDDY_SESSIONS') {
      sheet.getRange(1, 2, allRows.length, 1).setNumberFormat('@');
    } else if (name === 'TRANSACTIONS') {
      sheet.getRange(1, 3, allRows.length, 1).setNumberFormat('@');
    }
    // Write new rows FIRST so a transient Sheets error never leaves the sheet wiped blank
    fullRange.setValues(allRows);
    if (prevLastRow > allRows.length) {
      sheet.getRange(allRows.length + 1, 1, prevLastRow - allRows.length, prevLastCol).clearContent();
    }
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setBackground('#233A2B');
    headerRange.setFontColor('#EADBBF');
    headerRange.setFontWeight('bold');
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
