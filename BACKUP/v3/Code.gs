/**
 * Qualicheck CMS — SOA Generator backend
 *
 * Bind this script to the "RAW DATA" Google Sheet (Extensions > Apps Script),
 * then deploy as a Web App:
 *   Deploy > New deployment > type: Web app
 *   Execute as: Me
 *   Who has access: Anyone
 * Paste the resulting /exec URL into js/gsheet-api.js (APPS_SCRIPT_URL).
 *
 * Endpoints (all GET, JSON response):
 *   ?action=partners
 *   ?action=soaData&partner=<name>&from=YYYY-MM-DD&to=YYYY-MM-DD
 */

// ---------------------------------------------------------------------------
// CONFIG
// ---------------------------------------------------------------------------

const CONFIG = {
  RAW_DATA_SHEET: "RAW DATA",
  PARTNERS_SHEET: "Partners",
  // 1-indexed row where actual data starts in RAW DATA (row 1 = headers)
  DATA_START_ROW: 2,
  // Column letters -> 1-indexed column numbers, per the brief
  COLS: {
    DATE: 1,        // A
    PATIENT: 3,      // C
    PARTNER_ID: 9,   // I
    LAB: 11,         // K
    CHECKUP: 13,     // M
    CARDIO: 15,      // O
    KITS: 17,        // Q
    XRAY: 19,        // S
    DRUG_TEST: 21,   // U
    UTZ: 23,         // W
    CHARGES: 26      // Z
  }
};

// Procedure columns merged into the "Procedures" cell, with their display labels.
const PROCEDURE_COLUMNS = [
  { key: "LAB", label: "Lab" },
  { key: "CHECKUP", label: "Checkup" },
  { key: "CARDIO", label: "Cardiology" },
  { key: "KITS", label: "Kits" },
  { key: "XRAY", label: "Xray" },
  { key: "DRUG_TEST", label: "Drug Test" },
  { key: "UTZ", label: "UTZ" }
];

/**
 * Partner name -> matching regex, mirroring the existing Google Sheets
 * formulas used against column I (Partner identifier).
 *
 * New partners can be added here without touching the core doGet/filtering
 * logic below. Any partner NOT listed here falls back to a plain
 * case-insensitive "contains" match against its own name (see
 * getPatternForPartner_), so adding a brand-new partner to the "Partners"
 * sheet works out of the box — add an entry here only when it needs a
 * special pattern (e.g. a required "/" prefix, or multiple synonyms).
 */
const PARTNER_PATTERNS = [
  { name: "BSA", pattern: "BSA", flags: "i" },
  { name: "AMANTE", pattern: "AMANTE", flags: "i" },
  { name: "Gobsol", pattern: "GOBSOL", flags: "i" },
  { name: "LPH", pattern: "LPH", flags: "i" },
  { name: "OM", pattern: "\\/OM", flags: "i" },
  { name: "YAKAP", pattern: "YAKAP", flags: "i" },
  { name: "APSI", pattern: "APSI", flags: "i" },
  { name: "BJMP", pattern: "BJMP", flags: "i" },
  { name: "JANTRO/JARTON", pattern: "JANTRO|JARTON", flags: "i" },
  { name: "LE SOLEIL", pattern: "LE SOLEIL", flags: "i" },
  { name: "OCTAPLAS", pattern: "OCTAPLAS", flags: "i" },
  { name: "UES", pattern: "UES", flags: "i" },
  { name: "YNGEN", pattern: "YNGEN", flags: "i" },
  { name: "L2 LOGISTICS", pattern: "L2 LOGISTIC", flags: "i" },
  { name: "CGSP/OM", pattern: "^CGSP\\/OM$", flags: "i" }
];

// Header label to write into each mapped column, keyed the same way as
// CONFIG.COLS, so this stays in sync automatically if the column mapping
// above ever changes.
const COLUMN_HEADERS = {
  DATE: "Date",
  PATIENT: "Patient Name",
  PARTNER_ID: "Partner / Client ID",
  LAB: "Lab",
  CHECKUP: "Checkup",
  CARDIO: "Cardiology",
  KITS: "Kits",
  XRAY: "Xray",
  DRUG_TEST: "Drug Test",
  UTZ: "UTZ",
  CHARGES: "Charges"
};

// ---------------------------------------------------------------------------
// ONE-CLICK SETUP
// ---------------------------------------------------------------------------

