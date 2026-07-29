"use client";

import { useMemo, useState } from "react";
import { parseAndValidateCsv, runAudit, type AuditResult, type RequestedClaim, type ValidationResult } from "./audit-engine";

type Section = "projects" | "create" | "results" | "evidence" | "trail" | "method";

const navItems: { id: Section; label: string; icon: string }[] = [
  { id: "projects", label: "Projects", icon: "▦" },
  { id: "create", label: "Create audit", icon: "+" },
  { id: "results", label: "Results", icon: "✓" },
  { id: "evidence", label: "Evidence", icon: "⌁" },
  { id: "trail", label: "Audit trail", icon: "≡" },
  { id: "method", label: "Method & limits", icon: "i" },
];

const roleLabels: Record<string, string> = {
  row_id: "Stable row identifier",
  observed_target: "Locked observed target",
  selected_prediction: "Selected model prediction",
  baseline_prediction: "Prespecified baseline",
  block_id: "Bootstrap unit",
  full_prediction: "Full representation",
  restricted_prediction: "Restricted representation",
  event_label: "Event membership",
};

const projects = [
  { name: "Synthetic event benchmark", domain: "Benchmark study", claim: "Event recovery", status: "Completed", verdict: "Feature-specific reliance", date: "22 Jul 2026", warnings: 1 },
  { name: "PJM demand replication", domain: "Energy demand", claim: "Feature-specific", status: "Completed", verdict: "Feature-specific reliance", date: "18 Jul 2026", warnings: 0 },
  { name: "County resolution check", domain: "Public policy", claim: "Feature-specific", status: "Draft", verdict: "—", date: "14 Jul 2026", warnings: 2 },
];

const demoResult: AuditResult = {
  schemaVersion: "claim-audit-result-v1", runId: "run_demo_01", completedAt: "2026-07-22T10:42:18.000Z",
  rowCount: 2400, blockCount: 24, metric: "rmse", replicates: 2000, seed: 20260722, requestedClaim: "event",
  highestPermittedClaim: "feature_specific_reliance", primaryReasonCode: "E_TOPK_FAIL", warnings: ["LOW_BLOCK_COUNT: 24 bootstrap blocks were found."], rows: [],
  modules: {
    A: { status: "PASS", estimate: -0.42, leftMetric: 1.18, rightMetric: 1.6, ci95: [-0.63, -0.11], reasonCode: "A_CI_BELOW_ZERO", bootstrap: [] },
    B: { status: "PASS", estimate: -0.18, leftMetric: 1.18, rightMetric: 1.36, ci95: [-0.31, -0.04], reasonCode: "B_CI_BELOW_ZERO", bootstrap: [] },
    E: { status: "DOES_NOT_PASS", reasonCode: "E_TOPK_FAIL", tailError: { pass: true, estimate: -0.31, ci95: [-0.51, -0.06] }, rankRecovery: { pass: true, selected: 0.78, baseline: 0.61 }, topKRecovery: { pass: false, recovery: 0.4, chance: 0.25, k: 10 } },
    D: { status: "DIAGNOSTIC_ONLY", affectsVerdict: false },
  },
};

function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function Status({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "pass" | "fail" | "warn" | "neutral" }) {
  return <span className={`status status-${tone}`}><span className="status-dot" />{children}</span>;
}

function ClaimLadder({ compact = false, current = "feature_specific_reliance" }: { compact?: boolean; current?: AuditResult["highestPermittedClaim"] }) {
  const levels = [
    ["event_recovery", "Event-recovery claim", "A + B + E required"],
    ["feature_specific_reliance", "Feature-specific predictive reliance", "A + B required"],
    ["overall_predictive_only", "Overall predictive claim only", "A required"],
    ["model_descriptive_only", "Model-descriptive explanation only", "Always available"],
  ];
  const currentIndex = levels.findIndex(([id]) => id === current);
  return (
    <div className={`ladder ${compact ? "ladder-compact" : ""}`} aria-label="Claim eligibility ladder">
      {levels.map(([id, title, subtitle], index) => (
        <div className={`ladder-step ${index === currentIndex ? "is-current" : ""} ${index < currentIndex ? "is-locked" : ""}`} key={id}>
          <div className="ladder-mark">{index === currentIndex ? "✓" : index < currentIndex ? "×" : "·"}</div>
          <div><strong>{title}</strong><small>{subtitle}</small></div>
        </div>
      ))}
    </div>
  );
}

