/**
 * Connection between the P&W Lineup app and this spreadsheet
 * ("P&W Song Lineup + Database").
 *
 * The app sends requests here instead of using a Google Cloud account. The
 * script runs as you, on THIS spreadsheet only, and only answers requests that
 * carry the secret below. It uses the spreadsheet's built-in functions only:
 * no Google Cloud project, no APIs to enable, no extra Services.
 *
 * Setup:
 *   1. Extensions → Apps Script. Delete what is in the editor, paste this whole file, Save.
 *   2. Set SECRET below to the same value as GOOGLE_SCRIPT_SECRET in the app.
 *   3. Pick "authorize" next to ▶ Run, click Run, and allow access (one time).
 *   4. Deploy → Manage deployments → ✏️ → Version: New version → Deploy
 *      (first time: Deploy → New deployment → Web app, Execute as: Me, Who has access: Anyone).
 *   5. Open the Web app URL in a browser: it must say "version": 4 and "sheet": "ok".
 *
 * The app never overwrites the formulas in "Events"/"Lineup": it writes song
 * details into the yellow cells of "Song Lineup", exactly like a person would.
 */

// Must be exactly the same as GOOGLE_SCRIPT_SECRET in the app's environment.
const SECRET = "PASTE_YOUR_GOOGLE_SCRIPT_SECRET_HERE";

// Bump when the app needs a newer copy of this script.
const SCRIPT_VERSION = 4;

/** Opening the Web app URL in a browser shows this, so you can tell which version is live. */
function doGet() {
  let sheet = "ok";
  try {
    SpreadsheetApp.getActiveSpreadsheet().getName();
  } catch (err) {
    sheet = String((err && err.message) || err);
  }
  return json({ ok: true, message: "The P&W Lineup script is deployed.", version: SCRIPT_VERSION, sheet: sheet });
}

/** Run once from the editor (pick "authorize", then ▶ Run) so Google asks for permission. */
function authorize() {
  Logger.log('All good: "' + SpreadsheetApp.getActiveSpreadsheet().getName() + '" is reachable. Now deploy a new version.');
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    if (SECRET.indexOf("PASTE_") === 0) out = { ok: false, error: "secret-not-set" };
    else if (!sameText(req.secret, SECRET)) out = { ok: false, error: "unauthorized" };
    else out = handle(req);
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return json(out);
}

function handle(req) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // Reads don't need the lock.
  switch (req.action) {
    case "ping":
      return { ok: true, title: ss.getName(), version: SCRIPT_VERSION };
    case "get":
      return { ok: true, data: getInfo(ss, String(req.fields || ""), list(req.ranges)) };
    case "valuesBatchGet":
      return {
        ok: true,
        data: {
          valueRanges: list(req.ranges).map(function (a1) {
            return { range: a1, values: readRange(ss, a1, req.valueRenderOption) };
          }),
        },
      };
  }

  // Writes: one at a time, so two people saving together can't interleave.
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    switch (req.action) {
      case "valuesBatchUpdate":
        (req.data || []).forEach(function (vr) {
          const values = (vr.values || []).map(function (row) {
            return row.map(literal);
          });
          if (!values.length) return;
          const start = rangeOf(ss, vr.range);
          const width = Math.max.apply(null, values.map(function (r) { return r.length; }));
          start.getSheet()
            .getRange(start.getRow(), start.getColumn(), values.length, width)
            .setValues(values.map(function (r) { return pad(r, width); }));
        });
        return { ok: true };

      case "valuesAppend": {
        const values = (req.values || []).map(function (row) {
          return row.map(literal);
        });
        if (!values.length) return { ok: true };
        const sheet = rangeOf(ss, String(req.range)).getSheet();
        const width = Math.max.apply(null, values.map(function (r) { return r.length; }));
        sheet.getRange(sheet.getLastRow() + 1, 1, values.length, width).setValues(values.map(function (r) { return pad(r, width); }));
        return { ok: true };
      }

      case "batchUpdate":
        // Adds new service blocks (format, merges, rows) and the hidden app tabs.
        return { ok: true, data: { replies: applyAll(ss, req.requests || []) } };

      default:
        return { ok: false, error: "unknown-action" };
    }
  } finally {
    lock.releaseLock();
  }
}

