// Makes site/shared/rules.js, the browser copy of src/rules.js that the demo uses,
// so the demo works out next steps with exactly the same rules as the server.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export function browserRules() {
  const src = fs.readFileSync(path.join(root, 'src/rules.js'), 'utf8');
  const names = [...src.matchAll(/^export (?:const|function) (\w+)/gm)].map((m) => m[1]);
  return `// Made from src/rules.js by scripts/build-rules.mjs. Don't edit this copy; run "npm run build".\n(function () {\n'use strict';\n${src.replace(/^export /gm, '')}\nwindow.RedtapeRules = { ${names.join(', ')} };\n})();\n`;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.join(root, 'site/shared'), { recursive: true });
  fs.writeFileSync(path.join(root, 'site/shared/rules.js'), browserRules());
  console.log('site/shared/rules.js');
}
