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

test("PJM locked-prediction headers are mapped automatically", () => {
  const csv = [
    "date,observed_demand,naive_train_mean_prediction,calendar_prediction,calendar_forecast_prediction",
    "2024-10-01,2054046,2343442,2091588,2070876",
    "2024-10-02,1986141,2343442,2101957,2033339",
    "2024-10-03,2016452,2343442,2121811,2036199",
  ].join("\n");
  const validation = parseAndValidateCsv(csv);
  assert.deepEqual(validation.errors, []);
  assert.equal(validation.rows.length, 3);
  assert.equal(validation.blockCount, 3);
  assert.equal(validation.mappings.row_id, "date");
  assert.equal(validation.mappings.observed_target, "observed_demand");
  assert.equal(validation.mappings.full_prediction, "calendar_forecast_prediction");
  assert.equal(validation.mappings.restricted_prediction, "calendar_prediction");
});
