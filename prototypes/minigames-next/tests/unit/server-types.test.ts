// src/services/server.gen.ts is what tools/server-types.mjs makes of server.schema.json; that the schema is the server's own shapes is
// checked by tests/webapp/test_server_schema.py.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error a plain .mjs tool without types
import { serverTypes, TYPES } from "../../tools/server-types.mjs";

describe("the types of the server's answers", () => {
  it("are made of the schema", async () => {
    expect(readFileSync(TYPES, "utf8").replace(/\r\n/g, "\n"), "npm run types:server").toBe(await serverTypes());
  });
});