function Projects({ onOpen, onCreate }: { onOpen: () => void; onCreate: () => void }) {
  return <>
    <header className="page-heading">
      <div><p className="eyebrow">Research workspace</p><h1>Claim eligibility audits</h1><p>Decide how far an explanation may be interpreted—before making the claim.</p></div>
      <button className="primary" onClick={onCreate}>＋ New audit</button>
    </header>
    <section className="intro-band">
      <div><span className="intro-number">01</span><h2>Evidence before interpretation.</h2><p>Upload locked observed targets and precomputed predictions. The workbench validates paired rows, tests predictive evidence, and returns the highest claim your data support.</p></div>
      <ClaimLadder compact />
    </section>
    <section className="section-block">
      <div className="section-title"><div><h2>Projects</h2><p>3 projects · 2 completed</p></div><div className="filters"><button className="chip active">All</button><button className="chip">Completed</button><button className="chip">Drafts</button></div></div>
      <div className="project-table" role="table" aria-label="Audit projects">
        <div className="project-row project-head" role="row"><span>Project</span><span>Requested claim</span><span>Status</span><span>Highest permitted</span><span>Updated</span></div>
        {projects.map((project) => <button className="project-row" role="row" key={project.name} onClick={project.status === "Completed" ? onOpen : onCreate}>
          <span><strong>{project.name}</strong><small>{project.domain}</small></span>
          <span>{project.claim}</span><span><Status tone={project.status === "Completed" ? "pass" : "warn"}>{project.status}</Status></span>
          <span className="verdict-cell">{project.verdict}</span><span>{project.date}<small>{project.warnings ? `${project.warnings} warning${project.warnings > 1 ? "s" : ""}` : "No warnings"}</small></span>
        </button>)}
      </div>
    </section>
  </>;
}

