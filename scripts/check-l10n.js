'use strict';

/**
 * l10n consistency gate.
 *
 * Fails when:
 *  - the English and Chinese bundles do not carry the same key set;
 *  - an English key is not identical to its value (the en bundle is the
 *    canonical source-string map);
 *  - a key contains CJK characters (source keys must be English);
 *  - a startup-error template from src/startupErrors.js is missing;
 *  - a literal loc('…') / _emit('type', '…') template is missing from the
 *    bundles (a runtime string with no translation);
 *  - a bundled key is not referenced verbatim by any src module (dead
 *    translation). Dynamic keys must be added to DYNAMIC_KEYS with a comment
 *    explaining why a literal scan cannot see them.
 *
 * The scan is intentionally conservative: only single-line string literals
 * are recognized. Build strings from variables and list them in DYNAMIC_KEYS.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SRC_ROOT = path.join(ROOT, 'src');
const EN_PATH = path.join(ROOT, 'l10n', 'bundle.l10n.json');
const ZH_PATH = path.join(ROOT, 'l10n', 'bundle.l10n.zh-cn.json');

/** Keys built at runtime and therefore invisible to the literal scan. */
const DYNAMIC_KEYS = Object.freeze([]);

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

function listSourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSourceFiles(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function unescapeLiteral(value) {
  return value
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function collectLiteralTemplates(source) {
  const found = new Set();
  const locPattern = /\bloc\(\s*('((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
  for (const match of source.matchAll(locPattern)) {
    found.add(unescapeLiteral(match[2] !== undefined ? match[2] : match[3]));
  }
  const emitPattern = /_emit\(\s*(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")\s*,\s*('((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
  for (const match of source.matchAll(emitPattern)) {
    found.add(unescapeLiteral(match[2] !== undefined ? match[2] : match[3]));
  }
  return found;
}

function main() {
  const en = readJson(EN_PATH);
  const zh = readJson(ZH_PATH);
  const enKeys = Object.keys(en);
  const zhKeys = Object.keys(zh);

  assert.deepStrictEqual(
    enKeys.slice().sort(),
    zhKeys.slice().sort(),
    'English and Chinese l10n bundles must carry the same keys'
  );
  for (const key of enKeys) {
    assert.ok(!CJK.test(key), `l10n key must be English: ${JSON.stringify(key)}`);
    assert.strictEqual(
      en[key],
      key,
      `the English bundle must map the key to itself: ${JSON.stringify(key)}`
    );
  }

  const { STARTUP_ERRORS } = require(path.join(SRC_ROOT, 'startupErrors.js'));
  for (const [code, def] of Object.entries(STARTUP_ERRORS)) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(en, def.template),
      `startup error ${code} template is missing from the English bundle: ${def.template}`
    );
    assert.ok(
      Object.prototype.hasOwnProperty.call(zh, def.template),
      `startup error ${code} template is missing from the Chinese bundle: ${def.template}`
    );
  }

  const sources = listSourceFiles(SRC_ROOT);
  const corpus = sources.map((file) => fs.readFileSync(file, 'utf8')).join('\n');

  const missingTranslations = [];
  for (const file of sources) {
    for (const template of collectLiteralTemplates(fs.readFileSync(file, 'utf8'))) {
      if (!Object.prototype.hasOwnProperty.call(en, template)
        || !Object.prototype.hasOwnProperty.call(zh, template)) {
        missingTranslations.push(
          `${path.relative(ROOT, file)}: ${JSON.stringify(template)}`
        );
      }
    }
  }
  assert.deepStrictEqual(
    missingTranslations,
    [],
    `localizable strings missing from l10n/bundle.l10n*.json: ${missingTranslations.join('; ')}`
  );

  const allowed = new Set(DYNAMIC_KEYS);
  const unused = enKeys.filter((key) => !allowed.has(key) && !corpus.includes(key));
  assert.deepStrictEqual(
    unused,
    [],
    `unused l10n keys (add to DYNAMIC_KEYS only if built at runtime): ${unused.join(' | ')}`
  );

  console.log(
    `l10n gate passed for ${enKeys.length} keys (en/zh parity, startup templates, `
    + 'no missing literals, no unused keys).'
  );
}

main();
