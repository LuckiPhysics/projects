/**
 * Meeting sign-up for Mr. Lucki.
 * This script lives in the PRIVATE "Meeting Log" spreadsheet, not in the sheet students edit,
 * because anyone who can edit a spreadsheet can also open the script attached to it.
 *
 * Every night it copies sign-ups into the Log, drops the oldest day, and adds the next school day.
 * The last couple of school days stay on the left, locked for students, so you can still color names.
 * First-time use: choose setUp in the toolbar above and press Run.
 */

const SIGNUP_TAB = 'Sign Up';
const HEADER_ROWS = 5; // message, Maroon/Gold, weekday, date, special note

// The time slots, top to bottom. lines = how many name lines each one gets.
const SLOTS = [
  { key: 'Before school', header: 'Before school 7:40-7:55', lines: 5 },
  { key: 'Period 1/6', m: 1, g: 6, lines: 3 },
  { key: 'Period 2/7', m: 2, g: 7, lines: 3 },
  { key: 'Period 3/8', m: 3, g: 8, lines: 3 },
  { key: 'Period 4/9', m: 4, g: 9, lines: 3 },
  { key: 'Period 5/10', m: 5, g: 10, lines: 3 },
  { key: 'After school', header: 'After school 3:00-4:00', lines: 5 }
];

const COLORS = {
  maroon: '#990000', day: '#ffd966', slot: '#ead1dc', white: '#ffffff',
  busy: '#666666', past: '#999999', pastLine: '#efefef', maybe: '#ff9900', out: '#c0392b'
};
const STATUS_COLORS = { 'Showed up': '#00ff00', 'No-show': '#ff0000', 'Seen': '#ffff00' };

// ---------- Menu and setup ----------

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Meetings')
    .addItem('Update sign-up sheet now', 'refresh')
    .addItem('Import old tabs into Log', 'importOldTabs')
    .addSeparator()
    .addItem('Set up (run once, or after changing the link)', 'setUp')
    .addToUi();
}

function setUp() {
  const book = SpreadsheetApp.getActive();
  const student = studentBook_();
  if (student.getId() === book.getId()) throw new Error('The student sheet link in Settings points to this private file.');
  if (student.getSpreadsheetTimeZone() !== book.getSpreadsheetTimeZone()) {
    student.setSpreadsheetTimeZone(book.getSpreadsheetTimeZone());
  }
  refresh();
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onStudentEdit').forSpreadsheet(student).onEdit().create();
  ScriptApp.newTrigger('onPrivateEdit').forSpreadsheet(book).onEdit().create();
  ScriptApp.newTrigger('nightly').timeBased().inTimezone(tz_()).everyDays(1).atHour(4).create();
  book.toast('Set up is done. The sign-up sheet will now update itself every night.', 'Meetings', 10);
}

// ---------- What runs automatically ----------

function nightly() { refresh(); }

/** A student (or you) edited the sign-up sheet. */
function onStudentEdit(e) {
  if (e && e.range && e.range.getSheet().getName() !== SIGNUP_TAB) return;
  const who = e && e.user ? String(e.user.getEmail ? e.user.getEmail() : e.user) : '';
  const changes = withLock_(() => syncLog_(who));
  if (!changes.length || who === Session.getEffectiveUser().getEmail()) return;
  const cfg = settings_();
  if (/^n/i.test(cfg['Email alerts'] || 'Yes')) return;
  sendAlert_(cfg, changes, who);
}

/** You edited this private file: push schedule changes out to students. */
function onPrivateEdit(e) {
  const sheet = e.range.getSheet();
  const tab = sheet.getName();
  if (['Changes', 'Weekly Schedule', 'Calendar', 'Settings'].indexOf(tab) < 0) return;
  if (tab === 'Changes' && e.range.getNumRows() === 1) {
    const row = sheet.getRange(e.range.getRow(), 1, 1, 3).getValues()[0];
    const filled = row.filter(v => v !== '').length;
    if (filled > 0 && filled < 3) return; // still typing this row
  }
  refresh();
}

/** Save what is on the sheet to the Log, then redraw the sheet around today. */
function refresh() {
  withLock_(() => {
    syncLog_('');
    SpreadsheetApp.flush();
    const cfg = settings_();
    const count = Math.min(10, Math.max(1, Number(cfg['School days shown']) || 5));
    const setting = cfg['Past school days shown'];
    const past = Math.min(5, Math.max(0, setting === undefined || setting === '' ? 2 : Number(setting) || 0));
    const days = shownDays_(past, count);
    if (!days.some(d => !d.past)) throw new Error('No upcoming school days found. Add new dates to the Calendar tab.');
    const names = activeNames_();
    const grid = buildGrid_(days, scheduleFor_(days), names, cfg['Message at the top'] || '');
    draw_(grid, days);
    warnAboutConflicts_(cfg, grid.conflicts);
  });
}

