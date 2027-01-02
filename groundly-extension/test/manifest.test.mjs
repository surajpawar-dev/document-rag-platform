import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));

function htmlFiles() {
  return [manifest.action.default_popup, manifest.options_page];
}

describe("manifest", () => {
  it("is Manifest V3 with a module service worker", () => {
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.background.type, "module");
  });

  it("points only at files that exist", () => {
    const files = [
      manifest.background.service_worker,
      ...htmlFiles(),
      ...Object.values(manifest.icons),
      ...Object.values(manifest.action.default_icon ?? {})
    ];
    for (const file of files) assert.ok(existsSync(join(root, file)), `${file} is missing`);
  });

  it("asks for no access to every site", () => {
    assert.equal(manifest.host_permissions, undefined);
    assert.equal(manifest.optional_host_permissions, undefined);
    assert.deepEqual([...manifest.permissions].sort(), ["activeTab", "contextMenus", "scripting", "storage"]);
  });

  it("allows only the extension's own scripts", () => {
    assert.match(manifest.content_security_policy.extension_pages, /script-src 'self'/);
  });

  it("loads only local files from its pages, with no inline script", () => {
    for (const page of htmlFiles()) {
      const html = readFileSync(join(root, page), "utf8");
      for (const [, src] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
        if (src.startsWith("#")) continue;
        assert.ok(!/^[a-z]+:/i.test(src), `${page} loads ${src}`);
        assert.ok(existsSync(join(root, src)), `${page} points at missing ${src}`);
      }
      assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, `${page} has an inline script`);
      assert.doesNotMatch(html, /\son[a-z]+="/, `${page} has an inline event handler`);
    }
  });
});
