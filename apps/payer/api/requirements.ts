import { applyPayerCors, handlePreflight, type PayerApiRequest, type PayerApiResponse, setNoStore } from "./_http.js";
import { getProcedureRequirements } from "./_policy.js";

const procedureCodePattern = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

export default function handler(request: PayerApiRequest, response: PayerApiResponse): void {
  setNoStore(response);
  if (handlePreflight(request, response, "GET, OPTIONS")) {
    return;
  }
  if (!applyPayerCors(request, response)) {
    return;
  }
  if (request.method?.toUpperCase() !== "GET") {
    response.setHeader("Allow", "GET, OPTIONS");
    response.status(405).json({ error: "Method not allowed." });
    return;
  }

  const query = request.query ?? {};
  if (Object.keys(query).some((field) => field !== "procedure_code")) {
    response.status(400).json({ error: "Only procedure_code is accepted." });
    return;
  }
  const procedureCode = query.procedure_code;
  if (typeof procedureCode !== "string" || procedureCode.length > 40 || !procedureCodePattern.test(procedureCode)) {
    response.status(400).json({ error: "A valid coded procedure_code is required." });
    return;
  }

  response.status(200).json(getProcedureRequirements(procedureCode));
}