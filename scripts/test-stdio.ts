/*
 Comprehensive stdio test for rotki MCP server.
 - Spawns the server via stdio using tsx
 - Connects with MCP client (stdio transport)
 - Lists tools/resources/prompts
 - Calls login (via env auto-login), portfolio overview, list/find transactions, prices
*/
import { Client } from '@modelcontextprotocol/sdk/client';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio';

async function main() {
  const serverCmd = process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx';
  const args = ['src/server.ts'];

  const env = {
    ...process.env,
    // If ROTKI_MCP_USER and ROTKI_MCP_PASSWORD are set in the environment, server will attempt login.
    ROTKI_MCP_ALLOW_LOGIN_TOOL: process.env.ROTKI_MCP_ALLOW_LOGIN_TOOL ?? 'true',
  } as Record<string, string>;

  const transport = new StdioClientTransport({
    command: serverCmd,
    args,
    env,
    stderr: 'inherit',
  });

  const client = new Client({ name: 'rotki-mcp-test', version: '0.0.1' });
  await client.connect(transport);

  // List tools
  const tools = await client.listTools();
  console.log('TOOLS:', tools.tools.map(t => t.name));

  // List resources
  const resources = await client.listResources();
  console.log('RESOURCES:', resources.resources.map(r => r.uri));

  // List prompts
  const prompts = await client.listPrompts();
  console.log('PROMPTS:', prompts.prompts.map(p => p.name));

  // Call get_portfolio_overview
  const overview = await client.callTool({ name: 'get_portfolio_overview', arguments: {} });
  console.log('OVERVIEW:', JSON.stringify(overview));

  // Call list_transactions (last 1 day)
  const txs = await client.callTool({ name: 'list_transactions', arguments: { window_days: 1 } });
  console.log('TXS:', JSON.stringify(txs));

  // Call find_transactions (bounded)
  const now = Date.now();
  const earlier = now - 7 * 24 * 60 * 60 * 1000;
  const txsRange = await client.callTool({ name: 'find_transactions', arguments: { from_ts_ms: earlier, to_ts_ms: now } });
  console.log('TXS_RANGE:', JSON.stringify(txsRange));

  // Call get_prices for BTC/ETH
  const prices = await client.callTool({ name: 'get_prices', arguments: { assets: ['BTC', 'ETH'] } });
  console.log('PRICES:', JSON.stringify(prices));

  // Read user summary resource
  const summary = await client.readResource({ uri: 'rotki://user/summary' });
  console.log('USER_SUMMARY:', JSON.stringify(summary));

  await transport.close();
}

main().catch((err) => {
  console.error('Test error:', err);
  process.exit(1);
});
