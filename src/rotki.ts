import { z } from "zod";

const DEFAULT_BASE_URL = "http://127.0.0.1:4242/api/1";

export interface RotkiClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
}

export class RotkiClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(opts: RotkiClientOptions = {}) {
    this.baseUrl = opts.baseUrl ?? process.env.ROTKI_MCP_BASE_URL ?? DEFAULT_BASE_URL;
    const envTimeout = Number(process.env.ROTKI_MCP_TIMEOUT_MS || '0');
    this.timeoutMs = opts.timeoutMs ?? (Number.isFinite(envTimeout) && envTimeout > 0 ? envTimeout : 120_000);
  }

  private async _fetch<T>(path: string, init?: RequestInit): Promise<T> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const method = (init?.method || 'GET').toUpperCase();
      const headers: Record<string, string> = { ...(init?.headers as any) };
      if (method !== 'GET' && method !== 'HEAD') {
        headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
      }
      const res = await fetch(`${this.baseUrl}${path}`, { ...init, headers, signal: ctrl.signal });
      const text = await res.text();
      let json: any;
      try { json = text ? JSON.parse(text) : {}; } catch { json = { result: null, message: text }; }
      if (!res.ok) {
        const msg = json?.message ?? `HTTP ${res.status}`;
        throw new Error(msg);
      }
      return json as T;
    } finally {
      clearTimeout(t);
    }
  }

  async ping(): Promise<boolean> {
    const out = await this._fetch<{ result: any; message: string }>("/ping");
    return out != null;
  }

  async createUser(name: string, password: string): Promise<void> {
    await this._fetch("/users", {
      method: "PUT",
      body: JSON.stringify({
        async_query: false,
        name,
        password,
        premium_api_key: "",
        premium_api_secret: "",
        sync_database: false,
        initial_settings: null,
      }),
    });
  }

  async login(name: string, password: string): Promise<void> {
    await this._fetch(`/users/${encodeURIComponent(name)}`, {
      method: "POST",
      body: JSON.stringify({
        async_query: false,
        password,
        sync_approval: "yes",
        resume_from_backup: false,
      }),
    });
  }

  async isLoggedInProbe(): Promise<boolean> {
    try {
      // A simple endpoint that requires login
      await this.getBalances();
      return true;
    } catch {
      return false;
    }
  }

  async getBalances(): Promise<any> {
    return this._fetch("/balances");
  }

  async getValueDistribution(): Promise<any> {
    return this._fetch("/statistics/value_distribution");
  }

  async getNetvalue(): Promise<any> {
    return this._fetch("/statistics/netvalue");
  }

  async queryHistoryEvents(args: {
    from_timestamp: number;
    to_timestamp: number;
    limit?: number;
    offset?: number;
    event_identifiers?: string[] | null;
    tx_hashes?: string[] | null;
    counterparties?: string[] | null;
  }): Promise<any> {
    const body = {
      group_by_event_ids: false,
      from_timestamp: args.from_timestamp,
      to_timestamp: args.to_timestamp,
      limit: args.limit ?? 200,
      offset: args.offset ?? 0,
      event_identifiers: args.event_identifiers ?? null,
      tx_hashes: args.tx_hashes ?? null,
      counterparties: args.counterparties ?? null,
    };
    return this._fetch("/history/events", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async latestPrices(assets: string[], target_asset = 'USD'): Promise<any> {
    return this._fetch("/assets/prices/latest", {
      method: "POST",
      body: JSON.stringify({ assets, target_asset, ignore_cache: false, async_query: false }),
    });
  }

  async counterparties(): Promise<any> {
    return this._fetch("/history/events/counterparties");
  }
}

export const EnvLoginSchema = z.object({
  user: z.string().min(1),
  password: z.string().min(1),
});

export function readEnvLogin(): { user: string; password: string } | null {
  const user = process.env.ROTKI_MCP_USER ?? "";
  const password = process.env.ROTKI_MCP_PASSWORD ?? "";
  const parsed = EnvLoginSchema.safeParse({ user, password });
  return parsed.success ? parsed.data : null;
}
