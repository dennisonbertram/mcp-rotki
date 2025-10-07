import { z } from "zod";
import { RotkiClient, readEnvLogin } from "./rotki.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

async function bootstrap() {
  const mcp = new McpServer({ name: "rotki-mcp", version: "0.1.0" });
  const rotki = new RotkiClient();

  // Optional auto-login using env from stdio
  const envLogin = readEnvLogin();
  try {
    const loggedIn = await rotki.isLoggedInProbe();
    if (!loggedIn && envLogin) {
      await rotki.login(envLogin.user, envLogin.password);
    }
  } catch (e) {
    // Do not crash on failed login; tools can surface auth errors when called.
  }

  // Jobs-to-be-done tools
  mcp.registerTool(
    "get_portfolio_overview",
    {
      title: "Portfolio Overview",
      description: "Get net worth, allocation, and top positions snapshot.",
      inputSchema: {
        currency: z.string().optional().describe("Target currency (default: USD)")
      }
    },
    async (args: { currency?: string | undefined }) => {
      try {
        const balances = await rotki.getBalances();
        let distribution: any = null;
        try {
          distribution = await rotki.getValueDistribution();
        } catch (error) {
          console.error("Failed to fetch value distribution:", error);
          distribution = null;
        }
        const netvalue = await rotki.getNetvalue();
        return {
          content: [
            { type: "text", text: JSON.stringify({ balances, distribution, netvalue }) },
          ],
        };
      } catch (error) {
        return {
          content: [
            { type: "text", text: `Error fetching portfolio overview: ${error instanceof Error ? error.message : String(error)}` }
          ],
          isError: true
        };
      }
    }
  );

  mcp.registerTool(
    "list_transactions",
    {
      title: "List Recent Transactions",
      description: "List recent transactions within a time window",
      inputSchema: {
        window_days: z.number().min(1).max(365).optional().describe("Days to look back (default: 30)"),
        limit: z.number().min(1).max(500).optional().describe("Max results (default: 200)"),
        offset: z.number().min(0).optional().describe("Pagination offset (default: 0)")
      }
    },
    async (args: { window_days?: number | undefined; limit?: number | undefined; offset?: number | undefined }) => {
      try {
        const now = Date.now();
        const windowDays = args.window_days ?? 30;
        const from = now - windowDays * 24 * 60 * 60 * 1000;
        const out = await rotki.queryHistoryEvents({
          from_timestamp: from,
          to_timestamp: now,
          ...(args.limit !== undefined && { limit: args.limit }),
          ...(args.offset !== undefined && { offset: args.offset })
        });
        return { content: [{ type: "text", text: JSON.stringify(out) }] };
      } catch (error) {
        return {
          content: [
            { type: "text", text: `Error listing transactions: ${error instanceof Error ? error.message : String(error)}` }
          ],
          isError: true
        };
      }
    }
  );

  mcp.registerTool(
    "find_transactions",
    {
      title: "Find Transactions",
      description: "Find transactions within a specific time range with optional filters",
      inputSchema: {
        from_ts_ms: z.number().positive().describe("Start timestamp in milliseconds"),
        to_ts_ms: z.number().positive().describe("End timestamp in milliseconds"),
        limit: z.number().min(1).max(500).optional().describe("Max results (default: 200)"),
        offset: z.number().min(0).optional().describe("Pagination offset (default: 0)"),
        tx_hashes: z.array(z.string()).optional().describe("Filter by transaction hashes"),
        counterparties: z.array(z.string()).optional().describe("Filter by counterparties")
      }
    },
    async (args: { from_ts_ms: number; to_ts_ms: number; limit?: number | undefined; offset?: number | undefined; tx_hashes?: string[] | undefined; counterparties?: string[] | undefined }) => {
      try {
        const out = await rotki.queryHistoryEvents({
          from_timestamp: args.from_ts_ms,
          to_timestamp: args.to_ts_ms,
          ...(args.limit !== undefined && { limit: args.limit }),
          ...(args.offset !== undefined && { offset: args.offset }),
          ...(args.tx_hashes && { tx_hashes: args.tx_hashes }),
          ...(args.counterparties && { counterparties: args.counterparties })
        });
        return { content: [{ type: "text", text: JSON.stringify(out) }] };
      } catch (error) {
        return {
          content: [
            { type: "text", text: `Error finding transactions: ${error instanceof Error ? error.message : String(error)}` }
          ],
          isError: true
        };
      }
    }
  );

  mcp.registerTool(
    "explain_transaction",
    {
      title: "Explain Transaction",
      description: "Get a human-readable explanation and structured event list for a transaction",
      inputSchema: {
        txhash: z.string().min(1).describe("Transaction hash to explain")
      }
    },
    async (args: { txhash: string }) => {
      try {
        const data = await rotki.queryHistoryEvents({
          from_timestamp: 0,
          to_timestamp: Date.now(),
          tx_hashes: [args.txhash]
        });
        return {
          content: [
            { type: "text", text: JSON.stringify({ txhash: args.txhash, events: data?.result ?? data }) }
          ]
        };
      } catch (error) {
        return {
          content: [
            { type: "text", text: `Error explaining transaction: ${error instanceof Error ? error.message : String(error)}` }
          ],
          isError: true
        };
      }
    }
  );

  mcp.registerTool(
    "get_prices",
    {
      title: "Get Asset Prices",
      description: "Get latest or historical prices for specified assets",
      inputSchema: {
        assets: z.array(z.string().min(1)).min(1).max(50).describe("Asset identifiers (e.g., ['BTC', 'ETH'])"),
        currency: z.string().optional().describe("Target currency (default: USD)"),
        at_time_ms: z.number().positive().optional().describe("Historical timestamp in milliseconds (optional)")
      }
    },
    async (args: { assets: string[]; currency?: string | undefined; at_time_ms?: number | undefined }) => {
      try {
        const data = await rotki.latestPrices(args.assets, args.currency ?? 'USD');
        return { content: [{ type: "text", text: JSON.stringify(data) }] };
      } catch (error) {
        return {
          content: [
            { type: "text", text: `Error fetching prices: ${error instanceof Error ? error.message : String(error)}` }
          ],
          isError: true
        };
      }
    }
  );

  mcp.registerTool(
    "get_positions",
    {
      title: "Get Positions",
      description: "Get open positions across exchanges and chains",
      inputSchema: {
        include_protocols: z.boolean().optional().describe("Include DeFi protocol positions (default: false)")
      }
    },
    async (args: { include_protocols?: boolean | undefined }) => {
      try {
        const balances = await rotki.getBalances();
        return { content: [{ type: "text", text: JSON.stringify(balances) }] };
      } catch (error) {
        return {
          content: [
            { type: "text", text: `Error fetching positions: ${error instanceof Error ? error.message : String(error)}` }
          ],
          isError: true
        };
      }
    }
  );

  mcp.registerTool(
    "counterparty_summary",
    {
      title: "Counterparty Summary",
      description: "Get aggregated volume and counts by counterparty",
      inputSchema: {
        from_ts_ms: z.number().positive().optional().describe("Start timestamp in milliseconds (optional)"),
        to_ts_ms: z.number().positive().optional().describe("End timestamp in milliseconds (optional)"),
        top_n: z.number().min(1).max(100).optional().describe("Return top N counterparties (optional)")
      }
    },
    async (args: { from_ts_ms?: number | undefined; to_ts_ms?: number | undefined; top_n?: number | undefined }) => {
      try {
        const counterparties = await rotki.counterparties();
        return { content: [{ type: "text", text: JSON.stringify(counterparties) }] };
      } catch (error) {
        return {
          content: [
            { type: "text", text: `Error fetching counterparty summary: ${error instanceof Error ? error.message : String(error)}` }
          ],
          isError: true
        };
      }
    }
  );

  if ((process.env.ROTKI_MCP_ALLOW_LOGIN_TOOL ?? "").toLowerCase() === "true") {
    mcp.registerTool(
      "login",
      {
        title: "Login to Rotki",
        description: "Perform server-side login to Rotki (guarded by environment variable)",
        inputSchema: {
          user: z.string().min(1).describe("Rotki username"),
          password: z.string().min(1).describe("Rotki password")
        }
      },
      async (args: { user: string; password: string }) => {
        try {
          await rotki.login(args.user, args.password);
          return { content: [{ type: "text", text: JSON.stringify({ ok: true }) }] };
        } catch (error) {
          return {
            content: [
              { type: "text", text: `Login failed: ${error instanceof Error ? error.message : String(error)}` }
            ],
            isError: true
          };
        }
      }
    );
  }

  // Example resource: portfolio summary URI
  mcp.registerResource(
    "user_summary",
    "rotki://user/summary",
    {
      title: "User Portfolio Summary",
      description: "Portfolio totals, allocation, and recent PnL highlight",
      mimeType: "application/json"
    },
    async (uri: URL) => {
      try {
        const balances = await rotki.getBalances();
        let distribution: any = null;
        try {
          distribution = await rotki.getValueDistribution();
        } catch (error) {
          console.error("Failed to fetch value distribution:", error);
          distribution = null;
        }
        const netvalue = await rotki.getNetvalue();
        return {
          contents: [{
            uri: uri.href,
            text: JSON.stringify({ balances, distribution, netvalue }),
            mimeType: "application/json"
          }]
        };
      } catch (error) {
        console.error("Error fetching user summary resource:", error);
        throw error;
      }
    }
  );

  // Simple prompt template
  mcp.registerPrompt(
    "summarize_portfolio",
    {
      title: "Summarize Portfolio",
      description: "Guide the model to summarize portfolio risk and allocations",
      argsSchema: {
        horizon: z.string().optional().describe("Time horizon for analysis (e.g., '30d', '90d', '1y')")
      }
    },
    (args: { horizon?: string | undefined }) => {
      const horizon = args.horizon ?? "30d";
      return {
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Use get_portfolio_overview and counterparty_summary to summarize holdings and risks for the last ${horizon}.`
            }
          },
        ],
      };
    }
  );

  await mcp.connect(new StdioServerTransport());
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("rotki-mcp fatal error", err);
  process.exit(1);
});
