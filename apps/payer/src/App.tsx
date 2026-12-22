import { InMemoryNonceStore, verifyReceipt } from "@priormesh/consent-receipt";
import { type FormEvent, useEffect, useRef, useState } from "react";

interface PublicKeyDocument {
  kid: string;
  issuer: string;
  kty: "OKP";
  crv: "Ed25519";
  x: string;
  note: string;
}

interface Receipt {
  decision: "approved" | "denied" | "more_info_required";
  request_id: string;
  rule_id: string;
  coverage_cap?: number | { amount: number; currency: string };
  shared_fields: string[];
  issued_at: string;
  expires_at: string;
  nonce: string;
  signature: string;
}

interface DecisionResponse {
  receipt: Receipt;
  summary: string;
  rationale?: string;
  missing_fields?: string[];
}

interface RequirementsResponse {
  procedure_code: string;
  requires_prior_authorisation: boolean;
  required_fields: string[];
  optional_fields: string[];
}

interface DecisionForm {
  request_id: string;
  procedure_code: string;
  diagnosis_code: string;
  plan_tier: string;
  clinical_justification_code: string;
}

const presets: Array<{ label: string; values: DecisionForm }> = [
  {
    label: "Approved MRI",
    values: {
      request_id: "demo-mri-001",
      procedure_code: "MRI-LUMBAR",
      diagnosis_code: "M54.5",
      plan_tier: "GOLD",
      clinical_justification_code: "",
    },
  },
  {
    label: "More information",
    values: {
      request_id: "demo-ct-chest-001",
      procedure_code: "CT-CHEST",
      diagnosis_code: "R07.9",
      plan_tier: "GOLD",
      clinical_justification_code: "",
    },
  },
  {
    label: "Denied screening",
    values: {
      request_id: "demo-screening-001",
      procedure_code: "MRI-LUMBAR",
      diagnosis_code: "Z00.0",
      plan_tier: "GOLD",
      clinical_justification_code: "",
    },
  },
];

const defaultForm = presets[0].values;

function toPublicJwk(document: PublicKeyDocument): JsonWebKey {
  return {
    kty: document.kty,
    crv: document.crv,
    x: document.x,
    alg: "EdDSA",
    ext: true,
    key_ops: ["verify"],
  };
}

