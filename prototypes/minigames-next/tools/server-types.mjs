// The types of the server's answers: `npm run types:server` writes src/services/server.gen.ts from server.schema.json, which is
// made of the shapes in src/shop_bot/services/games/shapes (tests/webapp/test_server_schema.py). tests/unit/server-types.test.ts
// fails when the file is not what comes out here.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "json-schema-to-typescript";

const SCHEMA = new URL("../server.schema.json", import.meta.url);
export const TYPES = new URL("../src/services/server.gen.ts", import.meta.url);
const BANNER = `// Generated, do not edit: the server's answers, described in src/shop_bot/services/games/shapes. To renew it after a change there:
// UPDATE_SERVER_SCHEMA=1 uv run pytest tests/webapp/test_server_schema.py, then npm run types:server here (AGENTS.md, «The Mini App»).`;

/** The compiler makes a second type (Sale1) of a reference with a description of its own beside it: such a one is wrapped. */
function wrapped(node) {
  if (Array.isArray(node)) return node.map(wrapped);
  if (node === null || typeof node !== "object") return node;
  const { $ref, ...rest } = Object.fromEntries(Object.entries(node).map(([key, value]) => [key, wrapped(value)]));
  if ($ref === undefined) return rest;
  return Object.keys(rest).length ? { ...rest, allOf: [{ $ref }] } : { $ref };
}

/** The text of server.gen.ts. */
export async function serverTypes() {
  const schema = wrapped(JSON.parse(readFileSync(SCHEMA, "utf8")));
  const made = await compile(schema, schema.title, { unreachableDefinitions: true, additionalProperties: false, bannerComment: BANNER, style: { printWidth: 140 } });
  const names = Object.keys(schema.$defs).sort();
  const types = made
    // the schema as a whole is no answer, and nobody needs to know where in it a type is
    .replace(/export interface Server \{\n {2}\[k: string\]: unknown;\n\}\n/, "")
    .replace(/\/\*\*\n \* This interface was referenced by `Server`'s JSON-Schema\n \* via the `definition` "\w+"\.\n \*\/\n/g, "")
    .replace(/ \*\n \* This interface was referenced by `Server`'s JSON-Schema\n \* via the `definition` "\w+"\.\n/g, "");
  const got = [...types.matchAll(/^export (?:interface|type) (\w+)/gm)].map((m) => m[1]).sort();
  if (got.join() !== names.join() || types.includes("JSON-Schema")) throw new Error(`server-types: a type for each of ${names}, got ${got}`);
  // a tuple comes out as [unknown, unknown]: such a field would lose its type and nobody would see it
  if (/\bunknown\b/.test(types.replace(/\/\*[\s\S]*?\*\//g, ""))) throw new Error("server-types: a field of an unknown type (a tuple in a shape?)");
  return types;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) writeFileSync(TYPES, await serverTypes());
