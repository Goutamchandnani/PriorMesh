import { useEffect, useState } from "react";
import {
  APPEALS_PAYER_ORIGIN,
  createDemoEvidencePack,
  decodeEvidencePackFromUrl,
  parseEvidencePackJson,
  recordAppealDecision,
  verifyEvidencePack,
  type AppealDecision,
  type EvidenceVerification,
  type ReviewerAction,
  type SignedEvidencePack,
} from "./appeals-service.js";

const checkLabels: Record<keyof EvidenceVerification["checks"], string> = {
  signature: "Ed25519 signature",
  issuerAndKid: "Payer issuer and key ID",
  expiry: "Receipt expiry",
  replay: "One-time nonce / replay",
  sharedFields: "Request and shared-field match",
  decision: "Denial eligible for appeal",
  untrustedText: "Untrusted-text guard",
};

function displayTime(value: string): string {
  return new Date(value).toLocaleString();
}

export default function App() {
  const [pack, setPack] = useState<SignedEvidencePack | null>(null);
  const [inputText, setInputText] = useState("");
  const [verification, setVerification] = useState<EvidenceVerification | null>(null);
  const [outcome, setOutcome] = useState<AppealDecision | null>(null);
  const [pendingAction, setPendingAction] = useState<ReviewerAction | null>(null);
  const [reasonCode, setReasonCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const initialPack = decodeEvidencePackFromUrl(new URL(window.location.href));
      if (initialPack) {
        setPack(initialPack);
        setInputText(JSON.stringify(initialPack, null, 2));
        window.history.replaceState(null, "", window.location.pathname);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The handoff URL could not be read.");
    }

    const status = document.getElementById("assistant-status");
    const siteModuleUrl = new URL("/site.js", window.location.href).href;
    import(/* @vite-ignore */ siteModuleUrl)
      .then(({ bootAssistant }) => bootAssistant())
      .then(() => {
        if (status) {
          status.textContent = "Assistant ready. Add your own router, model and key in browser settings.";
        }
      })
      .catch((reason: unknown) => {
        if (status) {
          const detail = reason instanceof Error ? reason.message : "startup failed";
          status.textContent = `The assistant could not load (${detail}). Evidence intake and review remain available.`;
        }
        console.error("Appeals assistant startup failed", reason);
      });
  }, []);

  async function verifyCandidate(candidate: SignedEvidencePack) {
    setBusy(true);
    setError("");
    setOutcome(null);
    setPack(candidate);
    try {
      const result = await verifyEvidencePack(candidate);
      setVerification(result);
      setPack(result.pack ?? candidate);
    } catch (reason) {
      setVerification(null);
      setError(reason instanceof Error ? reason.message : "Evidence verification failed closed.");
    } finally {
      setBusy(false);
    }
  }

  function loadText() {
    setError("");
    setVerification(null);
    setOutcome(null);
    try {
      const candidate = parseEvidencePackJson(inputText);
      setPack(candidate);
    } catch (reason) {
      setPack(null);
      setError(reason instanceof Error ? reason.message : "Evidence pack could not be loaded.");
    }
  }

  async function loadFile(file?: File) {
    if (!file) {
      return;
    }
    setError("");
    try {
      const text = await file.text();
      const candidate = parseEvidencePackJson(text);
      setInputText(JSON.stringify(candidate, null, 2));
      setPack(candidate);
      setVerification(null);
      setOutcome(null);
    } catch (reason) {
      setPack(null);
      setVerification(null);
      setError(reason instanceof Error ? reason.message : "Evidence file could not be loaded.");
    }
  }

  async function loadDemo(kind: "valid" | "tampered" | "expired") {
    setBusy(true);
    setError("");
    setOutcome(null);
    try {
      const candidate = await createDemoEvidencePack(kind);
      setInputText(JSON.stringify(candidate, null, 2));
      await verifyCandidate(candidate);
    } catch (reason) {
      setPack(null);
      setVerification(null);
      setError(reason instanceof Error ? reason.message : "The payer demo request failed.");
      setBusy(false);
    }
  }

  function confirmDecision() {
    if (!pack || !verification?.valid || !pendingAction) {
      setError("A verified denial and a selected reviewer action are required.");
      setPendingAction(null);
      return;
    }
    try {
      const result = recordAppealDecision(pack, pendingAction, {
        confirmed: true,
        ...(reasonCode.trim() ? { reasonCode: reasonCode.trim() } : {}),
      });
      setOutcome(result);
      setPendingAction(null);
      setError("");
    } catch (reason) {
      setPendingAction(null);
      setError(reason instanceof Error ? reason.message : "The reviewer decision was not recorded.");
    }
  }

  const canDecide = verification?.valid === true && !outcome && !busy;

  return (
    <main className="appeals-shell">
      <header className="appeals-hero">
        <div>
          <p className="eyebrow">PriorMesh · Utilisation Review</p>
          <h1>Verify the evidence. Keep review human.</h1>
          <p className="hero-copy">Appeals accepts only a signed denial receipt and the exact FHIR-aligned coded fields disclosed to the payer.</p>
        </div>
        <span className="synthetic-badge">Synthetic demo data</span>
      </header>

      <section className="appeals-notice" aria-label="Synthetic-data and privacy notice">
        <strong>Synthetic demo data only</strong>
        <span>No patient name, synthetic patient ID, date of birth, or free-text clinical notes are requested or stored.</span>
        <span className="field-note">FHIR-aligned fields</span>
      </section>

      <section className="panel assistant-panel" aria-labelledby="assistant-title">
        <div><p className="eyebrow">Browser-run agent · Bring your own key</p><h2 id="assistant-title">Ask the Appeals assistant</h2></div>
        <p className="muted-copy">The visitor's router, model and key are managed by the browser runtime. Evidence packs and receipt data are not sent to the model unless the visitor chooses to include them in a chat.</p>
        <p className="origin-note">Payer verification key origin: {APPEALS_PAYER_ORIGIN}</p>
        <p id="assistant-status" role="status">Connecting the assistant… Evidence intake and review controls remain available.</p>
        <div id="agent-app">
          <div data-ns-slot="header"></div>
          <div data-ns-slot="chat"></div>
          <div data-ns-slot="agents"></div>
          <div data-ns-slot="settings"></div>
        </div>
      </section>

      <section className="panel intake-panel" aria-labelledby="intake-title">
        <div className="section-heading">
          <div><p className="eyebrow">Signed evidence pack intake</p><h2 id="intake-title">Receive a denial for review</h2></div>
          {busy && <span className="busy-indicator" role="status">Verifying…</span>}
        </div>
        <p className="muted-copy">Open a Clinic handoff URL, paste the minimal JSON pack, or load a JSON file. Loading and verification do not send the pack to the model router; you control what you include in assistant chat.</p>
        <label className="input-label" htmlFor="evidence-json">Evidence pack JSON</label>
        <textarea
          id="evidence-json"
          className="evidence-input"
          onChange={(event) => {
            setInputText(event.target.value);
            setPack(null);
            setVerification(null);
            setOutcome(null);
            setPendingAction(null);
          }}
          placeholder={'{"request_id":"…","shared_fields":{…},"receipt":{…}}'}
          spellCheck={false}
          value={inputText}
        />
        <div className="intake-actions">
          <button className="button primary" disabled={busy || !inputText.trim()} onClick={loadText} type="button">Load JSON</button>
          <label className="button secondary file-button">
            Load JSON file
            <input accept="application/json,.json" onChange={(event) => void loadFile(event.currentTarget.files?.[0])} type="file" />
          </label>
          <button className="button secondary" disabled={busy || !pack} onClick={() => pack && void verifyCandidate(pack)} type="button">Verify evidence pack</button>
        </div>
        <div className="demo-buttons" aria-label="Judge demo packs">
          <span>Judge demos · each pack uses a fresh payer-signed denial receipt</span>
          <button className="text-button" disabled={busy} onClick={() => void loadDemo("valid")} type="button">1. Valid signed denial</button>
          <button className="text-button" disabled={busy} onClick={() => void loadDemo("tampered")} type="button">2. Tampered receipt</button>
          <button className="text-button" disabled={busy} onClick={() => void loadDemo("expired")} type="button">3. Expired receipt</button>
        </div>
        {error && <p className="error-banner" role="alert">{error}</p>}
      </section>

      <section className="panel verification-panel" aria-labelledby="verification-title">
        <div className="section-heading">
          <div><p className="eyebrow">Independent cryptographic verification</p><h2 id="verification-title">Verification checks</h2></div>
          <span className={`verification-badge ${verification?.valid ? "passed" : verification ? "failed" : "waiting"}`}>
            {verification?.valid ? "Verified denial" : verification ? "Blocked" : "Not verified"}
          </span>
        </div>
        {verification ? (
          <>
            <dl className="checks-list">
              {(Object.entries(verification.checks) as Array<[keyof EvidenceVerification["checks"], EvidenceVerification["checks"][keyof EvidenceVerification["checks"]]]>).map(([key, check]) => (
                <div key={key}>
                  <dt>{checkLabels[key]}</dt>
                  <dd className={check.valid === true ? "check-pass" : check.valid === false ? "check-fail" : "check-pending"}>
                    <strong>{check.valid === true ? "PASS" : check.valid === false ? "FAIL" : "NOT CHECKED"}</strong>
                    <span>{check.detail}</span>
                  </dd>
                </div>
              ))}
            </dl>
            {verification.reason && <p className="verification-reason">{verification.reason}</p>}
          </>
        ) : <p className="empty-state">Load a pack and run independent verification. Decisions stay disabled until every required check passes.</p>}
      </section>

      <section className="panel case-panel" aria-labelledby="case-title">
        <div className="section-heading">
          <div><p className="eyebrow">Minimised case view</p><h2 id="case-title">Only disclosed coded data</h2></div>
          {verification?.valid && pack && <span className="decision-badge denied">Denied</span>}
        </div>
        {verification?.valid && pack ? (
          <>
            <dl className="case-summary-list">
              <div><dt>Request ID</dt><dd>{pack.request_id}</dd></div>
              <div><dt>Denied rule ID</dt><dd>{pack.receipt.rule_id}</dd></div>
              <div><dt>Payer key ID</dt><dd>{pack.receipt.kid}</dd></div>
              <div><dt>Receipt expires</dt><dd>{displayTime(pack.receipt.expires_at)}</dd></div>
            </dl>
            <h3>Shared FHIR-aligned coded fields</h3>
            <dl className="shared-fields-list">
              {Object.entries(pack.shared_fields).map(([field, value]) => <div key={field}><dt>{field}</dt><dd>{value}</dd></div>)}
            </dl>
            <p className="privacy-assurance">No patient name, synthetic patient ID, date of birth, or free-text clinical notes are present in this evidence pack.</p>
          </>
        ) : <p className="empty-state">The minimised case details appear only after the denial receipt and pack fields verify.</p>}
      </section>

      <section className="panel reviewer-panel" aria-labelledby="reviewer-title">
        <div className="section-heading">
          <div><p className="eyebrow">Human utilisation review</p><h2 id="reviewer-title">Record the reviewer outcome</h2></div>
        </div>
        <p className="muted-copy">An agent cannot record this irreversible action. A verified denial and explicit confirmation in this page are required.</p>
        <label className="input-label" htmlFor="reason-code">Optional coded reason</label>
        <input id="reason-code" className="reason-input" maxLength={40} onChange={(event) => setReasonCode(event.target.value)} pattern="[A-Z0-9]+(-[A-Z0-9]+)*" placeholder="e.g. REVIEW-01" value={reasonCode} />
        <div className="review-actions">
          <button className="button primary" disabled={!canDecide} onClick={() => setPendingAction("approve_override")} type="button">Approve / Overturn Denial</button>
          <button className="button secondary" disabled={!canDecide} onClick={() => setPendingAction("uphold_denial")} type="button">Uphold Denial</button>
        </div>
        {!verification?.valid && <small className="button-hint">Both review actions are disabled until independent verification passes.</small>}
        {outcome && (
          <div className="outcome-banner" role="status">
            <strong>{outcome.outcome === "overturned_approved" ? "Denial overturned — approved by human reviewer" : "Denial upheld by human reviewer"}</strong>
            <span>Request {outcome.request_id} · Rule {outcome.rule_id} · Recorded {displayTime(outcome.recorded_at)}</span>
            {outcome.reason_code && <span>Reason code: {outcome.reason_code}</span>}
          </div>
        )}
      </section>

      <footer>Synthetic demonstration only. The demo public key is not a production trust anchor.</footer>

      {pendingAction && (
        <div className="modal-backdrop">
          <section aria-labelledby="confirm-title" aria-modal="true" className="confirmation-modal" role="dialog">
            <p className="eyebrow">Page confirmation · irreversible review action</p>
            <h2 id="confirm-title">Confirm this human decision?</h2>
            <p>{pendingAction === "approve_override" ? "This will record an appeal outcome of overturned_approved." : "This will record an appeal outcome of denial_upheld."}</p>
            {pack && <dl><div><dt>Request ID</dt><dd>{pack.request_id}</dd></div><div><dt>Denied rule ID</dt><dd>{pack.receipt.rule_id}</dd></div></dl>}
            <div className="modal-actions">
              <button className="button secondary" onClick={() => setPendingAction(null)} type="button">No, cancel</button>
              <button className="button primary" disabled={!canDecide} onClick={confirmDecision} type="button">Yes, record decision</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}