/**
 * Run this once (or any time) from the Apps Script editor: pick
 * "setupSpreadsheet" in the function dropdown at the top of the toolbar,
 * then click ▶ Run. It will:
 *   - create the "RAW DATA" and "Partners" tabs if they don't exist yet
 *   - write the correct header label into each column CONFIG.COLS maps
 *     to (A, C, I, K, M, O, Q, S, U, W, Z), bolded, with row 1 frozen
 *   - seed the "Partners" tab with the names from PARTNER_PATTERNS if it's
 *     empty, so the dropdown has something to show right away
 *
 * It never overwrites a header cell that already has a value, so it's
 * always safe to re-run — e.g. after adding a new column to CONFIG.
 */
function setupSpreadsheet() {
  setupRawDataHeaders_();
  setupPartnersSheet_();
  SpreadsheetApp.getActiveSpreadsheet().toast(
    'RAW DATA + Partners columns are set up.', 'Qualicheck SOA', 5
  );
}

function setupRawDataHeaders_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.RAW_DATA_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.RAW_DATA_SHEET);
  }

  const headerRow = 1;
  Object.keys(CONFIG.COLS).forEach(key => {
    const col = CONFIG.COLS[key];
    const label = COLUMN_HEADERS[key] || key;
    const cell = sheet.getRange(headerRow, col);
    // Only fill empty header cells so a re-run never clobbers a header
    // you've already customized by hand.
    if (!cell.getValue()) {
      cell.setValue(label);
    }
    cell.setFontWeight('bold');
  });

  sheet.setFrozenRows(1);
}

function setupPartnersSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.PARTNERS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.PARTNERS_SHEET);
  }

  const headerCell = sheet.getRange(1, 1);
  if (!headerCell.getValue()) {
    headerCell.setValue('Partner Name');
  }
  headerCell.setFontWeight('bold');
  sheet.setFrozenRows(1);

  // Seed from the configured pattern list only if the sheet has no data
  // rows yet, so it doesn't clobber partners you've already added.
  if (sheet.getLastRow() < 2) {
    const names = PARTNER_PATTERNS.map(p => [p.name]);
    sheet.getRange(2, 1, names.length, 1).setValues(names);
  }
}

/**
 * Adds a "Qualicheck SOA" menu to the spreadsheet UI (Extensions-adjacent,
 * top menu bar) so setup can be re-run without opening the script editor.
 * Runs automatically whenever the spreadsheet is opened.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Qualicheck SOA')
    .addItem('Set up RAW DATA + Partners columns', 'setupSpreadsheet')
    .addToUi();
}

// ---------------------------------------------------------------------------
// ENTRY POINT
// ---------------------------------------------------------------------------

function doGet(e) {
  try {
    const action = (e.parameter.action || "").trim();

    switch (action) {
      case "partners":
        return jsonResponse_({ status: "ok", data: getPartners_() });

      case "soaData":
        return jsonResponse_({
          status: "ok",
          data: getSoaData_(e.parameter.partner, e.parameter.from, e.parameter.to)
        });

      default:
        return jsonResponse_({
          status: "error",
          message: "Unknown or missing action. Use ?action=partners or ?action=soaData."
        });
    }
  } catch (err) {
    return jsonResponse_({ status: "error", message: String(err && err.message || err) });
  }
}

// ---------------------------------------------------------------------------
// PARTNERS
// ---------------------------------------------------------------------------

/**
 * Reads partner names from the "Partners" reference sheet (column A,
 * skipping a header row if present) to populate the dropdown.
 */
function getPartners_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.PARTNERS_SHEET);
  if (!sheet) {
    // Fall back to the configured pattern list so the app still works
    // even before a "Partners" tab exists.
    return PARTNER_PATTERNS.map(p => p.name);
  }

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return PARTNER_PATTERNS.map(p => p.name);

  const values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  const names = values
    .map(row => String(row[0] || "").trim())
    .filter(name => name.length > 0);

  // De-duplicate while preserving order.
  return Array.from(new Set(names));
}

/**
 * Resolves the regex used to match a given partner name against column I.
 * Falls back to a simple case-insensitive "contains" match on the partner's
 * own name when no special pattern is configured.
 */
function getPatternForPartner_(partnerName) {
  const configured = PARTNER_PATTERNS.find(
    p => p.name.toLowerCase() === String(partnerName).toLowerCase()
  );

  if (configured) {
    return new RegExp(configured.pattern, configured.flags);
  }

  const escaped = String(partnerName).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(escaped, "i");
}

// ---------------------------------------------------------------------------
// SOA DATA
// ---------------------------------------------------------------------------

