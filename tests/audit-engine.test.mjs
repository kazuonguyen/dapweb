import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseAndValidateCsv, runAudit } from "../app/audit-engine.ts";

test("sample CSV validates and produces a deterministic event-recovery verdict", async () => {
  const csv = await readFile(new URL("../public/sample-audit.csv", import.meta.url), "utf8");
  const validation = parseAndValidateCsv(csv);
  assert.deepEqual(validation.errors, []);
  assert.equal(validation.rows.length, 32);
  assert.equal(validation.blockCount, 8);

  const config = { metric: "rmse", replicates: 500, seed: 20260722, topK: 10, requestedClaim: "event" };
  const first = runAudit(validation.rows, config, validation.warnings);
  const second = runAudit(validation.rows, config, validation.warnings);
  assert.equal(first.modules.A.status, "PASS");
  assert.equal(first.modules.B.status, "PASS");
  assert.equal(first.modules.E.status, "PASS");
  assert.equal(first.highestPermittedClaim, "event_recovery");
  assert.deepEqual(first.modules.A.ci95, second.modules.A.ci95);
});

test("invalid core values are blocking", () => {
  const csv = "row_id,observed_target,selected_prediction,baseline_prediction,block_id\na,1,NaN,2,b1\nb,2,2,3,b2\nc,3,3,4,b3";
  const validation = parseAndValidateCsv(csv);
  assert.ok(validation.errors.some((error) => error.includes("selected_prediction")));
  assert.deepEqual(validation.rows, []);
});