/* ───────────────────────────── Reading ───────────────────────────── */

/** Tab list, the Key dropdown's options, or row heights — in the shape the app expects. */
function getInfo(ss, fields, ranges) {
  if (fields.indexOf("dataValidation") >= 0) {
    const rule = rangeOf(ss, ranges[0]).getDataValidations();
    return {
      sheets: [
        {
          data: [
            {
              rowData: rule.map(function (row) {
                const v = row[0];
                if (!v || v.getCriteriaType() !== SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) return { values: [{}] };
                const options = v.getCriteriaValues()[0] || [];
                return {
                  values: [
                    {
                      dataValidation: {
                        condition: {
                          type: "ONE_OF_LIST",
                          values: options.map(function (o) {
                            return { userEnteredValue: String(o) };
                          }),
                        },
                      },
                    },
                  ],
                };
              }),
            },
          ],
        },
      ],
    };
  }
  if (fields.indexOf("rowMetadata") >= 0) {
    return {
      sheets: [
        {
          data: ranges.map(function (a1) {
            const r = rangeOf(ss, a1);
            const sheet = r.getSheet();
            const heights = [];
            for (let i = 0; i < r.getNumRows(); i++) heights.push({ pixelSize: sheet.getRowHeight(r.getRow() + i) });
            return { startRow: r.getRow() - 1, rowMetadata: heights };
          }),
        },
      ],
    };
  }
  return {
    sheets: ss.getSheets().map(function (s) {
      return {
        properties: {
          sheetId: s.getSheetId(),
          title: s.getName(),
          hidden: s.isSheetHidden(),
          gridProperties: {
            rowCount: s.getMaxRows(),
            columnCount: s.getMaxColumns(),
            frozenRowCount: s.getFrozenRows(),
            frozenColumnCount: s.getFrozenColumns(),
          },
        },
      };
    }),
  };
}

/** Values of a range like the Sheets API returns them (trailing blanks trimmed). */
function readRange(ss, a1, render) {
  const range = rangeOf(ss, a1);
  let values;
  if (render === "FORMULA") {
    const formulas = range.getFormulas();
    values = range.getValues().map(function (row, i) {
      return row.map(function (v, j) {
        return formulas[i][j] ? formulas[i][j] : plain(v);
      });
    });
  } else if (render === "UNFORMATTED_VALUE") {
    values = range.getValues().map(function (row) {
      return row.map(plain);
    });
  } else {
    values = range.getDisplayValues();
  }
  // Trim trailing empty cells and rows, like the Sheets API.
  values = values.map(function (row) {
    let end = row.length;
    while (end > 0 && (row[end - 1] === "" || row[end - 1] === null)) end--;
    return row.slice(0, end);
  });
  while (values.length && values[values.length - 1].length === 0) values.pop();
  return values;
}

/** "'Song Lineup'!B11", "'Events'" (whole tab) or "Users!A2:E2" → Range. */
function rangeOf(ss, a1) {
  a1 = String(a1);
  const bang = a1.lastIndexOf("!");
  const rawName = bang >= 0 ? a1.slice(0, bang) : a1;
  const name = rawName.replace(/^'(.*)'$/, "$1").replace(/''/g, "'");
  const sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error('Tab "' + name + '" not found');
  return bang >= 0 ? sheet.getRange(a1.slice(bang + 1)) : sheet.getDataRange();
}

function plain(v) {
  return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd") : v;
}

/* ───────────────────────────── Writing ───────────────────────────── */

/**
 * Stores text exactly as typed: the leading apostrophe makes Sheets keep it as
 * plain text, so "=IMPORTDATA(…)" is never run as a formula and "2027-01-10"
 * or "1" stay text. The apostrophe itself is not shown or read back.
 */
function literal(v) {
  if (typeof v === "string") return v === "" ? "" : "'" + v;
  return v === null || v === undefined ? "" : v;
}

function pad(row, width) {
  const out = row.slice();
  while (out.length < width) out.push("");
  return out;
}

