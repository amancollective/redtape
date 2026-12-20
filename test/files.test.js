import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserRules } from '../scripts/build-rules.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the browser copy of the rules is up to date (run "npm run build" if this fails)', () => {
  assert.equal(fs.readFileSync(path.join(root, 'site/shared/rules.js'), 'utf8'), browserRules());
});

test('the app builds its pages without inserting HTML from data', () => {
  const js = fs.readFileSync(path.join(root, 'site/app/app.js'), 'utf8');
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(js));
});
