export type MetricName = "rmse" | "mae";
export type RequestedClaim = "overall" | "feature" | "event";

export type AuditRow = {
  rowId: string;
  observed: number;
  selected: number;
  baseline: number;
  blockId: string;
  full?: number;
  restricted?: number;
  eventLabel?: boolean;
};

export type ValidationResult = {
  rows: AuditRow[];
  headers: string[];
  mappings: Record<string, string>;
  errors: string[];
  warnings: string[];
  blockCount: number;
};

export type ModuleResult = {
  status: "PASS" | "DOES_NOT_PASS" | "NOT_REQUESTED";
  estimate?: number;
  leftMetric?: number;
  rightMetric?: number;
  ci95?: [number, number];
  reasonCode: string;
  bootstrap?: number[];
};

export type EventResult = {
  status: "PASS" | "DOES_NOT_PASS" | "NOT_REQUESTED";
  reasonCode: string;
  tailError: { pass: boolean; estimate?: number; ci95?: [number, number] };
  rankRecovery: { pass: boolean; selected: number; baseline: number };
  topKRecovery: { pass: boolean; recovery: number; chance: number; k: number };
};

export type AuditResult = {
  schemaVersion: "claim-audit-result-v1";
  runId: string;
  completedAt: string;
  rowCount: number;
  blockCount: number;
  metric: MetricName;
  replicates: number;
  seed: number;
  requestedClaim: RequestedClaim;
  highestPermittedClaim: "model_descriptive_only" | "overall_predictive_only" | "feature_specific_reliance" | "event_recovery";
  primaryReasonCode: string;
  modules: { A: ModuleResult; B: ModuleResult; E: EventResult; D: { status: "DIAGNOSTIC_ONLY"; affectsVerdict: false } };
  warnings: string[];
  rows: AuditRow[];
};

export type AuditConfig = {
  metric: MetricName;
  replicates: number;
  seed: number;
  topK: number;
  requestedClaim: RequestedClaim;
};

const REQUIRED = ["row_id", "observed_target", "selected_prediction", "baseline_prediction", "block_id"];
const ROLE_ALIASES: Record<string, string[]> = {
  row_id: ["row_id", "date", "period"],
  observed_target: ["observed_target", "observed_demand", "target"],
  selected_prediction: ["selected_prediction", "calendar_forecast_prediction"],
  baseline_prediction: ["baseline_prediction", "naive_train_mean_prediction"],
  block_id: ["block_id", "date", "period"],
  full_prediction: ["full_prediction", "calendar_forecast_prediction"],
  restricted_prediction: ["restricted_prediction", "calendar_prediction"],
  event_label: ["event_label"],
};

