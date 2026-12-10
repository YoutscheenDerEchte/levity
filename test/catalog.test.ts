import { test } from "node:test";
import assert from "node:assert/strict";
import { RECOMMENDED_MCP, mcpCatalogArgs, parseCatalog, pluginInstallArgs } from "../src/agy/catalog";

const sample = JSON.stringify({
  name: "antigravity-plugins-partners",
  plugins: [
    { name: "context7", displayName: "Context7", description: "Docs", category: "Developer Tools", keywords: ["docs"],
      author: { name: "Upstash" }, homepage: "https://context7.com", logo: "https://x/logo.svg", suggestedPrompts: ["a", "b", "c", "d"] },
    { name: "multi", category: ["Cloud", "Developer Tools"], mcpServers: { s: { command: "x" } }, homepage: "javascript:alert(1)" },
    { name: "bad name; rm -rf" },
    { displayName: "no name" },
  ],
});

test("parseCatalog: Felder, Kategorien, Empfehlung, unsichere Werte", () => {
  const list = parseCatalog(sample, "antigravity-plugins-partners", false);
  assert.equal(list.length, 2);
  const [c7, multi] = list;
  assert.equal(c7.displayName, "Context7");
  assert.equal(c7.author, "Upstash");
  assert.deepEqual(c7.categories, ["Developer Tools"]);
  assert.equal(c7.prompts.length, 3);
  assert.equal(c7.recommended, true);
  assert.equal(c7.hasMcp, false);
  assert.equal(multi.displayName, "multi");
  assert.deepEqual(multi.categories, ["Cloud", "Developer Tools"]);
  assert.equal(multi.hasMcp, true);
  assert.equal(multi.homepage, undefined, "nur https-Links");
});

test("parseCatalog: kaputter Katalog ohne plugins", () => {
  assert.deepEqual(parseCatalog("{}", "x", true), []);
});

test("pluginInstallArgs nutzt name@katalog", () => {
  assert.deepEqual(pluginInstallArgs({ name: "sentry", marketplace: "antigravity-plugins-partners" }), ["plugin", "install", "sentry@antigravity-plugins-partners"]);
});

test("mcpCatalogArgs: http, stdio, Arbeitsordner mit Leerzeichen", () => {
  const byName = (n: string) => RECOMMENDED_MCP.find((m) => m.name === n)!;
  assert.deepEqual(mcpCatalogArgs(byName("context7")), ["mcp", "add", "context7", "https://mcp.context7.com/mcp"]);
  assert.deepEqual(mcpCatalogArgs(byName("time")), ["mcp", "add", "time", "--", "uvx", "mcp-server-time"]);
  assert.equal(mcpCatalogArgs(byName("filesystem")), null);
  const fs = mcpCatalogArgs(byName("filesystem"), "C:\\My Work");
  assert.equal(fs?.at(-1), "C:\\My Work");
  assert.ok(RECOMMENDED_MCP.every((m) => /^[\w.-]+$/.test(m.name) && (!!m.url !== !!m.command)));
});
