"use client";

import { useMemo, useState } from "react";

type Section = "projects" | "create" | "results" | "evidence" | "trail" | "method";

const navItems: { id: Section; label: string; icon: string }[] = [
  { id: "projects", label: "Projects", icon: "▦" },
  { id: "create", label: "Create audit", icon: "+" },
  { id: "results", label: "Results", icon: "✓" },
  { id: "evidence", label: "Evidence", icon: "⌁" },
  { id: "trail", label: "Audit trail", icon: "≡" },
  { id: "method", label: "Method & limits", icon: "i" },
];

const projects = [
  { name: "Synthetic event benchmark", domain: "Benchmark study", claim: "Event recovery", status: "Completed", verdict: "Feature-specific reliance", date: "22 Jul 2026", warnings: 1 },
  { name: "PJM demand replication", domain: "Energy demand", claim: "Feature-specific", status: "Completed", verdict: "Feature-specific reliance", date: "18 Jul 2026", warnings: 0 },
  { name: "County resolution check", domain: "Public policy", claim: "Feature-specific", status: "Draft", verdict: "—", date: "14 Jul 2026", warnings: 2 },
];

const resultPayload = {
  schema_version: "claim-audit-result-v1",
  audit_run_id: "run_synth_0722_01",
  highest_permitted_claim: "feature_specific_predictive_reliance_only",
  primary_reason_code: "E_TOPK_FAIL",
  modules: {
    A: { status: "PASS", metric: "rmse", delta: -0.42, ci95: [-0.63, -0.11] },
    B: { status: "PASS", metric: "rmse", delta: -0.18, ci95: [-0.31, -0.04] },
    E: { status: "DOES_NOT_PASS", reason_code: "E_TOPK_FAIL" },
    D: { status: "DIAGNOSTIC_ONLY", affects_verdict: false },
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

function ClaimLadder({ compact = false }: { compact?: boolean }) {
  const levels = [
    ["Event-recovery claim", "A + B + E required"],
    ["Feature-specific predictive reliance", "A + B required"],
    ["Overall predictive claim only", "A required"],
    ["Model-descriptive explanation only", "Always available"],
  ];
  return (
    <div className={`ladder ${compact ? "ladder-compact" : ""}`} aria-label="Claim eligibility ladder">
      {levels.map(([title, subtitle], index) => (
        <div className={`ladder-step ${index === 1 ? "is-current" : ""} ${index < 1 ? "is-locked" : ""}`} key={title}>
          <div className="ladder-mark">{index === 1 ? "✓" : index < 1 ? "×" : "·"}</div>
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

function CreateAudit({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<string | null>(null);
  const steps = ["Define claim", "Upload & map", "Validate", "Configure"];
  return <>
    <header className="page-heading"><div><p className="eyebrow">New audit</p><h1>Configure the evidence boundary</h1><p>Audit uploaded predictions. No model training happens here.</p></div><span className="save-state">Saved locally</span></header>
    <div className="stepper">{steps.map((label, index) => <button key={label} onClick={() => setStep(index + 1)} className={step === index + 1 ? "active" : step > index + 1 ? "done" : ""}><b>{step > index + 1 ? "✓" : index + 1}</b><span>{label}</span></button>)}</div>
    <section className="setup-grid">
      <div className="setup-main">
        {step === 1 && <div className="form-section"><p className="section-kicker">Step 1 of 4</p><h2>What claim do you want to evaluate?</h2><p className="muted">The requested level sets the evidence gates. A failed gate always lowers the permitted claim.</p>
          <div className="field-grid"><label>Project name<input defaultValue="Synthetic event benchmark" /></label><label>Research domain<input defaultValue="Benchmark study" /></label><label>Target unit<input defaultValue="Target units" /></label><label>Feature family<input defaultValue="Example feature family" /></label></div>
          <fieldset><legend>Requested claim</legend>{["Overall predictive claim", "Feature-specific predictive reliance", "Event-recovery claim"].map((x, i) => <label className="radio-card" key={x}><input name="claim" type="radio" defaultChecked={i === 2} /><span><strong>{x}</strong><small>{i === 0 ? "Requires Module A" : i === 1 ? "Requires Modules A + B" : "Requires Modules A + B + E"}</small></span></label>)}</fieldset>
        </div>}
        {step === 2 && <div className="form-section"><p className="section-kicker">Step 2 of 4</p><h2>Upload locked vectors</h2><p className="muted">Use one CSV with exact row IDs and precomputed prediction columns.</p>
          <label className={`dropzone ${file ? "has-file" : ""}`}><input type="file" accept=".csv" onChange={(e) => setFile(e.target.files?.[0]?.name ?? null)} /><span className="drop-icon">⇧</span><strong>{file ?? "Drop a CSV here or browse"}</strong><small>{file ? "Schema detected · 12 columns" : "CSV only · target and predictions must share row_id"}</small></label>
          {file && <div className="mapping"><div className="mapping-head"><strong>Detected mapping</strong><Status tone="pass">12 roles matched</Status></div>{[["row_id","Stable row identifier"],["observed_target","Locked observed target"],["selected_prediction","Selected model prediction"],["baseline_prediction","Prespecified baseline"],["block_id","Bootstrap unit"]].map(([col, role]) => <div className="map-row" key={col}><code>{col}</code><span>→</span><span>{role}</span><b>✓</b></div>)}</div>}
        </div>}
        {step === 3 && <div className="form-section"><p className="section-kicker">Step 3 of 4</p><h2>Validation report</h2><div className="validation-hero"><div><b>2,400</b><span>Paired rows</span></div><div><b>24</b><span>Bootstrap blocks</span></div><div><b>0</b><span>Blocking errors</span></div><div><b>1</b><span>Warning</span></div></div>
          <div className="issue pass-issue"><b>✓ Schema and pairing checks passed</b><p>Required vectors share identical row IDs. Core values are finite and complete.</p></div><div className="issue warn-issue"><b>△ LOW_BLOCK_COUNT</b><p>24 blocks are sufficient to proceed but may yield wider uncertainty intervals.</p></div>
        </div>}
        {step === 4 && <div className="form-section"><p className="section-kicker">Step 4 of 4</p><h2>Lock the audit protocol</h2><p className="muted">These settings are stored with the immutable run.</p><div className="field-grid"><label>Primary metric<select defaultValue="RMSE"><option>RMSE</option><option>MAE</option></select></label><label>Confidence level<select><option>95%</option></select></label><label>Bootstrap unit<select><option>block_id</option></select></label><label>Replicates<input type="number" defaultValue="2000" /></label><label>Deterministic seed<input type="number" defaultValue="20260722" /></label><label>Top-k<input type="number" defaultValue="10" /></label></div><div className="locked-rule"><b>Locked pass rule</b><span>Paired error difference passes only when the upper 95% CI is below zero.</span></div></div>}
        <div className="form-actions"><button className="secondary" disabled={step === 1} onClick={() => setStep(step - 1)}>Back</button>{step < 4 ? <button className="primary" onClick={() => setStep(step + 1)}>Continue</button> : <button className="primary" onClick={onComplete}>Run audit →</button>}</div>
      </div>
      <aside className="setup-aside"><p className="eyebrow">Decision path</p><ClaimLadder /><div className="boundary-note"><strong>Boundary</strong><p>Predictive eligibility is not causal attribution or structural-validity certification.</p></div></aside>
    </section>
  </>;
}

const moduleData = [
  { key: "A", title: "Overall predictive adequacy", status: "passes", tone: "pass", delta: "−0.42", ci: "[−0.63, −0.11]", compare: "Selected vs baseline", code: "Upper CI < 0" },
  { key: "B", title: "Feature-family reliance", status: "passes", tone: "pass", delta: "−0.18", ci: "[−0.31, −0.04]", compare: "Full vs restricted", code: "Upper CI < 0" },
  { key: "E", title: "Event recovery", status: "does not pass", tone: "fail", delta: "2 of 3", ci: "Top-k failed", compare: "Tail · rank · top-k", code: "E_TOPK_FAIL" },
  { key: "D", title: "Robustness diagnostics", status: "diagnostic only", tone: "neutral", delta: "—", ci: "No verdict effect", compare: "Optional diagnostics", code: "D_DIAGNOSTIC_ONLY" },
] as const;

function Results({ onEvidence }: { onEvidence: () => void }) {
  return <>
    <header className="page-heading result-heading"><div><div className="breadcrumb">Projects / Synthetic event benchmark / <b>Run 01</b></div><h1>Audit results</h1><p>Completed 22 Jul 2026, 17:42 · Engine v1.0 · 2,400 paired rows</p></div><div className="result-actions"><button className="secondary" onClick={() => download("claim-audit-result.json", JSON.stringify(resultPayload, null, 2), "application/json")}>↓ Export JSON</button><button className="primary" onClick={() => window.print()}>Export report</button></div></header>
    <section className="verdict-hero"><div className="verdict-index">03</div><div className="verdict-copy"><p className="eyebrow">Highest permitted claim</p><h2>Feature-specific predictive reliance</h2><p>Overall adequacy and feature-family reliance pass. The requested event-recovery claim is not permitted because top-k recovery does not pass.</p><div><Status tone="fail">Primary reason · E_TOPK_FAIL</Status><span className="run-id">run_synth_0722_01</span></div></div><div className="verdict-seal"><span>2 / 3</span><small>required gates pass</small></div></section>
    <section className="section-block"><div className="section-title"><div><h2>Decision path</h2><p>Paired RMSE difference · 95% block-bootstrap interval</p></div><button className="text-button" onClick={onEvidence}>Explore evidence →</button></div><div className="module-grid">{moduleData.map((m) => <article className={`module-card module-${m.tone}`} key={m.key}><div className="module-top"><span className="module-letter">{m.key}</span><Status tone={m.tone as "pass" | "fail" | "neutral"}>{m.status}</Status></div><h3>{m.title}</h3><p>{m.compare}</p><div className="metric-pair"><div><small>Result</small><strong>{m.delta}</strong></div><div><small>95% CI / check</small><strong>{m.ci}</strong></div></div><div className="reason-line"><code>{m.code}</code><span>↗</span></div></article>)}</div></section>
    <section className="results-lower"><div><div className="section-title"><div><h2>Claim ladder</h2><p>Why the verdict stops here</p></div></div><ClaimLadder /></div><div><div className="section-title"><div><h2>Warnings & limitations</h2><p>Carry these into interpretation</p></div></div><div className="limit-list"><div><span>△</span><p><b>Low block count</b><small>24 blocks may produce wider uncertainty intervals.</small></p></div><div><span>i</span><p><b>Predictive, not causal</b><small>This audit does not certify causality, confounding, or distribution validity.</small></p></div><div><span>◇</span><p><b>Module D is diagnostic</b><small>Explanation coherence never promotes the permitted claim.</small></p></div></div></div></section>
  </>;
}

function Evidence() {
  const points = [72, 48, 64, 30, 56, 38, 68, 42, 54, 35, 62, 45, 59, 32, 50, 40, 66, 37, 57, 44];
  return <><header className="page-heading"><div><p className="eyebrow">Run 01 · Evidence</p><h1>Evidence explorer</h1><p>Every estimate links back to the stored, paired result.</p></div><Status tone="neutral">Predictive eligibility only</Status></header>
    <section className="evidence-grid"><div className="chart-panel wide"><div className="panel-head"><div><h2>Module A · paired error difference</h2><p>Selected prediction minus baseline · RMSE</p></div><strong>Δ −0.42</strong></div><div className="distribution" aria-label="Bootstrap distribution of paired RMSE difference"><div className="zero-line"><span>0</span></div>{points.map((height, i) => <i key={i} style={{ height: `${height}%` }} />)}<div className="ci-band"><span>−0.63</span><b>95% interval</b><span>−0.11</span></div></div><div className="axis"><span>−0.8</span><span>Paired Δ RMSE</span><span>+0.2</span></div></div>
    <div className="chart-panel"><div className="panel-head"><div><h2>Event checks</h2><p>All three are required</p></div></div><div className="check-bars"><div><span>Tail error</span><b>Pass</b><i><em style={{width:"88%"}} /></i></div><div><span>Rank recovery</span><b>Pass</b><i><em style={{width:"72%"}} /></i></div><div className="failed"><span>Top-k recovery</span><b>Does not pass</b><i><em style={{width:"41%"}} /></i></div></div></div>
    <div className="chart-panel"><div className="panel-head"><div><h2>Data integrity</h2><p>Locked run manifest</p></div></div><div className="integrity-stats"><div><strong>2,400</strong><span>paired rows</span></div><div><strong>24</strong><span>blocks</span></div><div><strong>0</strong><span>missing values</span></div><div><strong>100%</strong><span>row-ID overlap</span></div></div></div></section>
    <section className="section-block"><div className="section-title"><div><h2>Mismatch examples</h2><p>Rows with the largest selected-model absolute error</p></div></div><div className="data-table"><div><b>Row ID</b><b>Observed</b><b>Selected</b><b>Baseline</b><b>|Error|</b></div>{[["row-1842","7.42","9.18","10.03","1.76"],["row-0917","12.08","10.51","9.86","1.57"],["row-2204","5.61","7.02","7.44","1.41"]].map(row => <div key={row[0]}>{row.map((v,i)=><span key={i}>{v}</span>)}</div>)}</div></section>
  </>;
}

function Trail() {
  const events = [["17:42:18","Verdict composed","E_TOPK_FAIL · immutable result stored"],["17:42:16","Module E completed","Tail pass · Rank pass · Top-k does not pass"],["17:42:12","Module B completed","Δ RMSE −0.18 · upper CI −0.04"],["17:42:08","Module A completed","Δ RMSE −0.42 · upper CI −0.11"],["17:41:54","Row manifest locked","2,400 paired rows · SHA-256 verified"],["17:41:51","Audit started","Config and inputs made immutable"]];
  return <><header className="page-heading"><div><p className="eyebrow">Provenance</p><h1>Immutable audit trail</h1><p>Files, hashes, protocol, decisions, and exports for Run 01.</p></div><button className="secondary" onClick={() => download("row-manifest.csv", "row_id,status,split_id\nrow-001,paired,locked-test\nrow-002,paired,locked-test", "text/csv")}>↓ Row manifest</button></header>
    <section className="trail-grid"><div className="hash-panel"><p className="eyebrow">Run identity</p><h2>run_synth_0722_01</h2>{[["Schema","claim-audit-result-v1"],["Engine","1.0.0"],["Metric","RMSE"],["Bootstrap","2,000 × block_id"],["Seed","20260722"]].map(([k,v])=><div key={k}><span>{k}</span><b>{v}</b></div>)}</div><div className="hash-panel"><p className="eyebrow">Canonical hashes</p><h2>SHA-256 manifests</h2>{[["Rows","6a4f…d91c"],["Observed target","18be…0af2"],["Selected prediction","b720…7c34"],["Configuration","ee83…19a0"]].map(([k,v])=><div key={k}><span>{k}</span><code>{v}</code></div>)}</div></section>
    <section className="section-block"><div className="section-title"><div><h2>Execution timeline</h2><p>22 July 2026 · Asia/Bangkok</p></div><Status tone="pass">Verified</Status></div><div className="timeline">{events.map(([time,title,detail])=><div key={time}><time>{time}</time><i /><p><b>{title}</b><small>{detail}</small></p></div>)}</div></section>
  </>;
}

function Method() {
  return <><header className="page-heading"><div><p className="eyebrow">Method & limitations</p><h1>What this workbench can—and cannot—support</h1><p>Claim eligibility must be established before interpreting a post-hoc explanation.</p></div></header>
    <section className="method-hero"><div><span>A</span><h2>Overall adequacy</h2><p>Does the selected prediction improve on a prespecified baseline on identical locked rows?</p></div><div><span>B</span><h2>Feature reliance</h2><p>Does the full representation improve on a restricted representation without the feature family?</p></div><div><span>E</span><h2>Event recovery</h2><p>Do tail error, rank recovery, and top-k recovery all pass for the requested event claim?</p></div><div><span>D</span><h2>Diagnostics only</h2><p>Robustness and explanation diagnostics are visible, but never affect claim permission.</p></div></section>
    <section className="method-copy"><div><p className="eyebrow">The pass rule</p><h2>Zero is a hard boundary.</h2><p>For paired error differences, negative values favor the left prediction. A module passes only when the upper bound of its 95% confidence interval is strictly below zero. An interval that touches zero does not pass.</p><div className="rule-visual"><span>Evidence favors left</span><i><em /></i><b>0</b><span>Insufficient separation</span></div></div><aside><h3>This does not prove</h3><ul><li>Causal attribution</li><li>Freedom from confounding</li><li>Distribution validity</li><li>Structural correctness</li><li>Explanation truth from coherence alone</li></ul></aside></section>
  </>;
}

export default function Home() {
  const [section, setSection] = useState<Section>("projects");
  const [mobileNav, setMobileNav] = useState(false);
  const title = useMemo(() => navItems.find(item => item.id === section)?.label, [section]);
  const navigate = (id: Section) => { setSection(id); setMobileNav(false); window.scrollTo({ top: 0, behavior: "smooth" }); };
  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? "open" : ""}`}><div className="brand"><div className="brand-mark"><span /><span /><span /></div><div><strong>Claim<br/>Workbench</strong><small>Research audit v1</small></div></div><nav aria-label="Main navigation">{navItems.map(item => <button key={item.id} onClick={() => navigate(item.id)} className={section === item.id ? "active" : ""}><span>{item.icon}</span>{item.label}</button>)}</nav><div className="sidebar-foot"><div className="user-avatar">AR</div><div><b>Audit Research</b><small>Workspace owner</small></div><button aria-label="Workspace settings">•••</button></div></aside>
    <div className="mobile-bar"><button onClick={() => setMobileNav(!mobileNav)} aria-label="Open navigation">☰</button><strong>{title}</strong><span className="brand-mini">CW</span></div>
    <main>
      {section === "projects" && <Projects onOpen={() => navigate("results")} onCreate={() => navigate("create")} />}
      {section === "create" && <CreateAudit onComplete={() => navigate("results")} />}
      {section === "results" && <Results onEvidence={() => navigate("evidence")} />}
      {section === "evidence" && <Evidence />}
      {section === "trail" && <Trail />}
      {section === "method" && <Method />}
      <footer><span>Claim-Eligibility Audit Workbench</span><span>Predictive eligibility ≠ causality</span></footer>
    </main>
  </div>;
}