export function parseAndValidateCsv(text: string): ValidationResult {
  const matrix = parseCsv(text);
  if (matrix.length < 2) return { rows: [], headers: matrix[0] ?? [], mappings: {}, errors: ["CSV must contain a header and at least one data row."], warnings: [], blockCount: 0 };
  const headers = matrix[0].map((header) => header.trim().toLowerCase());
  const errors: string[] = [];
  const warnings: string[] = [];
  const mappings = Object.fromEntries(Object.entries(ROLE_ALIASES).flatMap(([role, aliases]) => {
    const source = aliases.find((alias) => headers.includes(alias));
    return source ? [[role, source]] : [];
  }));
  const missing = REQUIRED.filter((name) => !mappings[name]);
  if (missing.length) errors.push(`Missing required columns: ${missing.join(", ")}.`);
  const hasFull = Boolean(mappings.full_prediction);
  const hasRestricted = Boolean(mappings.restricted_prediction);
  if (hasFull !== hasRestricted) errors.push("Module B requires both full_prediction and restricted_prediction.");
  if (!hasFull && !hasRestricted) warnings.push("Module B columns are absent; the verdict cannot exceed overall predictive claim.");
  const hasEvent = Boolean(mappings.event_label);
  if (!hasEvent) warnings.push("event_label is absent; Module E will not pass an event-recovery request.");
  const aliasesUsed = Object.entries(mappings).filter(([role, source]) => role !== source);
  if (aliasesUsed.length) warnings.push(`AUTO_MAPPED: ${aliasesUsed.map(([role, source]) => `${source} → ${role}`).join(", ")}.`);
  if (errors.length) return { rows: [], headers, mappings, errors, warnings, blockCount: 0 };

  const index = Object.fromEntries(Object.entries(mappings).map(([role, source]) => [role, headers.indexOf(source)]));
  const ids = new Set<string>();
  const rows: AuditRow[] = [];
  matrix.slice(1).forEach((cells, rowIndex) => {
    if (cells.every((cell) => cell.trim() === "")) return;
    const displayRow = rowIndex + 2;
    const rowId = value(cells, index.row_id).trim();
    const blockId = value(cells, index.block_id).trim();
    if (!rowId) errors.push(`Row ${displayRow}: row_id is blank.`);
    else if (ids.has(rowId)) errors.push(`Row ${displayRow}: duplicate row_id "${rowId}".`);
    ids.add(rowId);
    if (!blockId) errors.push(`Row ${displayRow}: block_id is blank.`);
    const observed = finite(value(cells, index.observed_target), "observed_target", displayRow, errors);
    const selected = finite(value(cells, index.selected_prediction), "selected_prediction", displayRow, errors);
    const baseline = finite(value(cells, index.baseline_prediction), "baseline_prediction", displayRow, errors);
    const full = hasFull ? finite(value(cells, index.full_prediction), "full_prediction", displayRow, errors) : undefined;
    const restricted = hasRestricted ? finite(value(cells, index.restricted_prediction), "restricted_prediction", displayRow, errors) : undefined;
    const eventLabel = hasEvent ? booleanValue(value(cells, index.event_label), displayRow, errors) : undefined;
    rows.push({ rowId, observed, selected, baseline, blockId, full, restricted, eventLabel });
  });

  const blockCount = new Set(rows.map((row) => row.blockId)).size;
  if (rows.length < 3) errors.push("At least 3 paired rows are required.");
  if (blockCount < 2) errors.push("At least 2 distinct bootstrap blocks are required.");
  else if (blockCount < 20) warnings.push(`LOW_BLOCK_COUNT: only ${blockCount} bootstrap blocks were found.`);
  if (rows.every((row) => row.observed === rows[0]?.observed)) warnings.push("Observed targets are constant; interpret error metrics cautiously.");
  return { rows: errors.length ? [] : rows, headers, mappings, errors, warnings, blockCount };
}

export function runAudit(rows: AuditRow[], input: AuditConfig, warnings: string[] = []): AuditResult {
  const config = { ...input, replicates: Math.max(200, Math.min(10000, Math.round(input.replicates))), topK: Math.max(1, Math.round(input.topK)) };
  const moduleA = compare(rows, (row) => row.selected, (row) => row.baseline, config, config.seed);
  moduleA.reasonCode = moduleA.status === "PASS" ? "A_CI_BELOW_ZERO" : "A_CI_NOT_BELOW_ZERO";

  const hasB = rows.every((row) => Number.isFinite(row.full) && Number.isFinite(row.restricted));
  const moduleB = hasB
    ? compare(rows, (row) => row.full as number, (row) => row.restricted as number, config, config.seed + 101)
    : { status: "DOES_NOT_PASS" as const, reasonCode: "B_INPUTS_MISSING" };
  moduleB.reasonCode = hasB ? (moduleB.status === "PASS" ? "B_CI_BELOW_ZERO" : "B_CI_NOT_BELOW_ZERO") : "B_INPUTS_MISSING";

  const moduleE = config.requestedClaim === "event" ? evaluateEvents(rows, config) : notRequestedEvent();
  let highestPermittedClaim: AuditResult["highestPermittedClaim"];
  let primaryReasonCode: string;
  if (moduleA.status !== "PASS") {
    highestPermittedClaim = "model_descriptive_only";
    primaryReasonCode = moduleA.reasonCode;
  } else if (config.requestedClaim === "overall") {
    highestPermittedClaim = "overall_predictive_only";
    primaryReasonCode = "A_PASS";
  } else if (moduleB.status !== "PASS") {
    highestPermittedClaim = "overall_predictive_only";
    primaryReasonCode = moduleB.reasonCode;
  } else if (config.requestedClaim !== "event") {
    highestPermittedClaim = "feature_specific_reliance";
    primaryReasonCode = "A_B_PASS";
  } else if (moduleE.status !== "PASS") {
    highestPermittedClaim = "feature_specific_reliance";
    primaryReasonCode = moduleE.reasonCode;
  } else {
    highestPermittedClaim = "event_recovery";
    primaryReasonCode = "A_B_E_PASS";
  }

  return {
    schemaVersion: "claim-audit-result-v1",
    runId: `run_${Date.now().toString(36)}`,
    completedAt: new Date().toISOString(),
    rowCount: rows.length,
    blockCount: new Set(rows.map((row) => row.blockId)).size,
    metric: config.metric,
    replicates: config.replicates,
    seed: config.seed,
    requestedClaim: config.requestedClaim,
    highestPermittedClaim,
    primaryReasonCode,
    modules: { A: moduleA, B: moduleB, E: moduleE, D: { status: "DIAGNOSTIC_ONLY", affectsVerdict: false } },
    warnings,
    rows,
  };
}