function CreateAudit({ onComplete }: { onComplete: (result: AuditResult) => void }) {
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [claim, setClaim] = useState<RequestedClaim>("event");
  const [metric, setMetric] = useState<"rmse" | "mae">("rmse");
  const [replicates, setReplicates] = useState(2000);
  const [seed, setSeed] = useState(20260722);
  const [topK, setTopK] = useState(10);
  const [running, setRunning] = useState(false);
  const steps = ["Define claim", "Upload & map", "Validate", "Configure"];
  const canContinue = step !== 2 || Boolean(validation && validation.rows.length && !validation.errors.length);

  const acceptCsv = (name: string, text: string) => {
    setFile(name);
    setValidation(parseAndValidateCsv(text));
  };
  const loadFile = async (selected?: File) => {
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith(".csv")) {
      setFile(selected.name);
      setValidation({ rows: [], headers: [], mappings: {}, errors: ["Only .csv files are supported."], warnings: [], blockCount: 0 });
      return;
    }
    acceptCsv(selected.name, await selected.text());
  };
  const dropFile = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    void loadFile(event.dataTransfer.files?.[0]);
  };
  const loadExample = async () => {
    const response = await fetch("/sample-audit.csv");
    acceptCsv("sample-audit.csv", await response.text());
  };
  const execute = () => {
    if (!validation?.rows.length || validation.errors.length) return;
    setRunning(true);
    window.setTimeout(() => {
      const result = runAudit(validation.rows, { metric, replicates, seed, topK, requestedClaim: claim }, validation.warnings);
      setRunning(false);
      onComplete(result);
    }, 30);
  };
  const claims: { id: RequestedClaim; title: string; note: string }[] = [
    { id: "overall", title: "Overall predictive claim", note: "Requires Module A" },
    { id: "feature", title: "Feature-specific predictive reliance", note: "Requires Modules A + B" },
    { id: "event", title: "Event-recovery claim", note: "Requires Modules A + B + E" },
  ];
  return <>
    <header className="page-heading"><div><p className="eyebrow">New audit</p><h1>Configure the evidence boundary</h1><p>Audit uploaded predictions. No model training happens here.</p></div><span className="save-state">Runs in this browser</span></header>
    <div className="stepper">{steps.map((label, index) => <button key={label} onClick={() => setStep(index + 1)} className={step === index + 1 ? "active" : step > index + 1 ? "done" : ""}><b>{step > index + 1 ? "✓" : index + 1}</b><span>{label}</span></button>)}</div>
    <section className="setup-grid">
      <div className="setup-main">
        {step === 1 && <div className="form-section"><p className="section-kicker">Step 1 of 4</p><h2>What claim do you want to evaluate?</h2><p className="muted">The requested level sets the evidence gates. A failed gate always lowers the permitted claim.</p>
          <div className="field-grid"><label>Project name<input defaultValue="Uploaded prediction audit" /></label><label>Research domain<input defaultValue="Research study" /></label><label>Target unit<input defaultValue="Target units" /></label><label>Feature family<input defaultValue="Feature family under study" /></label></div>
          <fieldset><legend>Requested claim</legend>{claims.map((item) => <label className="radio-card" key={item.id}><input name="claim" type="radio" checked={claim === item.id} onChange={() => setClaim(item.id)} /><span><strong>{item.title}</strong><small>{item.note}</small></span></label>)}</fieldset>
        </div>}
        {step === 2 && <div className="form-section"><p className="section-kicker">Step 2 of 4</p><h2>Upload locked vectors</h2><p className="muted">Use one CSV with exact row IDs and precomputed prediction columns. Files are processed locally and are not uploaded to a server.</p>
          <label className={`dropzone ${file ? "has-file" : ""} ${dragActive ? "drag-active" : ""}`} onDragEnter={(event) => { event.preventDefault(); setDragActive(true); }} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; setDragActive(true); }} onDragLeave={(event) => { event.preventDefault(); setDragActive(false); }} onDrop={dropFile}><input type="file" accept=".csv,text/csv" onChange={(event) => void loadFile(event.target.files?.[0])} /><span className="drop-icon">⇧</span><strong>{dragActive ? "Release to add this CSV" : file ?? "Drop a CSV here or browse"}</strong><small>{validation ? `${validation.headers.length} columns · ${validation.rows.length || "invalid"} paired rows` : "CSV only · target and predictions must share row_id"}</small></label>
          <div className="upload-tools"><button className="secondary" type="button" onClick={loadExample}>Use working example</button><a href="/sample-audit.csv" download>Download CSV template</a></div>
          {validation?.errors.map((error) => <div className="issue error-issue" key={error}><b>Blocking error</b><p>{error}</p></div>)}
          {validation && !validation.errors.length && <div className="mapping"><div className="mapping-head"><strong>Detected mapping</strong><Status tone="pass">Schema valid</Status></div>{Object.entries(validation.mappings).map(([role, source]) => <div className="map-row" key={role}><code>{source}</code><span>→</span><span>{roleLabels[role] ?? role}</span><b>✓</b></div>)}</div>}
        </div>}
        {step === 3 && <div className="form-section"><p className="section-kicker">Step 3 of 4</p><h2>Validation report</h2><div className="validation-hero"><div><b>{validation?.rows.length ?? 0}</b><span>Paired rows</span></div><div><b>{validation?.blockCount ?? 0}</b><span>Bootstrap blocks</span></div><div><b>{validation?.errors.length ?? 0}</b><span>Blocking errors</span></div><div><b>{validation?.warnings.length ?? 0}</b><span>Warnings</span></div></div>
          {validation && !validation.errors.length ? <div className="issue pass-issue"><b>✓ Schema and pairing checks passed</b><p>Required vectors share identical row IDs. Core values are finite and complete.</p></div> : <div className="issue error-issue"><b>Data is not ready</b><p>Return to Upload & map and provide a valid CSV.</p></div>}
          {validation?.warnings.map((warning) => <div className="issue warn-issue" key={warning}><b>△ Warning</b><p>{warning}</p></div>)}
        </div>}
        {step === 4 && <div className="form-section"><p className="section-kicker">Step 4 of 4</p><h2>Lock the audit protocol</h2><p className="muted">The deterministic seed makes repeated runs with the same data reproducible.</p><div className="field-grid"><label>Primary metric<select value={metric} onChange={(event) => setMetric(event.target.value as "rmse" | "mae")}><option value="rmse">RMSE</option><option value="mae">MAE</option></select></label><label>Confidence level<select><option>95%</option></select></label><label>Bootstrap unit<select><option>block_id</option></select></label><label>Replicates<input type="number" min="200" max="10000" value={replicates} onChange={(event) => setReplicates(Number(event.target.value))} /></label><label>Deterministic seed<input type="number" value={seed} onChange={(event) => setSeed(Number(event.target.value))} /></label><label>Top-k<input type="number" min="1" value={topK} onChange={(event) => setTopK(Number(event.target.value))} /></label></div><div className="locked-rule"><b>Locked pass rule</b><span>Paired error difference passes only when the upper 95% block-bootstrap CI is below zero.</span></div></div>}
        <div className="form-actions"><button className="secondary" disabled={step === 1} onClick={() => setStep(step - 1)}>Back</button>{step < 4 ? <button className="primary" disabled={!canContinue} onClick={() => setStep(step + 1)}>Continue</button> : <button className="primary" disabled={running || !validation?.rows.length || Boolean(validation.errors.length)} onClick={execute}>{running ? "Computing…" : "Run audit →"}</button>}</div>
      </div>
      <aside className="setup-aside"><p className="eyebrow">Requested level</p><ClaimLadder current={claim === "event" ? "event_recovery" : claim === "feature" ? "feature_specific_reliance" : "overall_predictive_only"} /><div className="boundary-note"><strong>Boundary</strong><p>Predictive eligibility is not causal attribution or structural-validity certification.</p></div></aside>
    </section>
  </>;
}

