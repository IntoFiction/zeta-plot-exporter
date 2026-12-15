// 四种语言的文案键一致、占位符一致，代码与 manifest 用到的键都有。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const LOCALES = ["en", "zh_CN", "ja", "ko"];
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const msgs = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(read(`_locales/${l}/messages.json`))]));
const holes = (s) => [...new Set(s.match(/\$\d/g) || [])].sort().join();

test("locales match en", () => {
  const keys = Object.keys(msgs.en).sort();
  for (const l of LOCALES) {
    assert.deepEqual(Object.keys(msgs[l]).sort(), keys, l);
    for (const k of keys) {
      assert.ok(msgs[l][k].message.trim(), `${l}.${k} empty`);
      assert.equal(holes(msgs[l][k].message), holes(msgs.en[k].message), `${l}.${k} placeholders`);
    }
  }
});

test("used keys exist", () => {
  const used = [...read("src/content.js").matchAll(/\bt\("(\w+)"/g)].map((m) => m[1]);
  used.push(...[...read("manifest.json").matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]));
  assert.ok(used.length > 10);
  for (const k of used) assert.ok(msgs.en[k], `missing key ${k}`);
  assert.equal(JSON.parse(read("manifest.json")).default_locale, "en");
});
