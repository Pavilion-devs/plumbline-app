import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { allowedGroqModels, GROQ_ENDPOINT } from '../server/analysis.mjs';

const scanDirs = [
  { url: new URL('../server/', import.meta.url), label: 'server', ext: '.mjs' },
  { url: new URL('../api/', import.meta.url), label: 'api', ext: '.js' },
];
const forbiddenHosts = [
  'api.openai.com',
  'api.anthropic.com',
  'generativelanguage.googleapis.com',
  'api.mistral.ai',
  'api.cohere.com',
  'api.together.xyz',
  'openrouter.ai',
];

let groqEndpointCount = 0;
for (const dir of scanDirs) {
  if (!existsSync(dir.url)) continue;
  const files = (await readdir(dir.url)).filter((f) => f.endsWith(dir.ext));
  for (const file of files) {
    const source = await readFile(new URL(file, dir.url), 'utf8');
    groqEndpointCount += (source.match(/https:\/\/api\.groq\.com\/openai\/v1\/chat\/completions/g) || []).length;
    for (const host of forbiddenHosts) {
      assert.ok(!source.includes(host), `Forbidden/undeclared provider host "${host}" found in ${dir.label}/${file}.`);
    }
  }
}

assert.equal(groqEndpointCount, 1, `Runtime model calls must go only through the single declared endpoint (${GROQ_ENDPOINT}).`);
assert.deepEqual([...allowedGroqModels].sort(), ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
console.log(`Provider policy passed (server + api): ${[...allowedGroqModels].join(', ')} via ${GROQ_ENDPOINT}.`);