const claimLabels: Record<AuditResult["highestPermittedClaim"], string> = {
  model_descriptive_only: "Model-descriptive explanation only",
  overall_predictive_only: "Overall predictive claim only",
  feature_specific_reliance: "Feature-specific predictive reliance",
  event_recovery: "Event-recovery claim",
};
const number = (value?: number) => value === undefined ? "—" : `${value < 0 ? "−" : ""}${Math.abs(value).toFixed(3)}`;
const interval = (value?: [number, number]) => value ? `[${number(value[0])}, ${number(value[1])}]` : "Not available";

function Results({ onEvidence, result }: { onEvidence: () => void; result: AuditResult }) {
  const eventPasses = [result.modules.E.tailError.pass, result.modules.E.rankRecovery.pass, result.modules.E.topKRecovery.pass].filter(Boolean).length;
  const requiredGates = result.requestedClaim === "event" ? 3 : result.requestedClaim === "feature" ? 2 : 1;
  const passedGates = [result.modules.A.status === "PASS", result.modules.B.status === "PASS", result.modules.E.status === "PASS"].slice(0, requiredGates).filter(Boolean).length;
  const moduleData = [
    { key: "A", title: "Overall predictive adequacy", status: result.modules.A.status === "PASS" ? "passes" : "does not pass", tone: result.modules.A.status === "PASS" ? "pass" : "fail", delta: number(result.modules.A.estimate), ci: interval(result.modules.A.ci95), compare: "Selected vs baseline", code: result.modules.A.reasonCode },
    { key: "B", title: "Feature-family reliance", status: result.modules.B.status === "PASS" ? "passes" : "does not pass", tone: result.modules.B.status === "PASS" ? "pass" : "fail", delta: number(result.modules.B.estimate), ci: interval(result.modules.B.ci95), compare: "Full vs restricted", code: result.modules.B.reasonCode },
    { key: "E", title: "Event recovery", status: result.modules.E.status === "PASS" ? "passes" : result.modules.E.status === "NOT_REQUESTED" ? "not requested" : "does not pass", tone: result.modules.E.status === "PASS" ? "pass" : result.modules.E.status === "NOT_REQUESTED" ? "neutral" : "fail", delta: result.modules.E.status === "NOT_REQUESTED" ? "—" : `${eventPasses} of 3`, ci: result.modules.E.status === "NOT_REQUESTED" ? "Not requested" : `Top-k ${(result.modules.E.topKRecovery.recovery * 100).toFixed(0)}%`, compare: "Tail · rank · top-k", code: result.modules.E.reasonCode },
    { key: "D", title: "Robustness diagnostics", status: "diagnostic only", tone: "neutral", delta: "—", ci: "No verdict effect", compare: "Optional diagnostics", code: "D_DIAGNOSTIC_ONLY" },
  ] as const;
  const explanation = result.highestPermittedClaim === "event_recovery"
    ? "All requested evidence gates pass. The uploaded predictions support the requested event-recovery claim."
    : `The requested claim is limited by ${result.primaryReasonCode}. Failed modules reduce the allowed interpretation.`;
  const exportPayload = { ...result, rows: undefined };
  return <>
    <header className="page-heading result-heading"><div><div className="breadcrumb">Projects / Uploaded prediction audit / <b>{result.runId}</b></div><h1>Audit results</h1><p>Completed {new Date(result.completedAt).toLocaleString()} · Client engine v1.0 · {result.rowCount.toLocaleString()} paired rows</p></div><div className="result-actions"><button className="secondary" onClick={() => download("claim-audit-result.json", JSON.stringify(exportPayload, null, 2), "application/json")}>↓ Export JSON</button><button className="primary" onClick={() => window.print()}>Export report</button></div></header>
    <section className="verdict-hero"><div className="verdict-index">{String(Object.keys(claimLabels).indexOf(result.highestPermittedClaim) + 1).padStart(2, "0")}</div><div className="verdict-copy"><p className="eyebrow">Highest permitted claim</p><h2>{claimLabels[result.highestPermittedClaim]}</h2><p>{explanation}</p><div><Status tone={result.primaryReasonCode.endsWith("PASS") || result.primaryReasonCode === "A_PASS" ? "pass" : "fail"}>Primary reason · {result.primaryReasonCode}</Status><span className="run-id">{result.runId}</span></div></div><div className="verdict-seal"><span>{passedGates} / {requiredGates}</span><small>required gates pass</small></div></section>
    <section className="section-block"><div className="section-title"><div><h2>Decision path</h2><p>Paired {result.metric.toUpperCase()} difference · 95% block-bootstrap interval · {result.replicates.toLocaleString()} replicates</p></div><button className="text-button" onClick={onEvidence}>Explore evidence →</button></div><div className="module-grid">{moduleData.map((m) => <article className={`module-card module-${m.tone}`} key={m.key}><div className="module-top"><span className="module-letter">{m.key}</span><Status tone={m.tone as "pass" | "fail" | "neutral"}>{m.status}</Status></div><h3>{m.title}</h3><p>{m.compare}</p><div className="metric-pair"><div><small>Result</small><strong>{m.delta}</strong></div><div><small>95% CI / check</small><strong>{m.ci}</strong></div></div><div className="reason-line"><code>{m.code}</code><span>↗</span></div></article>)}</div></section>
    <section className="results-lower"><div><div className="section-title"><div><h2>Claim ladder</h2><p>Why the verdict stops here</p></div></div><ClaimLadder current={result.highestPermittedClaim} /></div><div><div className="section-title"><div><h2>Warnings & limitations</h2><p>Carry these into interpretation</p></div></div><div className="limit-list">{result.warnings.map((warning) => <div key={warning}><span>△</span><p><b>Data warning</b><small>{warning}</small></p></div>)}<div><span>i</span><p><b>Predictive, not causal</b><small>This audit does not certify causality, confounding, or distribution validity.</small></p></div><div><span>◇</span><p><b>Module D is diagnostic</b><small>Explanation coherence never promotes the permitted claim.</small></p></div></div></div></section>
  </>;
}