function displayDate(value: string): string {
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
  const [form, setForm] = useState<DecisionForm>({ ...defaultForm });
  const [publicKey, setPublicKey] = useState<PublicKeyDocument | null>(null);
  const [requirements, setRequirements] = useState<RequirementsResponse | null>(null);
  const [decision, setDecision] = useState<DecisionResponse | null>(null);
  const [verification, setVerification] = useState("Not verified yet");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const nonceStore = useRef(new InMemoryNonceStore());

  useEffect(() => {
    const status = document.getElementById("assistant-status");
    const siteModuleUrl = new URL("/site.js", window.location.href).href;
    let active = true;

    fetch("/payer-public-key.json")
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("Public verification key could not be loaded.");
        }
        return response.json() as Promise<PublicKeyDocument>;
      })
      .then((key) => {
        if (active) {
          setPublicKey(key);
        }
      })
      .catch(() => {
        if (active) {
          setVerification("Public verification key unavailable");
        }
      });

    import(/* @vite-ignore */ siteModuleUrl)
      .then(({ bootAssistant }) => bootAssistant())
      .then(() => {
        if (status && active) {
          status.textContent = "Assistant ready. Add your own model key in AI model settings to chat.";
        }
      })
      .catch((error: unknown) => {
        if (status && active) {
          status.textContent = "The assistant could not load. The synthetic decision panel remains available.";
        }
        console.error("Assistant startup failed", error);
      });

    return () => {
      active = false;
    };
  }, []);

  async function checkRequirements() {
    setBusy(true);
    setError("");
    try {
      const url = new URL("/api/requirements", window.location.origin);
      url.searchParams.set("procedure_code", form.procedure_code);
      const response = await fetch(url);
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error ?? "Requirements could not be checked.");
      }
      setRequirements(body as RequirementsResponse);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Requirements could not be checked.");
    } finally {
      setBusy(false);
    }
  }

  function requestEvaluation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConfirmationOpen(true);
  }

  async function evaluateRequest() {
    setConfirmationOpen(false);
    setBusy(true);
    setError("");
    setDecision(null);
    setVerification("Verifying receipt…");
    try {
      const payload = {
        request_id: form.request_id,
        procedure_code: form.procedure_code,
        diagnosis_code: form.diagnosis_code,
        plan_tier: form.plan_tier,
        ...(form.clinical_justification_code
          ? { clinical_justification_code: form.clinical_justification_code }
          : {}),
      };
      const response = await fetch("/api/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error ?? "The synthetic decision could not be created.");
      }

      const result = body as DecisionResponse;
      setDecision(result);
      if (!publicKey) {
        setVerification("Cannot verify: public key unavailable");
      } else {
        const verified = await verifyReceipt(result.receipt, toPublicJwk(publicKey), {
          expectedIssuer: publicKey.issuer,
          nonceStore: nonceStore.current,
        });
        setVerification(verified.valid ? "Verified · Ed25519 signature valid" : `Rejected · ${verified.reason ?? "invalid receipt"}`);
      }
    } catch (requestError) {
      setVerification("No receipt to verify");
      setError(requestError instanceof Error ? requestError.message : "The synthetic decision could not be created.");
    } finally {
      setBusy(false);
    }
  }

  function applyPreset(values: DecisionForm) {
    setForm({ ...values });
    setRequirements(null);
    setDecision(null);
    setVerification("Not verified yet");
    setError("");
  }

  const formattedCap = decision?.receipt.coverage_cap === undefined
    ? "Not included"
    : typeof decision.receipt.coverage_cap === "number"
      ? String(decision.receipt.coverage_cap)
      : `${decision.receipt.coverage_cap.amount} ${decision.receipt.coverage_cap.currency}`;

  return (
    <main className="page-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">PriorMesh · Payer Trust</p>
          <h1>Prior authorisation, with less data exposed.</h1>
          <p className="hero-copy">A synthetic payer demonstration that answers coded requirements and returns a verifiable decision receipt.</p>
          <SiteSwitcher active="payer" />
        </div>
        <div className="trust-chip" aria-label="Public signing key">
          <span className="status-dot" />
          <span>Public key · {publicKey?.kid ?? "Loading…"}</span>
        </div>
      </header>

      <div className="notice-row">
        <p className="synthetic-banner"><strong>Synthetic demo data</strong> · No real patient records or payer integrations.</p>
        <p className="field-note">FHIR-aligned fields</p>
      </div>

      <section className="demo-panel" aria-labelledby="demo-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Decision sandbox</p>
            <h2 id="demo-title">Test a coded request</h2>
          </div>
          <span className="key-badge">{publicKey?.kid ?? "Loading public key"}</span>
        </div>
        <p className="section-copy">Only the listed coded fields are sent to the payer decision endpoint. Names, identifiers, notes, and model keys are not accepted.</p>

        <div className="preset-row" aria-label="Synthetic decision presets">
          {presets.map((preset) => (
            <button className="preset-button" key={preset.label} onClick={() => applyPreset(preset.values)} type="button">
              {preset.label}
            </button>
          ))}
        </div>

        <form className="request-form" onSubmit={requestEvaluation}>
          <label htmlFor="request-id">
            Request ID
            <input id="request-id" maxLength={80} name="request_id" onChange={(event) => setForm({ ...form, request_id: event.target.value })} required value={form.request_id} />
          </label>
          <label htmlFor="procedure-code">
            Procedure code
            <input id="procedure-code" maxLength={40} name="procedure_code" onChange={(event) => setForm({ ...form, procedure_code: event.target.value.toUpperCase() })} required value={form.procedure_code} />
          </label>
          <label htmlFor="diagnosis-code">
            Diagnosis code
            <input id="diagnosis-code" maxLength={12} name="diagnosis_code" onChange={(event) => setForm({ ...form, diagnosis_code: event.target.value.toUpperCase() })} required value={form.diagnosis_code} />
          </label>
          <label htmlFor="plan-tier">
            Plan tier
            <select id="plan-tier" name="plan_tier" onChange={(event) => setForm({ ...form, plan_tier: event.target.value })} value={form.plan_tier}>
              <option value="GOLD">GOLD</option>
              <option value="SILVER">SILVER</option>
              <option value="BRONZE">BRONZE</option>
            </select>
          </label>
          <label className="full-width" htmlFor="clinical-justification-code">
            Clinical justification code <span className="optional-label">optional</span>
            <input id="clinical-justification-code" maxLength={40} name="clinical_justification_code" onChange={(event) => setForm({ ...form, clinical_justification_code: event.target.value.toUpperCase() })} value={form.clinical_justification_code} />
          </label>
          <div className="form-actions full-width">
            <button className="secondary-button" disabled={busy} onClick={checkRequirements} type="button">Check requirements</button>
            <button className="primary-button" disabled={busy} type="submit">{busy ? "Checking…" : "Evaluate request"}</button>
          </div>
        </form>

        {error && <p className="error-message" role="alert">{error}</p>}

        {requirements && (
          <div className="requirements-card" aria-live="polite">
            <h3>Requirements · {requirements.procedure_code}</h3>
            <p>Prior authorisation required: <strong>{requirements.requires_prior_authorisation ? "Yes" : "No"}</strong></p>
            <p>Minimum coded fields: {requirements.required_fields.join(", ")}</p>
            {requirements.optional_fields.length > 0 && <p>Optional coded fields: {requirements.optional_fields.join(", ")}</p>}
          </div>
        )}
      </section>

      {decision && (
        <section className="receipt-panel" aria-labelledby="receipt-title" aria-live="polite">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Signed decision</p>
              <h2 id="receipt-title">Receipt inspector</h2>
            </div>
            <span className={`decision-badge decision-${decision.receipt.decision}`}>
              {decision.receipt.decision.replaceAll("_", " ")}
            </span>
          </div>
          <p className="decision-summary">{decision.summary}</p>
          {decision.rationale && <p className="decision-rationale">{decision.rationale}</p>}
          {decision.missing_fields && <p className="missing-fields">Missing coded fields: {decision.missing_fields.join(", ")}</p>}
          <dl className="receipt-details">
            <div><dt>Rule ID</dt><dd>{decision.receipt.rule_id}</dd></div>
            <div><dt>Coverage cap</dt><dd>{formattedCap}</dd></div>
            <div><dt>Shared fields</dt><dd>{decision.receipt.shared_fields.join(", ")}</dd></div>
            <div><dt>Issued</dt><dd>{displayDate(decision.receipt.issued_at)}</dd></div>
            <div><dt>Expires</dt><dd>{displayDate(decision.receipt.expires_at)}</dd></div>
            <div><dt>Nonce</dt><dd className="mono">{decision.receipt.nonce}</dd></div>
          </dl>
          <p className={verification.startsWith("Verified") ? "verification-status verified" : "verification-status"} role="status">
            {verification}
          </p>
          <details>
            <summary>View signed receipt JSON</summary>
            <pre>{JSON.stringify(decision.receipt, null, 2)}</pre>
          </details>
        </section>
      )}

      <section className="assistant-panel" aria-labelledby="assistant-title">
        <p className="eyebrow">Browser-based agent</p>
        <h2 id="assistant-title">Ask the payer authorisation assistant</h2>
        <p id="assistant-status" role="status">Connecting the assistant… Add your own model key in AI model settings to chat.</p>
        <div id="agent-app">
          <div data-ns-slot="header"></div>
          <div data-ns-slot="chat"></div>
          <div data-ns-slot="agents"></div>
          <div data-ns-slot="settings"></div>
        </div>
      </section>
      {confirmationOpen && (
        <div className="modal-backdrop">
          <section aria-labelledby="evaluate-confirm-title" aria-modal="true" className="confirmation-modal" role="dialog">
            <p className="eyebrow">Payer page confirmation</p>
            <h2 id="evaluate-confirm-title">Evaluate this synthetic request?</h2>
            <p>Only these coded fields will be sent to the Payer decision endpoint. This action does not include patient identifiers, free-text notes, or your model key.</p>
            <dl>
              <div><dt>Request ID</dt><dd>{form.request_id}</dd></div>
              <div><dt>Procedure</dt><dd>{form.procedure_code}</dd></div>
              <div><dt>Diagnosis</dt><dd>{form.diagnosis_code}</dd></div>
              <div><dt>Plan tier</dt><dd>{form.plan_tier}</dd></div>
              {form.clinical_justification_code && <div><dt>Justification code</dt><dd>{form.clinical_justification_code}</dd></div>}
            </dl>
            <div className="modal-actions">
              <button className="secondary-button" disabled={busy} onClick={() => setConfirmationOpen(false)} type="button">No, cancel</button>
              <button className="primary-button" disabled={busy} onClick={() => void evaluateRequest()} type="button">Yes, evaluate request</button>
            </div>
          </section>
        </div>
      )}
      <footer>
        <p>PriorMesh demonstrates minimal, named-field exchange. It is not a real coverage determination or a production trust service.</p>
        {publicKey && <p>{publicKey.note}</p>}
      </footer>
    </main>
  );
}