// ---------- Reading the private tabs ----------

function rows_(tab, cols) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(tab);
  if (!sheet) throw new Error('The "' + tab + '" tab is missing.');
  const last = sheet.getLastRow();
  return last < 2 ? [] : sheet.getRange(2, 1, last - 1, cols).getValues();
}

function settings_() {
  const out = {};
  rows_('Settings', 2).forEach(r => { if (r[0]) out[String(r[0]).trim()] = r[1] === '' ? '' : String(r[1]).trim(); });
  return out;
}

function studentBook_() {
  const link = settings_()['Student sheet link'];
  if (!link) throw new Error('Paste the student sheet link into the Settings tab first.');
  return SpreadsheetApp.openByUrl(link);
}

function tz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone(); }
function dayKey_(d) { return d instanceof Date ? Utilities.formatDate(d, tz_(), 'yyyy-MM-dd') : ''; }
function toDate_(key) { return Utilities.parseDate(key, tz_(), 'yyyy-MM-dd'); }

function shownDays_(past, count) {
  const today = dayKey_(new Date());
  const all = rows_('Calendar', 4)
    .map(r => ({ key: dayKey_(r[0]), letter: String(r[2]).trim().toUpperCase(), note: String(r[3]).trim() }))
    .filter(d => d.key && d.letter)
    .sort((a, b) => a.key < b.key ? -1 : 1);
  const before = all.filter(d => d.key < today), ahead = all.filter(d => d.key >= today);
  return before.slice(Math.max(0, before.length - past)).concat(ahead.slice(0, count)).map(d => {
    d.past = d.key < today;
    d.weekday = Utilities.formatDate(toDate_(d.key), tz_(), 'EEEE');
    return d;
  });
}

/** For each day and slot: { header, status, text }. Status is Free, Maybe, Busy or Out. */
function scheduleFor_(days) {
  const weekly = rows_('Weekly Schedule', 4);
  const changes = rows_('Changes', 4);
  return days.map(day => {
    const dayName = { M: 'Maroon', G: 'Gold' }[day.letter] || '';
    return SLOTS.map(slot => {
      const cell = { header: slot.header || '', status: 'Busy', text: '' };
      if (slot.m) cell.header = dayName ? 'Period ' + (dayName === 'Maroon' ? slot.m : slot.g) : 'Special schedule';
      if (slot.m && !dayName) cell.text = 'Ask me about this time';
      weekly.forEach(r => {
        const applies = ['Every day', dayName, day.weekday].indexOf(String(r[0]).trim()) >= 0;
        if (r[0] && applies && String(r[1]).trim() === slot.key && (dayName || !slot.m)) {
          cell.status = String(r[2]).trim(); cell.text = String(r[3]).trim();
        }
      });
      // Whole-day changes first, so a change for one slot can override them.
      ['All day', slot.key].forEach(target => changes.forEach(r => {
        if (dayKey_(r[0]) === day.key && String(r[1]).trim() === target && r[2]) {
          cell.status = String(r[2]).trim();
          cell.text = String(r[3]).trim() || (cell.status === 'Out' ? 'Mr. Lucki is out' : cell.status === 'Busy' ? 'Not available' : '');
        }
      }));
      return cell;
    });
  });
}

// ---------- The Log ----------
// Columns: Date, Day, Time, Name, Status, Signed up, Account, Key

function slotRow_(index) { // first row (1-based) of a slot's header
  let row = HEADER_ROWS + 1;
  for (let i = 0; i < index; i++) row += SLOTS[i].lines + 2;
  return row;
}
function totalRows_() { return slotRow_(SLOTS.length) - 1; }

