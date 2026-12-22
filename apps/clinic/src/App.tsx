import { useEffect, useReducer, useState } from "react";
import {
  checkRequirements,
  createAppealsHandoffUrl,
  createDenialEvidencePack,
  getSyntheticCase,
  prepareSyntheticCase,
  runTamperPolicyDemo,
  selectSyntheticCase,
  submitPriorAuthorization,
  type DemoPresetId,
} from "./clinic-service.js";
import {
  CLINIC_CONFIRMATION_REQUEST_EVENT,
  CLINIC_WORKSPACE_UPDATE_EVENT,
  requestClinicPageConfirmation,
  type ClinicPageConfirmationDetail,
} from "./clinic-page-events.js";
import {
  clinicWorkspaceReducer,
  createClinicWorkspaceState,
  type ClinicWorkspaceUpdate,
} from "./clinic-workspace.js";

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

type SiteName = "clinic" | "payer" | "appeals";

const productionOrigins: Record<SiteName, string> = {
  clinic: "https://priormesh-clinic.vercel.app",
  payer: "https://priormesh-payer.vercel.app",
  appeals: "https://priormesh-appeals.vercel.app",
};

const localPorts: Record<SiteName, number> = { clinic: 5173, payer: 5174, appeals: 5175 };

function originFor(site: SiteName, active: SiteName): string {
  if (site === active) {
    return window.location.origin;
  }
  const configured = {
    clinic: import.meta.env.VITE_CLINIC_ORIGIN,
    payer: import.meta.env.VITE_PAYER_ORIGIN,
    appeals: import.meta.env.VITE_APPEALS_ORIGIN,
  }[site]?.trim();
  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  if (isLocal) {
    try {
      const configuredUrl = configured ? new URL(configured) : null;
      if (configuredUrl && ["localhost", "127.0.0.1", "[::1]"].includes(configuredUrl.hostname)) {
        return configuredUrl.origin;
      }
    } catch {
      // Use the matching local workspace origin when no valid local override is configured.
    }
    return `${window.location.protocol}//${window.location.hostname}:${localPorts[site]}`;
  }
  try {
    const configuredUrl = configured ? new URL(configured) : null;
    if (configuredUrl && !["localhost", "127.0.0.1", "[::1]"].includes(configuredUrl.hostname)) {
      return configuredUrl.origin;
    }
  } catch {
    // Use the published HTTPS origin when no valid production override is configured.
  }
  return productionOrigins[site];
}

function SiteSwitcher({ active }: { active: SiteName }) {
  return (
    <nav aria-label="PriorMesh sites" className="origin-switcher">
      {(["clinic", "payer", "appeals"] as const).map((site) => (
        <a aria-current={site === active ? "page" : undefined} className={site === active ? "active" : ""} href={`${originFor(site, active)}/`} key={site}>
          {site[0].toUpperCase()}{site.slice(1)}
        </a>
      ))}
    </nav>
  );
}