function sheetById(ss, id) {
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) if (sheets[i].getSheetId() === id) return sheets[i];
  throw new Error("Tab with id " + id + " not found");
}

function gridRange(ss, g) {
  const sheet = sheetById(ss, g.sheetId || 0);
  return sheet.getRange(g.startRowIndex + 1, g.startColumnIndex + 1, g.endRowIndex - g.startRowIndex, g.endColumnIndex - g.startColumnIndex);
}

/** Cell values for one "updateCells" row: formulas stay formulas, text stays text. */
function cellValue(c) {
  const u = (c && c.userEnteredValue) || {};
  if (u.formulaValue !== undefined) return u.formulaValue;
  if (u.stringValue !== undefined) return literal(u.stringValue);
  if (u.numberValue !== undefined) return u.numberValue;
  if (u.boolValue !== undefined) return u.boolValue;
  return "";
}

const SUPPORTED = [
  "addSheet",
  "insertDimension",
  "appendDimension",
  "deleteDimension",
  "copyPaste",
  "unmergeCells",
  "mergeCells",
  "updateDimensionProperties",
  "setDataValidation",
  "updateSheetProperties",
  "updateCells",
];

/**
 * Applies all changes, or none: every change returns how to undo it, and if
 * any change fails the earlier ones are undone in reverse order, so a failed
 * attempt never leaves half-added rows behind.
 */
function applyAll(ss, requests) {
  requests.forEach(function (r) {
    const kind = Object.keys(r)[0];
    if (SUPPORTED.indexOf(kind) < 0) throw new Error("Unsupported change: " + kind);
  });
  const undo = [];
  const notes = [];
  try {
    requests.forEach(function (r) {
      const u = applyRequest(ss, r, notes);
      if (u) undo.push(u);
    });
    SpreadsheetApp.flush();
  } catch (err) {
    for (let i = undo.length - 1; i >= 0; i--) {
      try {
        undo[i]();
      } catch (e) {
        // Keep undoing the rest.
      }
    }
    SpreadsheetApp.flush();
    throw err;
  }
  return notes;
}

