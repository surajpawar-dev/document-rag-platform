import { apiConfig } from "./config";
import { requestJson } from "./http";

/** A personal API key as listed. The key itself is only returned once, when it is made. */
export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
}

export interface CreatedApiKey {
  key: ApiKey;
  secret: string;
}

const keysUrl = `${apiConfig.authBase}/api/v1/auth/api-keys`;

/** Where a script swaps a key for an access token. */
export const apiKeyTokenUrl = `${keysUrl}/token`;

export function listApiKeys() {
  return requestJson<ApiKey[]>(keysUrl);
}

export function createApiKey(name: string, expiresInDays: number | null) {
  return requestJson<CreatedApiKey>(keysUrl, {
    method: "POST",
    body: JSON.stringify({ name, expiresInDays })
  });
}

export function revokeApiKey(id: string) {
  return requestJson<void>(`${keysUrl}/${encodeURIComponent(id)}`, { method: "DELETE" });
}