function clean_(text) { // plain text only, never a formula
  return String(text).replace(/\s+/g, ' ').trim().replace(/^[=+\-@'\s]+/, '');
}

function statusFromColor_(hex) {
  const m = /^#(..)(..)(..)$/.exec(hex || '');
  if (!m || hex.toLowerCase() === COLORS.out) return ''; // the red of an "I'm out" block is not a no-show
  const [r, g, b] = [1, 2, 3].map(i => parseInt(m[i], 16) / 255);
  const max = Math.max(r, g, b), diff = max - Math.min(r, g, b);
  if (diff < 0.12) return '';
  let hue = max === r ? ((g - b) / diff) % 6 : max === g ? (b - r) / diff + 2 : (r - g) / diff + 4;
  hue = (hue * 60 + 360) % 360;
  if (hue >= 75 && hue <= 170) return 'Showed up';
  if (hue >= 40 && hue < 75) return 'Seen';
  if (hue <= 15 || hue >= 345) return 'No-show';
  return '';
}

/** Everything now written on the sign-up sheet, by key "date|slot|line". */
function readSheet_() {
  const sheet = studentBook_().getSheetByName(SIGNUP_TAB);
  const out = { days: {}, names: {} };
  if (!sheet || sheet.getLastRow() < HEADER_ROWS) return out;
  const width = sheet.getLastColumn();
  const range = sheet.getRange(1, 1, Math.min(totalRows_(), sheet.getMaxRows()), width);
  const text = range.getDisplayValues(), fills = range.getBackgrounds();
  const dates = sheet.getRange(4, 1, 1, width).getValues()[0];
  dates.forEach((d, c) => {
    const date = dayKey_(d);
    if (!date) return;
    out.days[date] = text[1][c];
    SLOTS.forEach((slot, s) => {
      const top = slotRow_(s);
      for (let i = 0; i < slot.lines; i++) {
        const r = top + 1 + i; // 0-based row of this name line
        const name = text[r] ? clean_(text[r][c]) : '';
        if (name) out.names[[date, slot.key, i + 1].join('|')] = { name: name, status: statusFromColor_(fills[r][c]), header: text[top - 1][c] };
      }
    });
  });
  return out;
}

function similar_(a, b) { // a typo fix, rather than a different student
  a = a.toLowerCase(); b = b.toLowerCase();
  return a.indexOf(b) >= 0 || b.indexOf(a) >= 0 || a.slice(0, 4) === b.slice(0, 4);
}

/** Bring the Log up to date with the sheet. Returns what was added, changed or removed. */
function syncLog_(who) {
  const now = readSheet_();
  const log = SpreadsheetApp.getActive().getSheetByName('Log');
  const old = rows_('Log', 8);
  const active = {};
  old.forEach((r, i) => { if (r[7] && r[4] !== 'Removed') active[r[7]] = i; });
  const changes = [], added = [];
  const setCell = (i, col, v) => log.getRange(i + 2, col).setValue(v);

  Object.keys(active).forEach(key => {
    const date = key.split('|')[0];
    if (!(date in now.days)) return; // not on the sheet now, so leave its history alone
    const i = active[key], row = old[i], cell = now.names[key];
    if (cell && (cell.name === row[3] || similar_(cell.name, String(row[3])))) {
      if (cell.name !== row[3]) { setCell(i, 4, cell.name); changes.push({ type: 'Changed', key: key, name: cell.name, header: row[2] }); }
      if (cell.status && cell.status !== row[4]) setCell(i, 5, cell.status);
    } else {
      setCell(i, 5, 'Removed');
      changes.push({ type: 'Removed', key: key, name: row[3], header: row[2] });
      delete active[key];
    }
  });

  Object.keys(now.names).forEach(key => {
    if (key in active) return;
    const cell = now.names[key], date = key.split('|')[0];
    added.push([toDate_(date), now.days[date], cell.header, cell.name, cell.status || 'Signed up', new Date(), who || '', key]);
    changes.push({ type: 'Added', key: key, name: cell.name, header: cell.header });
  });
  appendToLog_(log, added);
  return changes;
}

function appendToLog_(log, rows) {
  if (!rows.length) return;
  const start = log.getLastRow() + 1, short = start + rows.length - 1 - log.getMaxRows();
  if (short > 0) log.insertRowsAfter(log.getMaxRows(), short + 200);
  log.getRange(start, 1, rows.length, 8).setValues(rows);
}

function activeNames_() {
  const out = {};
  rows_('Log', 8).forEach(r => {
    if (r[7] && r[4] !== 'Removed') out[r[7]] = { name: clean_(r[3]), status: r[4], account: r[6] };
  });
  return out;
}

// ---------- Drawing the sign-up sheet ----------

function buildGrid_(days, schedule, names, message) {
  const rows = totalRows_(), cols = days.length;
  const make = v => Array.from({ length: rows }, () => Array(cols).fill(v));
  const g = { values: make(''), fills: make(COLORS.white), fonts: make('#000000'), sizes: make(12), bold: make('normal'),
              open: [], hidden: [], conflicts: [], rows: rows, cols: cols };
  const put = (r, c, v, fill, font, size, bold) => {
    g.values[r - 1][c] = v; g.fills[r - 1][c] = fill; g.fonts[r - 1][c] = font || '#000000';
    g.sizes[r - 1][c] = size || 12; g.bold[r - 1][c] = bold ? 'bold' : 'normal';
  };
  g.values[0][0] = message;

  days.forEach((day, c) => {
    const col = String.fromCharCode(65 + c);
    put(2, c, { M: 'Maroon', G: 'Gold' }[day.letter] || day.letter, day.past ? COLORS.past : COLORS.maroon, day.letter === 'G' && !day.past ? '#ffd966' : '#ffffff', day.past ? 14 : 18, true);
    put(3, c, '=IF(' + col + '4=TODAY(),"Today, ","")&TEXT(' + col + '4,"ddd")', day.past ? COLORS.pastLine : COLORS.day, '', 12, true);
    put(4, c, toDate_(day.key), COLORS.white, '', 12, true);
    put(5, c, day.note, COLORS.white, '#990000', 10, true);
  });

  SLOTS.forEach((slot, s) => {
    const top = slotRow_(s);
    let canHide = true;
    days.forEach((day, c) => {
      const info = schedule[c][s];
      const isOpen = !day.past && (info.status === 'Free' || info.status === 'Maybe');
      const fill = day.past ? COLORS.pastLine : { Free: COLORS.white, Maybe: COLORS.maybe, Out: COLORS.out }[info.status] || COLORS.busy;
      const font = fill === COLORS.busy || fill === COLORS.out ? '#ffffff' : '#000000';
      put(top, c, day.past ? info.header.replace(/ \d+:\d+-\d+:\d+$/, '') : info.header, day.past ? COLORS.pastLine : COLORS.slot, '', 12, true);
      put(top + 1, c, day.past ? '' : info.text || (isOpen ? "I'm free" : ''), fill, font, 11);
      if (isOpen) { g.open.push([top + 2, c + 1, slot.lines]); canHide = false; }
      for (let i = 0; i < slot.lines; i++) {
        const key = [day.key, slot.key, i + 1].join('|'), n = names[key];
        put(top + 2 + i, c, n ? n.name : '', n ? STATUS_COLORS[n.status] || COLORS.white : isOpen ? COLORS.white : fill, '#000000', 12);
        if (n) {
          canHide = false;
          if (!isOpen && !day.past && (n.status === 'Signed up' || n.status === 'Seen')) {
            g.conflicts.push({ key: key, name: n.name, account: n.account, header: info.header });
          }
        }
      }
    });
    if (canHide) g.hidden.push([top + 2, slot.lines]);
  });
  return g;
}

function draw_(g, days) {
  const book = studentBook_();
  const sheet = book.getSheetByName(SIGNUP_TAB) || book.insertSheet(SIGNUP_TAB, 0);
  sheet.setFrozenRows(0);
  if (sheet.getMaxRows() < g.rows) sheet.insertRowsAfter(sheet.getMaxRows(), g.rows - sheet.getMaxRows());
  if (sheet.getMaxColumns() < g.cols) sheet.insertColumnsAfter(sheet.getMaxColumns(), g.cols - sheet.getMaxColumns());
  const everything = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns());
  everything.breakApart();
  sheet.showRows(1, sheet.getMaxRows());
  sheet.clear();
  if (sheet.getMaxRows() > g.rows) sheet.deleteRows(g.rows + 1, sheet.getMaxRows() - g.rows);
  if (sheet.getMaxColumns() > g.cols) sheet.deleteColumns(g.cols + 1, sheet.getMaxColumns() - g.cols);

  const range = sheet.getRange(1, 1, g.rows, g.cols);
  range.setNumberFormat('@');
  sheet.getRange(3, 1, 1, g.cols).setNumberFormat('General');
  sheet.getRange(4, 1, 1, g.cols).setNumberFormat('mmmm d');
  range.setValues(g.values).setBackgrounds(g.fills).setFontColors(g.fonts).setFontSizes(g.sizes).setFontWeights(g.bold)
    .setFontFamily('Arial').setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true)
    .setBorder(true, true, true, true, true, true, '#b7b7b7', SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange(1, 1, 1, g.cols).merge();
  days.forEach((d, c) => sheet.setColumnWidth(c + 1, d.past ? 160 : 190));
  sheet.setRowHeights(1, g.rows, 28);
  sheet.setRowHeight(1, 64);
  SLOTS.forEach((slot, s) => {
    const longest = Math.max.apply(null, g.values[slotRow_(s)].map(t => String(t).length));
    sheet.setRowHeight(slotRow_(s) + 1, longest > 50 ? 64 : longest > 26 ? 40 : 28);
  });
  if (days.every(d => !d.note)) sheet.hideRows(5);
  g.hidden.forEach(h => sheet.hideRows(h[0], h[1]));
  sheet.setFrozenRows(4);

  // Lock everything except the name lines in open slots.
  sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(p => p.remove());
  const lock = sheet.protect().setDescription('Only the white name lines can be edited');
  lock.setUnprotectedRanges(g.open.map(o => sheet.getRange(o[0], o[1], o[2], 1)));
  lock.removeEditors(lock.getEditors());
  if (lock.canDomainEdit()) lock.setDomainEdit(false);
}

// ---------- Emails to you ----------

function describe_(key, header) {
  const d = Utilities.formatDate(toDate_(key.split('|')[0]), tz_(), 'EEE, MMM d');
  return d + ', ' + String(header || key.split('|')[1]).replace(/ \d+:\d+-\d+:\d+$/, '').toLowerCase();
}

function sendAlert_(cfg, changes, who) {
  const first = changes[0];
  const word = { Added: '', Changed: 'Changed: ', Removed: 'Removed: ' }[first.type];
  const more = changes.length > 1 ? ' (+' + (changes.length - 1) + ' more)' : '';
  const lines = changes.map(c => c.type + ': ' + c.name + ' (' + describe_(c.key, c.header) + ')');
  MailApp.sendEmail(alertAddress_(cfg), word + first.name + ', ' + describe_(first.key, first.header) + more,
    lines.join('\n') + (who ? '\n\nEdited by ' + who : '') + '\n\n' + cfg['Student sheet link']);
}

function alertAddress_(cfg) { return cfg['Alert email'] || Session.getEffectiveUser().getEmail(); }

/** You marked a time as unavailable, but someone had already signed up for it. Emails once per sign-up. */
function warnAboutConflicts_(cfg, conflicts) {
  const store = PropertiesService.getScriptProperties();
  const warned = JSON.parse(store.getProperty('warned') || '[]');
  const fresh = conflicts.filter(c => warned.indexOf(c.key + '|' + c.name) < 0);
  store.setProperty('warned', JSON.stringify(conflicts.map(c => c.key + '|' + c.name)));
  if (!fresh.length) return;
  MailApp.sendEmail(alertAddress_(cfg), 'Students signed up for a time you are now unavailable',
    'You may want to let them know:\n\n' + fresh.map(c => c.name + ' (' + describe_(c.key, c.header) + ')' + (c.account ? ' ' + c.account : '')).join('\n'));
}

// ---------- Bringing in the old tabs ----------

function importOldTabs() {
  const link = settings_()['Old sign-up sheet link'];
  if (!link) throw new Error('Paste the old sign-up sheet link into the Settings tab first.');
  const added = withLock_(() => {
    const book = SpreadsheetApp.getActive(), log = book.getSheetByName('Log');
    const have = {};
    rows_('Log', 8).forEach(r => { have[r[7]] = true; });
    const now = new Date(), startYear = now.getFullYear() - (now.getMonth() < 6 ? 1 : 0);
    const out = [];
    SpreadsheetApp.openByUrl(link).getSheets().forEach(sheet => {
      if (/template/i.test(sheet.getName()) || sheet.getName() === SIGNUP_TAB || sheet.getLastRow() < 5) return;
      const range = sheet.getRange(1, 1, Math.min(60, sheet.getLastRow()), sheet.getLastColumn());
      const text = range.getDisplayValues(), fills = range.getBackgrounds();
      for (let c = 0; c < text[0].length; c++) {
        const m = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{1,2})$/.exec(text[3][c].trim());
        if (!m) continue;
        const month = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]) / 3;
        const date = new Date(month < 6 ? startYear + 1 : startYear, month, Number(m[2]));
        let slot = '';
        for (let r = 4; r < text.length; r++) {
          const t = clean_(text[r][c]);
          if (/^(before school|after school|period \d+)/i.test(t)) { slot = t; continue; }
          if (!slot || t.length < 2 || isLabel_(t)) continue;
          const key = ['old', sheet.getName(), r + 1, c + 1].join('|');
          if (have[key]) continue;
          out.push([date, text[1][c], slot, t, statusFromColor_(fills[r][c]) || 'Signed up', '', '', key]);
        }
      }
    });
    appendToLog_(log, out);
    return out.length;
  });
  SpreadsheetApp.getActive().toast(added + ' past sign-ups added to the Log.', 'Meetings', 10);
}

function isLabel_(t) {
  return /^\d{3}$|^dept meeting|^you can try|^lunch$|^potential sub|^in my office|^find me|^gaming club|^room \d|^mr\.? lucki|^should be available|^in science help/i.test(t);
}

// ---------- Helper ----------

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}
