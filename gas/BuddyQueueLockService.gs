/**
 * BUDDY QUEUE — GOOGLE APPS SCRIPT ATOMIC LOCKSERVICE ENGINE
 * Store: Informa Cilegon Center Mall
 * Timezone: Asia/Jakarta (WIB)
 *
 * Deploy as a Google Apps Script Web App bound to your Google Spreadsheet:
 * 1. Open Google Sheets -> Extensions -> Apps Script.
 * 2. Paste this script and set Script Properties:
 *    - GAS_SHARED_SECRET: strong random secret matching Vercel env GAS_SHARED_SECRET
 * 3. Deploy -> New deployment -> Web app (Execute as: Me, Access: Anyone).
 * 4. Copy the Web App URL to Vercel env GAS_WEBAPP_URL.
 */

var TIMEZONE = 'Asia/Jakarta';
var ROTATION_ORDER = ['L1-A', 'L1-B', 'L2-A'];
var SLOT_METADATA = {
  'L1-A': { floor: 1, entrance: 'Gate Entrance 1, Floor 1' },
  'L1-B': { floor: 1, entrance: 'Gate Entrance 1, Floor 1' },
  'L2-A': { floor: 2, entrance: 'Gate Entrance 2, Floor 2' },
};

var SHEETS_SCHEMA = {
  SMT_MASTER: ['Employee_ID', 'SMT_Name', 'Photo_URL', 'Active_Status', 'Role'],
  DAILY_QUEUE: ['Date', 'Queue_ID', 'Employee_ID', 'SMT_Name', 'Queue_Number', 'Queue_Status', 'Created_At', 'Updated_At'],
  BUDDY_SESSIONS: ['Session_ID', 'Date', 'Employee_ID', 'SMT_Name', 'Entrance', 'Standby_Slot', 'Start_Time', 'End_Time', 'Duration', 'Session_Status', 'Transaction_Status'],
  TRANSACTIONS: ['Transaction_ID', 'Session_ID', 'Date', 'Employee_ID', 'SMT_Name', 'Transaction_Value', 'Transaction_Time', 'Entrance'],
  DAILY_REPORT: ['Date', 'Total_SMT', 'Total_Buddy', 'Successful_Transactions', 'No_Transactions', 'Total_Sales', 'Average_Duration', 'Closing_Time'],
  SYSTEM_SETTINGS: ['Setting_Key', 'Setting_Value'],
  AUDIT_LOG: ['Timestamp', 'User', 'Action', 'Previous_Value', 'New_Value'],
};

