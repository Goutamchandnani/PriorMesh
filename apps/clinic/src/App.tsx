import { useEffect, useState } from "react";
import {
  checkRequirements,
  createAppealsHandoffUrl,
  createDenialEvidencePack,
  getActiveSyntheticCaseId,
  getSyntheticCase,
  prepareSyntheticCase,
  runTamperPolicyDemo,
  selectSyntheticCase,
  submitPriorAuthorization,
  type DemoPresetId,
  type RequirementsResponse,
} from "./clinic-service.js";

const privateFieldLabels = [
  ["Synthetic patient name", "patient_name"],
  ["Synthetic patient ID", "synthetic_patient_id"],
  ["Date of birth", "date_of_birth"],
  ["Full clinical notes", "clinical_notes"],
] as const;

function displayDate(value: string): string {
  return new Date(value).toLocaleString();
}

function displayCap(value: number | { amount: number; currency: string } | undefined): string {
  if (value === undefined) {
    return "Not applicable";
  }
  if (typeof value === "number") {
    return value.toLocaleString();
  }
  return `${value.amount.toLocaleString()} ${value.currency}`;
}

export default function App() {
  const [caseId, setCaseId] = useState<DemoPresetId>(getActiveSyntheticCaseId());
  const [requirements, setRequirements] = useState<RequirementsResponse | null>(null);
  const [prepared, setPrepared] = useState<ReturnType<typeof prepareSyntheticCase> | null>(null);
  const [decision, setDecision] = useState<Awaited<ReturnType<typeof submitPriorAuthorization>> | null>(null);
  const [tamperResult, setTamperResult] = useState<Awaited<ReturnType<typeof runTamperPolicyDemo>> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [handoffCopied, setHandoffCopied] = useState(false);
  const currentCase = getSyntheticCase(caseId);
  const canSubmit = requirements?.requires_prior_authorisation === true;
  const denialPack = decision?.receipt.decision === "denied" && decision.verification.valid && prepared
    ? createDenialEvidencePack(decision, prepared.shared)
    : null;

  useEffect(() => {
    const status = document.getElementById("assistant-status");
    const siteModuleUrl = new URL("/site.js", window.location.href).href;

    import(/* @vite-ignore */ siteModuleUrl)
      .then(({ bootAssistant }) => bootAssistant())
      .then(() => {
        if (status) {
          status.textContent = "Assistant ready. Add your own router, model and key in the browser settings.";
        }
      })
      .catch(() => {
        if (status) {
          status.textContent = "The assistant could not load. The synthetic Clinic workflow is still available below.";
        }
      });
  }, []);

  function choosePreset(nextCaseId: DemoPresetId) {
    selectSyntheticCase(nextCaseId);
    setCaseId(nextCaseId);
    setRequirements(null);
    setPrepared(null);
    setDecision(null);
    setTamperResult(null);
    setError("");
    setConfirmationOpen(false);
    setHandoffCopied(false);
  }

  async function checkStep() {
    setBusy(true);
    setError("");
    setDecision(null);
    try {
      setRequirements(await checkRequirements(currentCase.procedure_code));
    } catch (reason) {
      setRequirements(null);
      setError(reason instanceof Error ? reason.message : "Requirements could not be checked.");
    } finally {
      setBusy(false);
    }
  }

  function prepareStep() {
    if (!requirements) {
      setError("Check payer requirements before preparing the coded fields.");
      return;
    }
    setError("");
    setDecision(null);
    try {
      setPrepared(prepareSyntheticCase(caseId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The coded fields could not be prepared.");
    }
  }

  async function confirmSubmission() {
    if (!prepared) {
      return;
    }
    setConfirmationOpen(false);
    setBusy(true);
    setError("");
    try {
      setDecision(await submitPriorAuthorization(prepared.shared, { confirmed: true }));
    } catch (reason) {
      setDecision(null);
      setError(reason instanceof Error ? reason.message : "The payer request was blocked.");
    } finally {
      setBusy(false);
    }
  }

  async function runTamperDemo() {
    setBusy(true);
    setError("");
    setTamperResult(null);
    try {
      setTamperResult(await runTamperPolicyDemo());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The policy guard demo could not run.");
    } finally {
      setBusy(false);
    }
  }

  async function copyDenialPack() {
    if (!denialPack) {
      return;
    }
    try {
      await navigator.clipboard.writeText(JSON.stringify(denialPack));
      setHandoffCopied(true);
    } catch {
      setError("Clipboard access was unavailable. Use Open in Appeals Portal to pass the signed pack.");
    }
  }

  return (
    <main className="page-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">PriorMesh · Clinic Referral Portal</p>
          <h1>Share the minimum. Verify the decision.</h1>
          <p className="hero-copy">A browser-run prior-authorisation demo with coded fields and an independently verified payer receipt.</p>
        </div>
        <div className="demo-badge"><span aria-hidden="true">●</span> Synthetic demo data</div>
      </header>

      <section className="notice" aria-label="Data and terminology notice">
        <strong>Synthetic demo data</strong>
        <span>Prior authorisation can be slow, while sharing full patient records across organisations creates data-exposure risk.</span>
        <span className="field-note">FHIR-aligned fields</span>
      </section>

      <section className="preset-section" aria-labelledby="preset-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Choose a fictional case</p>
            <h2 id="preset-title">Demo presets</h2>
          </div>
          <p>One click loads only synthetic values into this browser.</p>
        </div>
        <div className="preset-grid">
          <button className={`preset-card ${caseId === "approved" ? "selected" : ""}`} onClick={() => choosePreset("approved")} type="button">
            <span className="preset-index">01</span><strong>Approved MRI</strong><span>Verify a signed approval and coverage cap.</span>
          </button>
          <button className={`preset-card ${caseId === "denied" ? "selected" : ""}`} onClick={() => choosePreset("denied")} type="button">
            <span className="preset-index">02</span><strong>Denied screening</strong><span>Verify the denial and open its minimised pack in Appeals.</span>
          </button>
          <button className={`preset-card ${caseId === "tamper" ? "selected" : ""}`} onClick={() => choosePreset("tamper")} type="button">
            <span className="preset-index">03</span><strong>Tamper / policy guard</strong><span>Simulate a changed peer artifact and an injected reply.</span>
          </button>
        </div>
      </section>

      <section className="case-summary" aria-labelledby="case-title">
        <div>
          <p className="eyebrow">Selected synthetic case</p>
          <h2 id="case-title">{currentCase.label}</h2>
        </div>
        <div className="case-codes">
          <span><small>Procedure</small>{currentCase.procedure_code}</span>
          <span><small>Diagnosis</small>{currentCase.diagnosis_code}</span>
          <span><small>Plan</small>{currentCase.plan_tier}</span>
          <span><small>Request</small>{currentCase.request_id}</span>
        </div>
      </section>

      <section className="workflow" aria-labelledby="workflow-title">
        <div className="section-heading">
          <div><p className="eyebrow">Three steps · payer artifacts pinned before each call</p><h2 id="workflow-title">Prior-authorisation flow</h2></div>
          {busy && <span className="busy-indicator" role="status">Working…</span>}
        </div>
        <div className="steps-grid">
          <article className={`step-card ${requirements ? "complete" : ""}`}>
            <span className="step-number">1</span>
            <h3>Check requirements</h3>
            <p>Fetches the minimum coded-field requirements after verifying the payer manifest, network and public key pins.</p>
            <button className="button secondary" disabled={busy} onClick={checkStep} type="button">Check requirements</button>
            {requirements && <div className="result-note"><strong>{requirements.requires_prior_authorisation ? "Prior authorisation required" : "No prior authorisation required"}</strong><span>Required: {requirements.required_fields.join(", ")}</span></div>}
          </article>
          <article className={`step-card ${prepared ? "complete" : ""}`}>
            <span className="step-number">2</span>
            <h3>Confirm minimum fields</h3>
            <p>Applies an explicit named-field allowlist locally. Unlisted patient details stay in the Clinic browser.</p>
            <button className="button secondary" disabled={busy || !canSubmit} onClick={prepareStep} type="button">Prepare coded fields</button>
            {!requirements && <small className="button-hint">Check payer requirements in step 1 first.</small>}
            {requirements && !canSubmit && <small className="button-hint">No prior authorisation is required for this procedure.</small>}
            {prepared && <div className="result-note"><strong>{prepared.sharedFieldNames.length} coded fields prepared</strong><span>Private fields withheld: {prepared.withheldFieldNames.length}</span></div>}
          </article>
          <article className={`step-card ${decision ? "complete" : ""}`}>
            <span className="step-number">3</span>
            <h3>Submit for a signed decision</h3>
            <p>Review the exact coded payload, confirm in the page, then verify the receipt signature, expiry and nonce.</p>
            <button className="button primary" disabled={busy || !canSubmit || !prepared} onClick={() => setConfirmationOpen(true)} type="button">Review &amp; submit</button>
            {canSubmit && !prepared && <small className="button-hint">Prepare the coded fields in step 2 first.</small>}
          </article>
        </div>
        {error && <p className="error-banner" role="alert">{error}</p>}
      </section>

      <section className="inspector" aria-labelledby="inspector-title">
        <div className="section-heading">
          <div><p className="eyebrow">Live data boundary</p><h2 id="inspector-title">Shared vs kept private</h2></div>
          <div className="inspector-meta">
            <span className="origin-pill">Payer: {new URL(import.meta.env.VITE_PAYER_ORIGIN || "http://[::1]:5174").origin}</span>
            <span className="origin-pill">Pinned public key kid: {decision?.receipt.kid ?? requirements?.payer_kid ?? "Not checked yet"}</span>
          </div>
        </div>
        <div className="inspector-grid">
          <div className="data-panel shared-panel">
            <h3><span aria-hidden="true">↗</span> Shared with Payer</h3>
            <p>Only these allowlisted values are sent to the decision API.</p>
            {prepared ? (
              <dl>{prepared.sharedFieldNames.map((field) => <div key={field}><dt>{field}</dt><dd>{String(prepared.shared[field])}</dd></div>)}</dl>
            ) : <p className="empty-state">Prepare the request to preview the exact shared fields.</p>}
          </div>
          <div className="data-panel private-panel">
            <h3><span aria-hidden="true">⌑</span> Kept private in Clinic</h3>
            <p>These synthetic details never enter the payer request text, private context or outgoing payload.</p>
            <dl>{privateFieldLabels.map(([label, key]) => <div key={key}><dt>{label}</dt><dd>{currentCase[key]}</dd></div>)}</dl>
            <span className="private-footnote">Verified locally against the outbound named-field allowlist.</span>
          </div>
        </div>
      </section>

      {decision && (
        <section className="receipt-card" aria-labelledby="receipt-title">
          <div className="receipt-header">
            <div><p className="eyebrow">Signed payer response</p><h2 id="receipt-title">Decision receipt</h2></div>
            <span className={`decision-badge ${decision.receipt.decision}`}>{decision.receipt.decision.replaceAll("_", " ")}</span>
          </div>
          <p className="receipt-summary">{decision.summary}</p>
          <dl className="receipt-details">
            <div><dt>Signature verification</dt><dd className="verified">✓ Ed25519 verified</dd></div>
            <div><dt>Rule ID</dt><dd>{decision.receipt.rule_id}</dd></div>
            <div><dt>Coverage cap</dt><dd>{displayCap(decision.receipt.coverage_cap)}</dd></div>
            <div><dt>Shared fields</dt><dd>{decision.receipt.shared_fields.join(", ")}</dd></div>
            <div><dt>Issued</dt><dd>{displayDate(decision.receipt.issued_at)}</dd></div>
            <div><dt>Expires</dt><dd>{displayDate(decision.receipt.expires_at)}</dd></div>
            <div><dt>One-time nonce</dt><dd className="mono">{decision.receipt.nonce}</dd></div>
            <div><dt>Key ID</dt><dd>{decision.receipt.kid}</dd></div>
          </dl>
          {decision.rationale && <p className="receipt-rationale">{decision.rationale}</p>}
          <p className="trust-note">The receipt is verified against the pinned payer public key. Demo keys are not production trust anchors.</p>
          {denialPack && (
            <div className="appeals-handoff" aria-label="Verified denial handoff">
              <div>
                <strong>Verified denial — ready for independent Appeals review</strong>
                <span>Only request_id, the signed receipt and the disclosed coded fields are included.</span>
              </div>
              <a className="button primary" href={createAppealsHandoffUrl(denialPack)} rel="noopener noreferrer" target="_blank">
                Open in Appeals Portal
              </a>
              <button className="button secondary" onClick={copyDenialPack} type="button">
                {handoffCopied ? "Evidence pack copied" : "Copy signed evidence pack"}
              </button>
            </div>
          )}
        </section>
      )}

      <section className="guard-demo" aria-labelledby="guard-title">
        <div>
          <p className="eyebrow">Fail-closed demonstration</p>
          <h2 id="guard-title">Tampered peer / prompt-injection guard</h2>
          <p>Uses public artifacts only, simulates a one-byte network change in memory and inspects a synthetic untrusted reply. It never submits a payer decision request.</p>
        </div>
        <button className="button secondary" disabled={busy} onClick={runTamperDemo} type="button">Run policy guard demo</button>
        {tamperResult && <div className={`guard-result ${tamperResult.blocked ? "blocked" : ""}`} role="status"><strong>{tamperResult.blocked ? "Blocked as expected" : "Guard check incomplete"}</strong><span>{tamperResult.status}</span><span>Artifact mismatch: {tamperResult.artifactMismatch ? "detected" : "not detected"} · Injection flags: {tamperResult.injectionFlags.join(", ") || "none"}</span></div>}
      </section>

      <section className="assistant-section" aria-labelledby="assistant-title">
        <div><p className="eyebrow">Browser-run agent · Bring your own key</p><h2 id="assistant-title">Ask the Clinic assistant</h2></div>
        <p>The visitor-provided router, model and key are managed by the browser runtime settings. Keys are never included in Clinic-to-Payer requests.</p>
        <p id="assistant-status" role="status">Connecting the assistant… If this message stays, the workflow above remains available.</p>
        <div id="agent-app">
          <div data-ns-slot="header"></div>
          <div data-ns-slot="chat"></div>
          <div data-ns-slot="agents"></div>
          <div data-ns-slot="settings"></div>
        </div>
      </section>

      {confirmationOpen && prepared && (
        <div className="modal-backdrop">
          <section aria-labelledby="confirm-title" aria-modal="true" className="confirmation-modal" role="dialog">
            <p className="eyebrow">Clinic page confirmation</p>
            <h2 id="confirm-title">Send these coded fields to the payer?</h2>
            <p>The request is irreversible. No name, synthetic patient ID, date of birth or notes are included.</p>
            <dl>{prepared.sharedFieldNames.map((field) => <div key={field}><dt>{field}</dt><dd>{String(prepared.shared[field])}</dd></div>)}</dl>
            <div className="modal-actions">
              <button className="button secondary" disabled={busy} onClick={() => setConfirmationOpen(false)} type="button">No, keep it in Clinic</button>
              <button className="button primary" disabled={busy} onClick={confirmSubmission} type="button">Yes, submit coded fields</button>
            </div>
          </section>
        </div>
      )}
      <footer>PriorMesh demonstration · Synthetic data only · No real patient records or payer integrations</footer>
    </main>
  );
}