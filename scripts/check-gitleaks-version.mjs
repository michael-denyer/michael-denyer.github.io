import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const preCommit = await readFile(path.join(root, '.pre-commit-config.yaml'), 'utf8');
const workflow = await readFile(path.join(root, '.github/workflows/gitleaks.yml'), 'utf8');

const hookMatch = preCommit.match(
  /repo:\s*https:\/\/github\.com\/gitleaks\/gitleaks\s+rev:\s*(?:[0-9a-f]{40}\s*#\s*(?:frozen:\s*)?)?v(\d+\.\d+\.\d+)\b/
);
assert.ok(hookMatch, 'Expected pinned gitleaks version in .pre-commit-config.yaml');

const ciMatch = workflow.match(
  /https:\/\/github\.com\/gitleaks\/gitleaks\/releases\/download\/v(\d+\.\d+\.\d+)\/gitleaks_(\d+\.\d+\.\d+)_linux_x64\.tar\.gz/
);
assert.ok(ciMatch, 'Expected pinned gitleaks release URL in .github/workflows/gitleaks.yml');
assert.equal(ciMatch[1], ciMatch[2], 'Gitleaks tag and archive version mismatch in CI');
assert.equal(
  hookMatch[1],
  ciMatch[1],
  `Gitleaks version mismatch: .pre-commit-config.yaml has v${hookMatch[1]} but .github/workflows/gitleaks.yml has v${ciMatch[1]}`
);

console.log(`PASS: gitleaks pre-commit and CI versions match (v${ciMatch[1]})`);
