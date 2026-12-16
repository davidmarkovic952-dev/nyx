export type Ritual = "burn" | "capsule" | "vigil";

export interface DropStatus {
  id: string;
  ritual: Ritual;
  state: "ready" | "sealed" | "burned";
  has_passphrase: boolean;
  attempts_left: number;
  unlock_at: string | null;
  expires_at: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "error", data.message ?? "Something went wrong", data);
  return data as T;
}

export const api = {
  create: (body: Record<string, unknown>) =>
    request<{ id: string; manage_token: string; unlock_at: string | null }>("POST", "/drops", body),
  status: (id: string) => request<DropStatus>("GET", `/drops/${id}`),
  open: (id: string, proof: string) =>
    request<{ envelope: string; ritual: Ritual }>("POST", `/drops/${id}/open`, undefined, { "x-access-proof": proof }),
  keepVigil: (id: string, token: string) =>
    request<unknown>("POST", `/drops/${id}/vigil`, undefined, { "x-manage-token": token }),
  destroy: (id: string, token: string) => request<void>("DELETE", `/drops/${id}`, undefined, { "x-manage-token": token }),
};
