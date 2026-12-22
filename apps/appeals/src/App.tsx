import { useEffect, useState } from "react";
import {
  APPEALS_PAYER_ORIGIN,
  ACTIVE_EVIDENCE_PACK_SESSION_KEY,
  createDemoEvidencePack,
  decodeEvidencePackFromUrl,
  isAlreadyVerifiedActivePack,
  persistActiveEvidencePack,
  parseEvidencePackJson,
  recordAppealDecision,
  restoreActiveEvidencePack,
  verifyEvidencePack,
  type AppealDecision,
  type EvidenceVerification,
  type ReviewerAction,
  type SignedEvidencePack,
} from "./appeals-service.js";
import {
  APPEALS_ACTIVE_STATE_REQUEST_EVENT,
  APPEALS_VERIFICATION_UPDATE_EVENT,
  type AppealsPageState,
  type AppealsVerificationUpdate,
} from "./appeals-page-events.js";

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
    payer: APPEALS_PAYER_ORIGIN,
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
  const [restoredPack] = useState(() => {
    try {
      return restoreActiveEvidencePack(window.sessionStorage);
    } catch {
      return null;
    }
  });
  const [pack, setPack] = useState<SignedEvidencePack | null>(restoredPack);
  const [inputText, setInputText] = useState(restoredPack ? JSON.stringify(restoredPack, null, 2) : "");
  const [verification, setVerification] = useState<EvidenceVerification | null>(null);
  const [outcome, setOutcome] = useState<AppealDecision | null>(null);
  const [pendingAction, setPendingAction] = useState<ReviewerAction | null>(null);
  const [reasonCode, setReasonCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [alreadyVerified, setAlreadyVerified] = useState(false);

  useEffect(() => {
    try {
      const initialPack = decodeEvidencePackFromUrl(new URL(window.location.href));
      if (initialPack) {
        setPack(initialPack);
        setInputText(JSON.stringify(initialPack, null, 2));
        window.history.replaceState(null, "", window.location.pathname);
        void verifyCandidate(initialPack);
      } else if (restoredPack) {
        setInputText(JSON.stringify(restoredPack, null, 2));
        void verifyCandidate(restoredPack);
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

  useEffect(() => {
    const handleActiveStateRequest = (event: Event) => {
      event.preventDefault();
      (event as CustomEvent<{ respond: (state: AppealsPageState) => void }>).detail.respond({
        pack,
        verification,
        decisionRecorded: Boolean(outcome),
      });
    };
    const handleVerificationUpdate = (event: Event) => {
      const update = (event as CustomEvent<AppealsVerificationUpdate>).detail;
      const sameVerifiedPack = isAlreadyVerifiedActivePack(update.pack, pack, verification, false);
      setPack(update.pack);
      setInputText(JSON.stringify(update.pack, null, 2));
      setVerification(update.verification);
      setAlreadyVerified(update.alreadyVerified === true);
      if (!sameVerifiedPack) {
        setOutcome(null);
        setPendingAction(null);
      }
    };
    window.addEventListener(APPEALS_ACTIVE_STATE_REQUEST_EVENT, handleActiveStateRequest);
    window.addEventListener(APPEALS_VERIFICATION_UPDATE_EVENT, handleVerificationUpdate);
    return () => {
      window.removeEventListener(APPEALS_ACTIVE_STATE_REQUEST_EVENT, handleActiveStateRequest);
      window.removeEventListener(APPEALS_VERIFICATION_UPDATE_EVENT, handleVerificationUpdate);
    };
  }, [pack, verification, outcome]);

  useEffect(() => {
    try {
      if (pack) {
        persistActiveEvidencePack(window.sessionStorage, pack);
      } else {
        window.sessionStorage.removeItem(ACTIVE_EVIDENCE_PACK_SESSION_KEY);
      }
    } catch {
      // Session storage is optional; the page remains usable when browser storage is unavailable.
    }
  }, [pack]);

  async function verifyCandidate(candidate: SignedEvidencePack) {
    if (isAlreadyVerifiedActivePack(candidate, pack, verification, Boolean(outcome))) {
      setError("");
      setAlreadyVerified(true);
      return;
    }
    setAlreadyVerified(false);
    setBusy(true);
    setError("");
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
    setAlreadyVerified(false);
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
    setAlreadyVerified(false);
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
    setAlreadyVerified(false);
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
          <SiteSwitcher active="appeals" />
        </div>
        <span className="synthetic-badge">Synthetic demo data</span>
      </header>

      <section className="appeals-notice" aria-label="Synthetic-data and privacy notice">
        <strong>Synthetic demo data only</strong>
        <span>No patient name, synthetic patient ID, date of birth, or free-text clinical notes are requested or stored.</span>
        <span className="field-note">FHIR-aligned fields</span>
      </section>

      <section className="panel intake-panel" aria-labelledby="intake-title">
        <div className="section-heading">
          <div><p className="eyebrow">Card 1 · Evidence pack and independent verification</p><h2 id="intake-title">Verify a signed denial</h2></div>
          {busy && <span className="busy-indicator" role="status">Verifying…</span>}
        </div>
        <div className="demo-buttons" aria-label="Judge demo packs">
          <button className="demo-pill" disabled={busy} onClick={() => void loadDemo("valid")} type="button">1. Valid signed denial</button>
          <button className="demo-pill" disabled={busy} onClick={() => void loadDemo("tampered")} type="button">2. Tampered receipt</button>
          <button className="demo-pill" disabled={busy} onClick={() => void loadDemo("expired")} type="button">3. Expired receipt</button>
        </div>
        <div className="verification-heading">
          <div>
            <p className="muted-copy">Run a judge demo, open a Clinic handoff, or verify a loaded pack. Verification stays in this browser.</p>
            <h3 id="verification-title">Independent verification checks</h3>
          </div>
          <div className="verification-controls">
            <span className={`verification-badge ${verification?.valid ? "passed" : verification ? "failed" : "waiting"}`}>
              {verification?.valid ? "Verified denial" : verification ? "Blocked" : "Not verified"}
            </span>
            <button className="button secondary" disabled={busy || !pack} onClick={() => pack && void verifyCandidate(pack)} type="button">Verify evidence pack</button>
          </div>
        </div>
        {alreadyVerified && <p className="already-verified" role="status">This exact pack is already verified in this panel; its one-time nonce was not checked again.</p>}
        <details className="evidence-details">
          <summary>Paste or upload raw JSON evidence pack</summary>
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
              setAlreadyVerified(false);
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
          </div>
          <p className="muted-copy">Loading and verification do not send the pack to the model router. The assistant receives only content you choose to include in chat.</p>
        </details>
        {error && <p className="error-banner" role="alert">{error}</p>}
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

      <section className="panel review-panel" aria-labelledby="review-panel-title">
        <div className="section-heading">
          <div><p className="eyebrow">Card 2 · Minimised case and human reviewer</p><h2 id="review-panel-title">Review the verified denial</h2></div>
          {verification?.valid && pack && <span className="decision-badge denied">Verified denial</span>}
        </div>
        <div className="review-grid">
          <div className="case-panel" aria-labelledby="case-title">
            <h3 id="case-title">Only disclosed coded data</h3>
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
                <p className="privacy-assurance">Zero patient-identifying fields: no patient name, synthetic ID, date of birth, or free-text clinical notes are present.</p>
              </>
            ) : <p className="empty-state">The minimised case details appear only after the denial receipt and pack fields verify.</p>}
          </div>
          <div className="reviewer-panel" aria-labelledby="reviewer-title">
            <h3 id="reviewer-title">Human utilisation review</h3>
            <p className="muted-copy">An agent cannot record this irreversible action. A verified denial and explicit page confirmation are required.</p>
            <label className="input-label" htmlFor="reason-code">Optional coded reason</label>
            <input id="reason-code" className="reason-input" maxLength={40} onChange={(event) => setReasonCode(event.target.value)} pattern="[A-Z0-9]+(-[A-Z0-9]+)*" placeholder="e.g. REVIEW-01" value={reasonCode} />
            <div className="review-actions">
              <button className="button primary" disabled={!canDecide} onClick={() => setPendingAction("approve_override")} type="button">Approve / Overturn Denial</button>
              <button className="button secondary" disabled={!canDecide} onClick={() => setPendingAction("uphold_denial")} type="button">Uphold Denial</button>
            </div>
            {!verification?.valid && <small className="button-hint">Review actions unlock only after independent verification passes.</small>}
            {outcome && (
              <div className="outcome-banner" role="status">
                <strong>{outcome.outcome === "overturned_approved" ? "Denial overturned — approved by human reviewer" : "Denial upheld by human reviewer"}</strong>
                <span>Request {outcome.request_id} · Rule {outcome.rule_id} · Recorded {displayTime(outcome.recorded_at)}</span>
                {outcome.reason_code && <span>Reason code: {outcome.reason_code}</span>}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="panel assistant-panel" aria-labelledby="assistant-title">
        <div><p className="eyebrow">Card 3 · Browser-run BYOK agent</p><h2 id="assistant-title">Ask the Appeals assistant</h2></div>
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