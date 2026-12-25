// The owner's part of the bot's build: where its file goes and how the page's import of it is signed (tools/owner-chunk.ts).
import { describe, expect, it } from "vitest";
import { chunkName, signImport } from "../../tools/owner-chunk";

describe("the owner's file", () => {
  it("lies apart from the public files", () => {
    expect(chunkName({ facadeModuleId: "C:\\game\\src\\screens\\owner.ts" })).toBe("owner/[name]-[hash].js");
    expect(chunkName({ facadeModuleId: "/game/src/screens/profile.ts" })).toBe("assets/[name]-[hash].js");
    expect(chunkName({ facadeModuleId: null })).toBe("assets/[name]-[hash].js");
  });
  it("is imported with the key, the other pieces as they were", () => {
    const signed = 'import(new URL("owner/owner-Ab_1-x.js",document.baseURI)+"?k="+globalThis.lbOwnerKey)';
    for (const q of ['"', "'", "`"]) expect(signImport(`x(()=>import(${q}../owner/owner-Ab_1-x.js${q}),[])`)).toBe(`x(()=>${signed},[])`);
    expect(signImport('import("./profile-1.js")')).toBe('import("./profile-1.js")');
  });
});