function Evidence({ result }: { result: AuditResult }) {
  const bootstrap = result.modules.A.bootstrap ?? [];
  const points = bootstrap.length ? histogram(bootstrap, 20) : [72, 48, 64, 30, 56, 38, 68, 42, 54, 35, 62, 45, 59, 32, 50, 40, 66, 37, 57, 44];
  const event = result.modules.E;
  const checks = [
    { label: "Tail error", pass: event.tailError.pass, width: event.tailError.pass ? 88 : 35 },
    { label: "Rank recovery", pass: event.rankRecovery.pass, width: Math.max(5, Math.min(100, (event.rankRecovery.selected + 1) * 50)) },
    { label: "Top-k recovery", pass: event.topKRecovery.pass, width: event.topKRecovery.recovery * 100 },
  ];
  const mismatches = result.rows.length ? result.rows.slice().sort((a, b) => Math.abs(b.observed - b.selected) - Math.abs(a.observed - a.selected)).slice(0, 3) : [
    { rowId: "row-1842", observed: 7.42, selected: 9.18, baseline: 10.03, blockId: "demo" },
    { rowId: "row-0917", observed: 12.08, selected: 10.51, baseline: 9.86, blockId: "demo" },
    { rowId: "row-2204", observed: 5.61, selected: 7.02, baseline: 7.44, blockId: "demo" },
  ];
  return <><header className="page-heading"><div><p className="eyebrow">{result.runId} · Evidence</p><h1>Evidence explorer</h1><p>Every estimate is computed from the uploaded paired rows.</p></div><Status tone="neutral">Predictive eligibility only</Status></header>
    <section className="evidence-grid"><div className="chart-panel wide"><div className="panel-head"><div><h2>Module A · paired error difference</h2><p>Selected prediction minus baseline · {result.metric.toUpperCase()}</p></div><strong>Δ {number(result.modules.A.estimate)}</strong></div><div className="distribution" aria-label={`Bootstrap distribution from ${result.replicates} replicates`}><div className="zero-line"><span>0</span></div>{points.map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}<div className="ci-band"><span>{number(result.modules.A.ci95?.[0])}</span><b>95% interval</b><span>{number(result.modules.A.ci95?.[1])}</span></div></div><div className="axis"><span>{number(bootstrap[0] ?? result.modules.A.ci95?.[0])}</span><span>Paired Δ {result.metric.toUpperCase()}</span><span>{number(bootstrap.at(-1) ?? result.modules.A.ci95?.[1])}</span></div></div>
    <div className="chart-panel"><div className="panel-head"><div><h2>Event checks</h2><p>{event.status === "NOT_REQUESTED" ? "Not requested for this run" : "All three are required"}</p></div></div><div className="check-bars">{checks.map((check) => <div className={check.pass ? "" : "failed"} key={check.label}><span>{check.label}</span><b>{event.status === "NOT_REQUESTED" ? "Not requested" : check.pass ? "Pass" : "Does not pass"}</b><i><em style={{width:`${check.width}%`}} /></i></div>)}</div></div>
    <div className="chart-panel"><div className="panel-head"><div><h2>Data integrity</h2><p>Validated run manifest</p></div></div><div className="integrity-stats"><div><strong>{result.rowCount.toLocaleString()}</strong><span>paired rows</span></div><div><strong>{result.blockCount}</strong><span>blocks</span></div><div><strong>0</strong><span>invalid core values</span></div><div><strong>100%</strong><span>row-ID pairing</span></div></div></div></section>
    <section className="section-block"><div className="section-title"><div><h2>Mismatch examples</h2><p>Rows with the largest selected-model absolute error</p></div></div><div className="data-table"><div><b>Row ID</b><b>Observed</b><b>Selected</b><b>Baseline</b><b>|Error|</b></div>{mismatches.map((row) => <div key={row.rowId}><span>{row.rowId}</span><span>{row.observed.toFixed(3)}</span><span>{row.selected.toFixed(3)}</span><span>{row.baseline.toFixed(3)}</span><span>{Math.abs(row.observed - row.selected).toFixed(3)}</span></div>)}</div></section>
  </>;
}

