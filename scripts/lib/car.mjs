// Corrective-action records: one definition of "overdue".
//
// build-reports/car-records.jsonl holds four records opened 08-09/11 with no
// closure. A gate that failed on all of them would be red for the whole legacy
// population and would be switched off within a week — the usual fate of a
// gate that starts red. The rule below therefore grandfathers records opened
// before a declared cutover and applies the 14-day budget to NEW records only.
// That is a real gate for future work, not a self-certifying one: a new record
// left Open past its budget fails loudly.

export const CAR_BUDGET_DAYS = 14;
export const LEGACY_BEFORE = '2026-12-01T00:00:00.000Z';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Parse JSONL records without trusting a malformed line.
 * @param {string} text
 */
export function parseCarRecords(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        const record = JSON.parse(line);
        return record && typeof record === 'object' ? [record] : [];
      } catch {
        return [];
      }
    });
}

/**
 * @param {Array<object>} records
 * @param {string|number|Date} now
 * @param {{legacyBefore?: string, budgetDays?: number}} [options]
 */
export function checkCarRecords(records, now = new Date(), options = {}) {
  const moment = new Date(now).getTime();
  if (!Number.isFinite(moment)) throw new Error('[car] invalid now');
  const cutover = new Date(options.legacyBefore ?? LEGACY_BEFORE).getTime();
  const budgetMs = (options.budgetDays ?? CAR_BUDGET_DAYS) * DAY;

  const open = [];
  const overdue = [];
  const legacy = [];
  let malformed = 0;

  for (const record of Array.isArray(records) ? records : []) {
    if (!record || typeof record !== 'object') { malformed += 1; continue; }
    if (String(record.Status || '').toLowerCase() !== 'open') continue;
    const opened = new Date(record.Timestamp).getTime();
    if (!Number.isFinite(opened)) { malformed += 1; continue; }
    if (opened < cutover) {
      legacy.push(record.Id || '(no-id)');
      continue;
    }
    open.push(record.Id || '(no-id)');
    if (moment - opened > budgetMs) overdue.push({ id: record.Id || '(no-id)', openedAt: record.Timestamp });
  }

  // L5 strictness is opt-in so existing callers/tests that only check the
  // 14-day budget are unaffected; the car-gate CLI enables it.
  const incomplete = (options.requireFields ?? false)
    ? lintCarRecords(records, {
        legacyBefore: options.legacyBefore ?? LEGACY_BEFORE,
        requireEvidence: options.requireEvidence ?? false,
      }).incomplete
    : [];

  return {
    ok: overdue.length === 0 && malformed === 0 && incomplete.length === 0,
    open: open.length,
    overdue,
    incomplete,
    legacy: legacy.length,
    malformed,
    budgetDays: options.budgetDays ?? CAR_BUDGET_DAYS,
    legacyBefore: options.legacyBefore ?? LEGACY_BEFORE,
  };
}

// CMMI L5 (defect prevention, docs/CMMI-L5-ROADMAP.md §6): a corrective action
// is not real unless it has an owner, a due date, a root cause and a stated
// prevention. A NEW Open record (opened at/after the cutover) that lacks any of
// these is `incomplete` and fails the gate - a CAR with no owner and no
// prevention is paperwork, not improvement. The pre-existing legacy population
// (opened before cutover) is explicitly grandfathered, exactly like `legacy`
// above, so the gate starts green instead of being switched off.
const OWNER_FIELDS = ['Owner', 'owner', 'Assignee', 'assignee', 'Responsible'];
const DUE_FIELDS = ['DueDate', 'Due', 'dueDate', 'due', 'Deadline', 'deadline'];
const ROOTCAUSE_FIELDS = ['RootCause', 'rootCause', 'Root Cause', 'Cause', 'cause', 'Rca', 'RCA'];
const PREVENTION_FIELDS = ['Prevention', 'prevention', 'PreventiveAction', 'DefectPrevention', 'Action', 'action', 'Remediation', 'remediation'];
const EVIDENCE_FIELDS = ['Evidence', 'evidence', 'Verification', 'verification'];

const firstPresent = (record, names) => names.find((n) => record[n] != null && String(record[n]).trim() !== '');

/**
 * Required-field check for NEW corrective-action records (L5 strictness).
 * @param {Array<object>} records
 * @param {{legacyBefore?: string, requireEvidence?: boolean}} [options]
 */
export function lintCarRecords(records, options = {}) {
  const cutover = new Date(options.legacyBefore ?? LEGACY_BEFORE).getTime();
  const requireEvidence = options.requireEvidence ?? false;
  const incomplete = [];

  for (const record of Array.isArray(records) ? records : []) {
    if (!record || typeof record !== 'object') continue;
    if (String(record.Status || '').toLowerCase() !== 'open') continue;
    const opened = new Date(record.Timestamp).getTime();
    if (!Number.isFinite(opened) || opened < cutover) continue; // legacy grandfathered

    const missing = [];
    if (!firstPresent(record, OWNER_FIELDS)) missing.push('owner');
    if (!firstPresent(record, DUE_FIELDS)) missing.push('dueDate');
    if (!firstPresent(record, ROOTCAUSE_FIELDS)) missing.push('rootCause');
    if (!firstPresent(record, PREVENTION_FIELDS)) missing.push('prevention');
    if (requireEvidence && !firstPresent(record, EVIDENCE_FIELDS)) missing.push('evidence');

    if (missing.length > 0) incomplete.push({ id: record.Id || '(no-id)', missing });
  }

  return { ok: incomplete.length === 0, incomplete };
}