function ensureSheetsInitialized_(ss) {
  Object.keys(SHEETS_SCHEMA).forEach(function (name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.appendRow(SHEETS_SCHEMA[name]);
    } else if (sheet.getLastRow() === 0) {
      sheet.appendRow(SHEETS_SCHEMA[name]);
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

function getSettingMap_(sheet) {
  var rows = sheet.getDataRange().getValues();
  var map = {};
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0]) map[String(rows[i][0])] = String(rows[i][1] || '');
  }
  return map;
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

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
  } catch (err) {
    return jsonResponse_({ ok: false, code: 'LOCK_TIMEOUT', error: 'Server sibuk (LockService timeout). Silakan coba lagi.' });
  }

  try {
    var payload = JSON.parse(e.postData.contents || '{}');
    var expectedSecret = PropertiesService.getScriptProperties().getProperty('GAS_SHARED_SECRET') || '';
    if (expectedSecret && payload.secret !== expectedSecret) {
      return jsonResponse_({ ok: false, code: 'UNAUTHORIZED', error: 'Invalid GAS shared secret' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureSheetsInitialized_(ss);

    if (payload.action === 'SYNC_SNAPSHOT') {
      syncSnapshotToSheets_(ss, payload.db);
      return jsonResponse_({ ok: true, syncedAt: getWibNow_().isoWib });
    }

    if (payload.action === 'PING') {
      return jsonResponse_({ ok: true, wib: getWibNow_() });
    }

    return jsonResponse_({ ok: false, code: 'UNKNOWN_ACTION', error: 'Unsupported action: ' + payload.action });
  } catch (error) {
    return jsonResponse_({ ok: false, code: 'GAS_ERROR', error: String(error) });
  } finally {
    lock.releaseLock();
  }
}

function syncSnapshotToSheets_(ss, db) {
  if (!db) return;

  var settingsSheet = ss.getSheetByName('SYSTEM_SETTINGS');
  setSetting_(settingsSheet, 'store_name', db.settings.storeName);
  setSetting_(settingsSheet, 'closing_time_wib', db.settings.closingTimeWib);
  setSetting_(settingsSheet, 'next_dispatch_index', String(db.settings.nextDispatchIndex));
  setSetting_(settingsSheet, 'system_status', db.settings.systemStatus);
  setSetting_(settingsSheet, 'report_status', db.settings.reportStatus);
  setSetting_(settingsSheet, 'operational_date', db.settings.operationalDate);
  setSetting_(settingsSheet, 'last_closing_timestamp', db.settings.lastClosingTimestamp || '');

  overwriteSheetRows_(
    ss.getSheetByName('SMT_MASTER'),
    SHEETS_SCHEMA.SMT_MASTER,
    (db.smtMaster || []).map(function (s) {
      return [s.employeeId, s.smtName, s.photoUrl || '', s.activeStatus, s.role];
    })
  );

  var qSheet = ss.getSheetByName('DAILY_QUEUE');
  var qMap = {};
  if (qSheet && qSheet.getLastRow() > 1) {
    qSheet.getRange(2, 1, qSheet.getLastRow() - 1, SHEETS_SCHEMA.DAILY_QUEUE.length).getValues().forEach(function (r) {
      var d = String(r[0] || '').trim().slice(0, 10);
      var eid = String(r[2] || '').trim().toUpperCase();
      if (d && eid) qMap[d + '::' + eid] = r;
    });
  }
  (db.dailyQueue || []).forEach(function (q) {
    var d = String(q.date || '').trim().slice(0, 10);
    var eid = String(q.employeeId || '').trim().toUpperCase();
    if (!d || !eid) return;
    qMap[d + '::' + eid] = [d, q.queueId || ('Q-' + d + '-' + eid), eid, q.smtName, q.queueNumber, q.queueStatus, q.createdAt, q.updatedAt];
  });
  var mergedQueue = Object.keys(qMap).map(function (k) { return qMap[k]; });
  overwriteSheetRows_(qSheet, SHEETS_SCHEMA.DAILY_QUEUE, mergedQueue);

  overwriteSheetRows_(
    ss.getSheetByName('BUDDY_SESSIONS'),
    SHEETS_SCHEMA.BUDDY_SESSIONS,
    (db.buddySessions || []).map(function (b) {
      return [b.sessionId, b.date, b.employeeId, b.smtName, b.entrance, b.standbySlot, b.startTime, b.endTime || '', b.durationSeconds, b.sessionStatus, b.transactionStatus];
    })
  );

  overwriteSheetRows_(
    ss.getSheetByName('TRANSACTIONS'),
    SHEETS_SCHEMA.TRANSACTIONS,
    (db.transactions || []).map(function (t) {
      return [t.transactionId, t.sessionId, t.date, t.employeeId, t.smtName, t.transactionValue, t.transactionTime, t.entrance];
    })
  );

  overwriteSheetRows_(
    ss.getSheetByName('DAILY_REPORT'),
    SHEETS_SCHEMA.DAILY_REPORT,
    (db.dailyReports || []).map(function (r) {
      return [r.date, r.totalSmt, r.totalBuddy, r.successfulTransactions, r.noTransactions, r.totalSales, r.averageDurationSeconds, r.closingTime];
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
  var allRows = [headers].concat(rows);
  var prevLastRow = sheet.getLastRow();
  var prevLastCol = Math.max(headers.length, sheet.getLastColumn());
  if (allRows.length > 0) {
    sheet.getRange(1, 1, allRows.length, headers.length).setValues(allRows);
    if (prevLastRow > allRows.length) {
      sheet.getRange(allRows.length + 1, 1, prevLastRow - allRows.length, prevLastCol).clearContent();
    }
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