function histogram(values: number[], bins: number): number[] {
  if (!values.length) return [];
  const minimum = values[0], maximum = values[values.length - 1], width = (maximum - minimum) / bins || 1;
  const counts = new Array(bins).fill(0);
  values.forEach((value) => { counts[Math.min(bins - 1, Math.floor((value - minimum) / width))] += 1; });
  const peak = Math.max(...counts);
  return counts.map((count) => Math.max(3, count / peak * 100));
}

function Trail({ result }: { result: AuditResult }) {
  const time = new Date(result.completedAt).toLocaleTimeString();
  const events = [[time,"Verdict composed",`${result.primaryReasonCode} · result ready for export`],[time,"Module E completed",`${result.modules.E.status} · ${result.modules.E.reasonCode}`],[time,"Module B completed",`${result.modules.B.status} · Δ ${number(result.modules.B.estimate)}`],[time,"Module A completed",`${result.modules.A.status} · Δ ${number(result.modules.A.estimate)}`],[time,"Row manifest validated",`${result.rowCount.toLocaleString()} paired rows · ${result.blockCount} blocks`],[time,"Audit started",`Seed ${result.seed} · ${result.replicates.toLocaleString()} bootstrap replicates`]];
  const manifest = ["row_id,block_id,status", ...result.rows.map((row) => `${csvCell(row.rowId)},${csvCell(row.blockId)},paired`)].join("\n");
  return <><header className="page-heading"><div><p className="eyebrow">Provenance</p><h1>Run audit trail</h1><p>Validated rows, protocol settings, module decisions, and exports for {result.runId}.</p></div><button className="secondary" disabled={!result.rows.length} onClick={() => download("row-manifest.csv", manifest, "text/csv")}>↓ Row manifest</button></header>
    <section className="trail-grid"><div className="hash-panel"><p className="eyebrow">Run identity</p><h2>{result.runId}</h2>{[["Schema",result.schemaVersion],["Engine","client-reference-1.0"],["Metric",result.metric.toUpperCase()],["Bootstrap",`${result.replicates.toLocaleString()} × block_id`],["Seed",String(result.seed)]].map(([key,value])=><div key={key}><span>{key}</span><b>{value}</b></div>)}</div><div className="hash-panel"><p className="eyebrow">Validated manifest</p><h2>Local processing</h2>{[["Paired rows",result.rowCount.toLocaleString()],["Distinct blocks",String(result.blockCount)],["Blocking errors","0"],["Warnings",String(result.warnings.length)],["Data transfer","None — browser only"]].map(([key,value])=><div key={key}><span>{key}</span><code>{value}</code></div>)}</div></section>
    <section className="section-block"><div className="section-title"><div><h2>Execution timeline</h2><p>{new Date(result.completedAt).toLocaleDateString()}</p></div><Status tone="pass">Completed</Status></div><div className="timeline">{events.map(([eventTime,title,detail], index)=><div key={`${title}-${index}`}><time>{eventTime}</time><i /><p><b>{title}</b><small>{detail}</small></p></div>)}</div></section>
  </>;
}

