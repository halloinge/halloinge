// End-to-end sample client. Uses the local server unless a stdio command is supplied.
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const client = new Client({ name: "omat-example", version: "1.0.0" });
const [command, ...args] = process.argv.slice(2);
const transport = new StdioClientTransport(command
  ? { command, args }
  : { command: process.execPath, args: [fileURLToPath(new URL("./server.mjs", import.meta.url))] });

async function tool(name, args) {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError) throw new Error(result.content[0].text);
  return result.structuredContent;
}

try {
  await client.connect(transport);
  const draft = await tool("omat_create_app", {
    id: "private.wochenmarkt", name: "Wochenmarkt",
    view: { type: "checklist", quickAdd: ["Kartoffeln", "Äpfel", "Käse", "Eier"] },
  });
  const input = { package: draft.package };
  console.log(await tool("omat_preview_app", input));
  console.log(await tool("omat_build_app", input));
} finally {
  await client.close();
}
