interface HealthResponse {
  ok: true;
  service: "priormesh-payer";
}

interface ApiResponse {
  status(code: number): {
    json(body: HealthResponse): void;
  };
}

export default function handler(_request: unknown, response: ApiResponse): void {
  response.status(200).json({ ok: true, service: "priormesh-payer" });
}