function compare(rows: AuditRow[], left: (row: AuditRow) => number, right: (row: AuditRow) => number, config: AuditConfig, seed: number): ModuleResult {
  const leftMetric = metric(rows, left, config.metric);
  const rightMetric = metric(rows, right, config.metric);
  const estimate = leftMetric - rightMetric;
  const bootstrap = blockBootstrap(rows, left, right, config.metric, config.replicates, seed);
  const ci95: [number, number] = [quantile(bootstrap, 0.025), quantile(bootstrap, 0.975)];
  return { status: ci95[1] < 0 ? "PASS" : "DOES_NOT_PASS", estimate, leftMetric, rightMetric, ci95, reasonCode: "", bootstrap };
}

function evaluateEvents(rows: AuditRow[], config: AuditConfig): EventResult {
  const eventRows = rows.filter((row) => row.eventLabel === true);
  if (!eventRows.length) return { status: "DOES_NOT_PASS", reasonCode: "E_EVENT_LABEL_MISSING", tailError: { pass: false }, rankRecovery: { pass: false, selected: 0, baseline: 0 }, topKRecovery: { pass: false, recovery: 0, chance: 0, k: 0 } };
  let tail: ModuleResult | null = null;
  if (new Set(eventRows.map((row) => row.blockId)).size >= 2) tail = compare(eventRows, (row) => row.selected, (row) => row.baseline, config, config.seed + 202);
  const tailError = { pass: tail?.status === "PASS", estimate: tail?.estimate, ci95: tail?.ci95 };
  const selectedRank = spearman(rows.map((row) => row.observed), rows.map((row) => row.selected));
  const baselineRank = spearman(rows.map((row) => row.observed), rows.map((row) => row.baseline));
  const rankRecovery = { pass: selectedRank > baselineRank, selected: selectedRank, baseline: baselineRank };
  const k = Math.min(config.topK, eventRows.length, rows.length);
  const actual = new Set(eventRows.slice().sort((a, b) => a.observed - b.observed).slice(0, k).map((row) => row.rowId));
  const predicted = rows.slice().sort((a, b) => a.selected - b.selected).slice(0, k);
  const recovery = predicted.filter((row) => actual.has(row.rowId)).length / Math.max(1, k);
  const chance = eventRows.length / rows.length;
  const topKRecovery = { pass: recovery > chance, recovery, chance, k };
  const checks = [tailError.pass, rankRecovery.pass, topKRecovery.pass];
  const reasonCode = !tailError.pass ? "E_TAIL_ERROR_FAIL" : !rankRecovery.pass ? "E_RANK_FAIL" : !topKRecovery.pass ? "E_TOPK_FAIL" : "E_ALL_CHECKS_PASS";
  return { status: checks.every(Boolean) ? "PASS" : "DOES_NOT_PASS", reasonCode, tailError, rankRecovery, topKRecovery };
}