/** Applies one change and returns a function that undoes it (or null). */
function applyRequest(ss, r, notes) {
  if (r.addSheet) {
    const p = r.addSheet.properties || {};
    const sheet = ss.insertSheet(p.title, ss.getSheets().length);
    const frozen = p.gridProperties && p.gridProperties.frozenRowCount;
    if (frozen) sheet.setFrozenRows(frozen);
    if (p.hidden) sheet.hideSheet();
    return function () {
      ss.deleteSheet(sheet);
    };
  }
  if (r.insertDimension) {
    const d = r.insertDimension.range;
    const sheet = sheetById(ss, d.sheetId || 0);
    const count = d.endIndex - d.startIndex;
    sheet.insertRowsBefore(d.startIndex + 1, count);
    return function () {
      sheet.deleteRows(d.startIndex + 1, count);
    };
  }
  if (r.appendDimension) {
    const sheet = sheetById(ss, r.appendDimension.sheetId || 0);
    const before = sheet.getMaxRows();
    sheet.insertRowsAfter(before, r.appendDimension.length);
    return function () {
      sheet.deleteRows(before + 1, r.appendDimension.length);
    };
  }
  if (r.deleteDimension) {
    const d = r.deleteDimension.range;
    const sheet = sheetById(ss, d.sheetId || 0);
    const count = d.endIndex - d.startIndex;
    // Keep what was there (values and formulas) so a failed batch can put it back.
    const width = Math.max(1, sheet.getLastColumn());
    const range = sheet.getRange(d.startIndex + 1, 1, count, width);
    const formulas = range.getFormulas();
    const saved = range.getValues().map(function (row, i) {
      return row.map(function (v, j) {
        return formulas[i][j] || v;
      });
    });
    sheet.deleteRows(d.startIndex + 1, count);
    return function () {
      sheet.insertRowsBefore(d.startIndex + 1, count);
      sheet.getRange(d.startIndex + 1, 1, count, width).setValues(saved);
    };
  }
  if (r.copyPaste) {
    // PASTE_FORMAT copies colours, borders, fonts, merges and the Key dropdown.
    gridRange(ss, r.copyPaste.source).copyTo(gridRange(ss, r.copyPaste.destination), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    return null; // only ever pasted into rows this batch inserted
  }
  if (r.unmergeCells) {
    gridRange(ss, r.unmergeCells.range).breakApart();
    return null;
  }
  if (r.mergeCells) {
    gridRange(ss, r.mergeCells.range).merge();
    return null;
  }
  if (r.updateDimensionProperties) {
    const d = r.updateDimensionProperties.range;
    const px = r.updateDimensionProperties.properties && r.updateDimensionProperties.properties.pixelSize;
    if (px) sheetById(ss, d.sheetId || 0).setRowHeights(d.startIndex + 1, d.endIndex - d.startIndex, px);
    return null;
  }
  if (r.updateSheetProperties) {
    // Frozen rows/columns: unfrozen while adding blocks (merges can't cross a
    // frozen column), then frozen again. Re-freezing is best effort.
    const p = r.updateSheetProperties.properties || {};
    const g = p.gridProperties || {};
    const sheet = sheetById(ss, p.sheetId || 0);
    const before = { rows: sheet.getFrozenRows(), cols: sheet.getFrozenColumns() };
    const restoring = g.frozenColumnCount > 0 || g.frozenRowCount > 0;
    try {
      if (g.frozenRowCount !== undefined) sheet.setFrozenRows(g.frozenRowCount);
      if (g.frozenColumnCount !== undefined) sheet.setFrozenColumns(g.frozenColumnCount);
    } catch (err) {
      if (!restoring) throw err;
      notes.push("Couldn't re-freeze " + sheet.getName() + ": " + ((err && err.message) || err));
    }
    return function () {
      sheet.setFrozenRows(before.rows);
      sheet.setFrozenColumns(before.cols);
    };
  }
  if (r.setDataValidation) {
    // Dropdowns, e.g. the Users "role" column listing the roles from the Roles tab.
    const target = gridRange(ss, r.setDataValidation.range);
    const previous = target.getDataValidations();
    const rule = r.setDataValidation.rule;
    if (!rule) {
      target.clearDataValidations();
    } else {
      const c = rule.condition || {};
      const values = (c.values || []).map(function (v) {
        return String(v.userEnteredValue);
      });
      let builder = SpreadsheetApp.newDataValidation();
      if (c.type === "ONE_OF_RANGE") builder = builder.requireValueInRange(rangeOf(ss, values[0].replace(/^=/, "")), rule.showCustomUi !== false);
      else if (c.type === "ONE_OF_LIST") builder = builder.requireValueInList(values, rule.showCustomUi !== false);
      else throw new Error("Unsupported dropdown type: " + c.type);
      target.setDataValidation(builder.setAllowInvalid(!rule.strict).build());
    }
    return function () {
      target.setDataValidations(previous);
    };
  }
  if (r.updateCells) {
    const u = r.updateCells;
    const sheet = sheetById(ss, u.start.sheetId || 0);
    const restores = [];
    (u.rows || []).forEach(function (row, i) {
      const values = (row.values || []).map(cellValue);
      if (!values.length) return;
      const range = sheet.getRange(u.start.rowIndex + 1 + i, (u.start.columnIndex || 0) + 1, 1, values.length);
      const formulas = range.getFormulas()[0];
      const old = range.getValues()[0].map(function (v, j) {
        return formulas[j] || v;
      });
      range.setValues([values]);
      restores.push(function () {
        range.setValues([old]);
      });
    });
    return function () {
      restores.reverse().forEach(function (f) {
        f();
      });
    };
  }
  throw new Error("Unsupported change: " + Object.keys(r).join(", "));
}

/* ───────────────────────────── Helpers ───────────────────────────── */

function list(value) {
  if (!value) return [];
  return Array.isArray(value) ? value.map(String) : [String(value)];
}

/** Compares the whole string without stopping at the first difference. */
function sameText(a, b) {
  a = String(a == null ? "" : a);
  b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
  return diff === 0;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