function getSoaData_(partnerName, fromStr, toStr) {
  if (!partnerName) throw new Error("Missing required parameter: partner");
  if (!fromStr || !toStr) throw new Error("Missing required parameter: from/to");

  const fromDate = parseDateParam_(fromStr);
  const toDate = parseDateParam_(toStr);
  if (!fromDate || !toDate) throw new Error("Invalid date range. Use YYYY-MM-DD.");
  // Make "to" inclusive through end of day.
  toDate.setHours(23, 59, 59, 999);

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.RAW_DATA_SHEET);
  if (!sheet) throw new Error(`Sheet "${CONFIG.RAW_DATA_SHEET}" not found.`);

  const lastRow = sheet.getLastRow();
  if (lastRow < CONFIG.DATA_START_ROW) return [];

  const lastCol = Math.max(CONFIG.COLS.CHARGES, CONFIG.COLS.PARTNER_ID);
  const values = sheet
    .getRange(CONFIG.DATA_START_ROW, 1, lastRow - CONFIG.DATA_START_ROW + 1, lastCol)
    .getValues();

  const pattern = getPatternForPartner_(partnerName);
  const results = [];

  for (const row of values) {
    const partnerId = String(row[CONFIG.COLS.PARTNER_ID - 1] || "");
    if (!pattern.test(partnerId)) continue;

    const rawDate = row[CONFIG.COLS.DATE - 1];
    const rowDate = toDateSafe_(rawDate);
    if (!rowDate) continue;
    if (rowDate < fromDate || rowDate > toDate) continue;

    const patientName = String(row[CONFIG.COLS.PATIENT - 1] || "").trim();
    const charges = Number(row[CONFIG.COLS.CHARGES - 1]) || 0;

    const procedures = PROCEDURE_COLUMNS
      .filter(p => {
        const val = row[CONFIG.COLS[p.key] - 1];
        return val !== "" && val !== null && val !== undefined && Number(val) !== 0;
      })
      .map(p => {
        const val = row[CONFIG.COLS[p.key] - 1];
        return String(val).trim();
      })
      .join(", ");

    results.push({
      date: Utilities.formatDate(rowDate, Session.getScriptTimeZone() || "Asia/Manila", "yyyy-MM-dd"),
      patientName: patientName,
      procedures: procedures,
      pax: 1,
      lineTotal: charges
    });
  }

  // Chronological order for the printed statement.
  results.sort((a, b) => a.date.localeCompare(b.date));

  return results;
}

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function parseDateParam_(str) {
  const d = new Date(str + "T00:00:00");
  return isNaN(d.getTime()) ? null : d;
}

function toDateSafe_(value) {
  if (value instanceof Date) return new Date(value.getTime());
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

// ---------------------------------------------------------------------------
// OPTIONAL: regenerate monthly "QSD Report" tabs from RAW DATA
// ---------------------------------------------------------------------------

/**
 * Placeholder helper for rebuilding a month's "QSD Report" tab from
 * RAW DATA. Wire this up to your actual QSD Report layout as needed —
 * left intentionally minimal since the exact per-month template isn't
 * specified here. Run manually from the Apps Script editor, or attach
 * to a custom menu / time-driven trigger.
 *
 * @param {number} year  e.g. 2026
 * @param {number} month 1-12
 */
function regenerateMonthlyQsdReport_(year, month) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rawSheet = ss.getSheetByName(CONFIG.RAW_DATA_SHEET);
  if (!rawSheet) throw new Error(`Sheet "${CONFIG.RAW_DATA_SHEET}" not found.`);

  const monthNames = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const tabName = `${monthNames[month - 1]} ${year} QSD Report`;

  const from = new Date(year, month - 1, 1);
  const to = new Date(year, month, 0, 23, 59, 59, 999);

  const lastRow = rawSheet.getLastRow();
  if (lastRow < CONFIG.DATA_START_ROW) return;

  const lastCol = Math.max(CONFIG.COLS.CHARGES, CONFIG.COLS.PARTNER_ID);
  const values = rawSheet
    .getRange(CONFIG.DATA_START_ROW, 1, lastRow - CONFIG.DATA_START_ROW + 1, lastCol)
    .getValues();

  const monthRows = values.filter(row => {
    const d = toDateSafe_(row[CONFIG.COLS.DATE - 1]);
    return d && d >= from && d <= to;
  });

  let outSheet = ss.getSheetByName(tabName);
  if (!outSheet) {
    outSheet = ss.insertSheet(tabName);
  } else {
    outSheet.clearContents();
  }

  if (monthRows.length) {
    outSheet.getRange(1, 1, monthRows.length, monthRows[0].length).setValues(monthRows);
  }
}