function notRequestedEvent(): EventResult {
  return { status: "NOT_REQUESTED", reasonCode: "E_NOT_REQUESTED", tailError: { pass: false }, rankRecovery: { pass: false, selected: 0, baseline: 0 }, topKRecovery: { pass: false, recovery: 0, chance: 0, k: 0 } };
}

function blockBootstrap(rows: AuditRow[], left: (row: AuditRow) => number, right: (row: AuditRow) => number, metricName: MetricName, replicates: number, seed: number): number[] {
  const groups = new Map<string, AuditRow[]>();
  rows.forEach((row) => groups.set(row.blockId, [...(groups.get(row.blockId) ?? []), row]));
  const blocks = [...groups.values()];
  const random = mulberry32(seed >>> 0);
  const output: number[] = [];
  for (let replicate = 0; replicate < replicates; replicate += 1) {
    const sample: AuditRow[] = [];
    for (let index = 0; index < blocks.length; index += 1) sample.push(...blocks[Math.floor(random() * blocks.length)]);
    output.push(metric(sample, left, metricName) - metric(sample, right, metricName));
  }
  return output.sort((a, b) => a - b);
}

function metric(rows: AuditRow[], prediction: (row: AuditRow) => number, name: MetricName): number {
  const errors = rows.map((row) => Math.abs(row.observed - prediction(row)));
  if (name === "mae") return errors.reduce((sum, error) => sum + error, 0) / errors.length;
  return Math.sqrt(errors.reduce((sum, error) => sum + error * error, 0) / errors.length);
}

function spearman(left: number[], right: number[]): number {
  const a = ranks(left);
  const b = ranks(right);
  const meanA = a.reduce((sum, item) => sum + item, 0) / a.length;
  const meanB = b.reduce((sum, item) => sum + item, 0) / b.length;
  let numerator = 0, denominatorA = 0, denominatorB = 0;
  for (let index = 0; index < a.length; index += 1) {
    const da = a[index] - meanA, db = b[index] - meanB;
    numerator += da * db; denominatorA += da * da; denominatorB += db * db;
  }
  return denominatorA && denominatorB ? numerator / Math.sqrt(denominatorA * denominatorB) : 0;
}

function ranks(values: number[]): number[] {
  const sorted = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const output = new Array(values.length);
  let start = 0;
  while (start < sorted.length) {
    let end = start;
    while (end + 1 < sorted.length && sorted[end + 1].value === sorted[start].value) end += 1;
    const rank = (start + end) / 2 + 1;
    for (let index = start; index <= end; index += 1) output[sorted[index].index] = rank;
    start = end + 1;
  }
  return output;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  return rows;
}

function finite(raw: string, field: string, row: number, errors: string[]): number {
  const parsed = Number(raw.trim());
  if (raw.trim() === "" || !Number.isFinite(parsed)) { errors.push(`Row ${row}: ${field} must be a finite number.`); return 0; }
  return parsed;
}

function booleanValue(raw: string, row: number, errors: string[]): boolean {
  const normalized = raw.trim().toLowerCase();
  if (["1", "true", "yes", "y"].includes(normalized)) return true;
  if (["0", "false", "no", "n"].includes(normalized)) return false;
  errors.push(`Row ${row}: event_label must be 0/1 or true/false.`);
  return false;
}

function value(cells: string[], position: number): string { return cells[position] ?? ""; }
function quantile(sorted: number[], probability: number): number {
  const position = (sorted.length - 1) * probability;
  const lower = Math.floor(position), upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}
function mulberry32(seed: number): () => number {
  return () => { seed |= 0; seed = seed + 0x6d2b79f5 | 0; let value = Math.imul(seed ^ seed >>> 15, 1 | seed); value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value; return ((value ^ value >>> 14) >>> 0) / 4294967296; };
}