function csvCell(value: string): string { return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value; }

function Method() {
  return <><header className="page-heading"><div><p className="eyebrow">Method & limitations</p><h1>What this workbench can—and cannot—support</h1><p>Claim eligibility must be established before interpreting a post-hoc explanation.</p></div></header>
    <section className="method-hero"><div><span>A</span><h2>Overall adequacy</h2><p>Does the selected prediction improve on a prespecified baseline on identical locked rows?</p></div><div><span>B</span><h2>Feature reliance</h2><p>Does the full representation improve on a restricted representation without the feature family?</p></div><div><span>E</span><h2>Event recovery</h2><p>Do tail error, rank recovery, and top-k recovery all pass for the requested event claim?</p></div><div><span>D</span><h2>Diagnostics only</h2><p>Robustness and explanation diagnostics are visible, but never affect claim permission.</p></div></section>
    <section className="method-copy"><div><p className="eyebrow">The pass rule</p><h2>Zero is a hard boundary.</h2><p>For paired error differences, negative values favor the left prediction. A module passes only when the upper bound of its 95% confidence interval is strictly below zero. An interval that touches zero does not pass.</p><div className="rule-visual"><span>Evidence favors left</span><i><em /></i><b>0</b><span>Insufficient separation</span></div></div><aside><h3>This does not prove</h3><ul><li>Causal attribution</li><li>Freedom from confounding</li><li>Distribution validity</li><li>Structural correctness</li><li>Explanation truth from coherence alone</li></ul></aside></section>
  </>;
}

export default function Home() {
  const [section, setSection] = useState<Section>("projects");
  const [mobileNav, setMobileNav] = useState(false);
  const [auditResult, setAuditResult] = useState<AuditResult>(demoResult);
  const title = useMemo(() => navItems.find(item => item.id === section)?.label, [section]);
  const navigate = (id: Section) => { setSection(id); setMobileNav(false); window.scrollTo({ top: 0, behavior: "smooth" }); };
  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? "open" : ""}`}><div className="brand"><div className="brand-mark"><span /><span /><span /></div><div><strong>Claim<br/>Workbench</strong><small>Research audit v1</small></div></div><nav aria-label="Main navigation">{navItems.map(item => <button key={item.id} onClick={() => navigate(item.id)} className={section === item.id ? "active" : ""}><span>{item.icon}</span>{item.label}</button>)}</nav><div className="sidebar-foot"><div className="user-avatar">AR</div><div><b>Audit Research</b><small>Workspace owner</small></div><button aria-label="Workspace settings">•••</button></div></aside>
    <div className="mobile-bar"><button onClick={() => setMobileNav(!mobileNav)} aria-label="Open navigation">☰</button><strong>{title}</strong><span className="brand-mini">CW</span></div>
    <main>
      {section === "projects" && <Projects onOpen={() => navigate("results")} onCreate={() => navigate("create")} />}
      {section === "create" && <CreateAudit onComplete={(result) => { setAuditResult(result); navigate("results"); }} />}
      {section === "results" && <Results result={auditResult} onEvidence={() => navigate("evidence")} />}
      {section === "evidence" && <Evidence result={auditResult} />}
      {section === "trail" && <Trail result={auditResult} />}
      {section === "method" && <Method />}
      <footer><span>Claim-Eligibility Audit Workbench</span><span>Predictive eligibility ≠ causality</span></footer>
    </main>
  </div>;
}
