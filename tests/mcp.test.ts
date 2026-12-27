import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { POST as mcpPost } from "../app/mcp/route";
import { MCP_TOOL_NAMES, createTwiggyMcpServer } from "../lib/mcp-server";
import type { UserDoc } from "../lib/types";

const sampleUser: UserDoc = {
  id: "user-test-1",
  email: "test@example.com",
  name: "Test User",
  passwordHash: "salt:hash",
  address: "Indiranagar",
  city: "Bengaluru",
  diet: "jain",
  allergens: ["peanut"],
  budget: 500,
  createdAt: new Date(),
};

test("MCP server registers all 8 required tools with typed input/output schemas and no description fields", async () => {
  const server = createTwiggyMcpServer(sampleUser);
  const client = new Client({ name: "test-client", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);

  try {
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [...MCP_TOOL_NAMES].sort());

    for (const tool of listed.tools) {
      assert.ok(tool.inputSchema, `${tool.name} must define inputSchema`);
      assert.ok(tool.outputSchema, `${tool.name} must define outputSchema`);
    }

    const searchTool = listed.tools.find((t) => t.name === "search_restaurants");
    const menuTool = listed.tools.find((t) => t.name === "get_menu");
    assert.equal(
      JSON.stringify(searchTool?.outputSchema).includes('"description"'),
      false
    );
    assert.equal(
      JSON.stringify(menuTool?.outputSchema).includes('"description"'),
      false
    );
  } finally {
    await client.close();
    await server.close();
  }
});

test("/mcp rejects requests without a valid bearer token", async () => {
  const res = await mcpPost(
    new Request("http://localhost:3000/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    })
  );
  assert.equal(res.status, 401);
});