export default function App() {
  const [workspace, dispatchWorkspace] = useReducer(clinicWorkspaceReducer, undefined, createClinicWorkspaceState);
  const { caseId, requirements, prepared, decision, tamperResult } = workspace;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState<ClinicPageConfirmationDetail | null>(null);
  const [handoffCopied, setHandoffCopied] = useState(false);
  const currentCase = getSyntheticCase(caseId);
  const canSubmit = requirements?.requires_prior_authorisation === true;
  const denialPack = decision?.receipt.decision === "denied" && decision.verification.valid && prepared
    ? createDenialEvidencePack(decision, prepared.shared)
    : null;

  useEffect(() => {
    const handleWorkspaceUpdate = (event: Event) => {
      dispatchWorkspace((event as CustomEvent<ClinicWorkspaceUpdate>).detail);
    };
    const handleConfirmationRequest = (event: Event) => {
      event.preventDefault();
      setPendingConfirmation((event as CustomEvent<ClinicPageConfirmationDetail>).detail);
    };
    window.addEventListener(CLINIC_WORKSPACE_UPDATE_EVENT, handleWorkspaceUpdate);
    window.addEventListener(CLINIC_CONFIRMATION_REQUEST_EVENT, handleConfirmationRequest);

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

    return () => {
      window.removeEventListener(CLINIC_WORKSPACE_UPDATE_EVENT, handleWorkspaceUpdate);
      window.removeEventListener(CLINIC_CONFIRMATION_REQUEST_EVENT, handleConfirmationRequest);
    };
  }, []);

  function choosePreset(nextCaseId: DemoPresetId) {
    selectSyntheticCase(nextCaseId);
    dispatchWorkspace({ type: "case-selected", caseId: nextCaseId });
    setError("");
    if (pendingConfirmation) {
      pendingConfirmation.resolve(false);
      setPendingConfirmation(null);
    }
    setHandoffCopied(false);
  }

  async function checkStep() {
    if (!await requestClinicPageConfirmation({ kind: "requirements", procedure_code: currentCase.procedure_code })) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await checkRequirements(currentCase.procedure_code);
      dispatchWorkspace({ type: "requirements-checked", caseId, requirements: result });
    } catch (reason) {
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
    try {
      const nextPrepared = prepareSyntheticCase(caseId);
      dispatchWorkspace({ type: "fields-prepared", caseId, sharedFields: nextPrepared.shared });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The coded fields could not be prepared.");
    }
  }

  async function submitPrepared(sharedFields: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const result = await submitPriorAuthorization(sharedFields, { confirmed: true });
      dispatchWorkspace({ type: "decision-received", caseId, decision: result });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The payer request was blocked.");
    } finally {
      setBusy(false);
    }
  }

  async function requestSubmission(sharedFields: Record<string, unknown>) {
    if (await requestClinicPageConfirmation({ kind: "submit", shared_fields: sharedFields as Record<string, string> })) {
      await submitPrepared(sharedFields);
    }
  }

  function resolvePageConfirmation(confirmed: boolean) {
    pendingConfirmation?.resolve(confirmed);
    setPendingConfirmation(null);
  }

  async function runTamperDemo() {
    setBusy(true);
    setError("");
    try {
      dispatchWorkspace({ type: "tamper-demo-finished", caseId, result: await runTamperPolicyDemo() });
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
          <SiteSwitcher active="clinic" />
        </div>
        <div className="demo-badge"><span aria-hidden="true">●</span> Synthetic demo data</div>
      </header>

      <section className="notice" aria-label="Data and terminology notice">
        <strong>Synthetic demo data</strong>
        <span>Prior authorisation can be slow, while sharing full patient records across organisations creates data-exposure risk.</span>
        <span className="field-note">FHIR-aligned fields</span>
      </section>

      <section className="workflow workspace" aria-labelledby="workflow-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Interactive prior-authorisation workspace</p>
            <h2 id="workflow-title">Choose a case, then follow three steps</h2>
          </div>
          {busy && <span className="busy-indicator" role="status">Working…</span>}
        </div>
        <div className="workspace-presets" aria-label="Synthetic demo presets">
          <button aria-pressed={caseId === "approved"} className={`workspace-preset ${caseId === "approved" ? "selected" : ""}`} onClick={() => choosePreset("approved")} type="button">
            <span>01</span> Approved MRI
          </button>
          <button aria-pressed={caseId === "denied"} className={`workspace-preset ${caseId === "denied" ? "selected" : ""}`} onClick={() => choosePreset("denied")} type="button">
            <span>02</span> Denied screening
          </button>
          <button aria-pressed={caseId === "tamper"} className={`workspace-preset ${caseId === "tamper" ? "selected" : ""}`} onClick={() => choosePreset("tamper")} type="button">
            <span>03</span> Tamper / policy guard
          </button>
        </div>
        <div className="active-case-row" aria-label={`Active synthetic case: ${currentCase.label}`}>
          <strong>{currentCase.label}</strong>
          <div className="case-codes">
            <span><small>Procedure</small>{currentCase.procedure_code}</span>
            <span><small>Diagnosis</small>{currentCase.diagnosis_code}</span>
            <span><small>Plan</small>{currentCase.plan_tier}</span>
            <span><small>Request ID</small>{currentCase.request_id}</span>
          </div>
        </div>
        <div className="steps-grid">
          <article className={`step-card ${requirements ? "complete" : ""}`}>
            <span className="step-number">1</span>
            <h3>Check requirements</h3>
            <p>Check coded requirements after validating the Payer artifact pins.</p>
            <button className="button secondary" disabled={busy} onClick={checkStep} type="button">Check requirements</button>
            {requirements && <div className="result-note"><strong>{requirements.requires_prior_authorisation ? "Prior authorisation required" : "No prior authorisation required"}</strong><span>Required: {requirements.required_fields.join(", ")}</span></div>}
          </article>
          <article className={`step-card ${prepared ? "complete" : ""}`}>
            <span className="step-number">2</span>
            <h3>Prepare coded fields</h3>
            <p>Prepare only named coded fields; patient details stay in this browser.</p>
            <button className="button secondary" disabled={busy || !canSubmit} onClick={prepareStep} type="button">Prepare coded fields</button>
            {!requirements && <small className="button-hint">Check payer requirements in step 1 first.</small>}
            {requirements && !canSubmit && <small className="button-hint">No prior authorisation is required for this procedure.</small>}
            {prepared && <div className="result-note"><strong>{prepared.sharedFieldNames.length} coded fields prepared</strong><span>Private fields withheld: {prepared.withheldFieldNames.length}</span></div>}
          </article>
          <article className={`step-card ${decision ? "complete" : ""}`}>
            <span className="step-number">3</span>
            <h3>Review &amp; submit</h3>
            <p>Review the payload, confirm on this page, then verify the signed receipt.</p>
            <button className="button primary" disabled={busy || !canSubmit || !prepared} onClick={() => prepared && void requestSubmission(prepared.shared)} type="button">Review &amp; submit</button>
            {canSubmit && !prepared && <small className="button-hint">Prepare the coded fields in step 2 first.</small>}
          </article>
        </div>
        {caseId === "tamper" && (
          <div className="guard-demo-inline">
            <div><strong>Fail-closed policy guard</strong><span>Simulates a changed public artifact and an injected peer reply; no payer decision request is sent.</span></div>
            <button className="button secondary" disabled={busy} onClick={runTamperDemo} type="button">Run policy guard demo</button>
            {tamperResult && <div className={`guard-result ${tamperResult.blocked ? "blocked" : ""}`} role="status"><strong>{tamperResult.blocked ? "Blocked as expected" : "Guard check incomplete"}</strong><span>{tamperResult.status}</span><span>Artifact mismatch: {tamperResult.artifactMismatch ? "detected" : "not detected"} · Injection flags: {tamperResult.injectionFlags.join(", ") || "none"}</span></div>}
          </div>
        )}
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
        {decision && (
          <div className="receipt-inline" aria-labelledby="receipt-title">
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
          </div>
        )}
      </section>

      <section className="assistant-section" aria-labelledby="assistant-title">
        <div><p className="eyebrow">Card 3 · Browser-run BYOK agent</p><h2 id="assistant-title">Ask the Clinic assistant</h2></div>
        <p>The visitor-provided router, model and key are managed by the browser runtime settings. Keys are never included in Clinic-to-Payer requests.</p>
        <p id="assistant-status" role="status">Connecting the assistant… If this message stays, the workflow above remains available.</p>
        <div id="agent-app">
          <div data-ns-slot="header"></div>
          <div data-ns-slot="chat"></div>
          <div data-ns-slot="agents"></div>
          <div data-ns-slot="settings"></div>
        </div>
      </section>

      {pendingConfirmation && (
        <div className="modal-backdrop">
          <section aria-labelledby="clinic-confirm-title" aria-modal="true" className="confirmation-modal" role="dialog">
            <p className="eyebrow">Clinic page confirmation</p>
            <h2 id="clinic-confirm-title">
              {pendingConfirmation.request.kind === "requirements" ? "Contact the Payer to check requirements?" : "Send these coded fields to the Payer?"}
            </h2>
            {pendingConfirmation.request.kind === "requirements" ? (
              <p>Only the coded procedure_code {pendingConfirmation.request.procedure_code} will be sent for this public requirements lookup.</p>
            ) : (
              <>
                <p>The request is irreversible. No name, synthetic patient ID, date of birth or notes are included.</p>
                <dl>{Object.entries(pendingConfirmation.request.shared_fields).map(([field, value]) => <div key={field}><dt>{field}</dt><dd>{value}</dd></div>)}</dl>
              </>
            )}
            <div className="modal-actions">
              <button className="button secondary" disabled={busy} onClick={() => resolvePageConfirmation(false)} type="button">No, cancel</button>
              <button className="button primary" disabled={busy} onClick={() => resolvePageConfirmation(true)} type="button">
                {pendingConfirmation.request.kind === "requirements" ? "Yes, check requirements" : "Yes, submit coded fields"}
              </button>
            </div>
          </section>
        </div>
      )}
      <footer>PriorMesh demonstration · Synthetic data only · No real patient records or payer integrations</footer>
    </main>
  );
}