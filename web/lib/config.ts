export const API_BASE_URL =
  process.env.API_BASE_URL ?? "http://127.0.0.1:8000";

// Shared secret for the FastAPI backend (it has no auth of its own). Spread
// into every proxied fetch's headers; empty when unset (bare local dev).
export const API_AUTH_HEADERS: Record<string, string> = process.env.API_TOKEN
  ? { "x-api-token": process.env.API_TOKEN }
  : {};
