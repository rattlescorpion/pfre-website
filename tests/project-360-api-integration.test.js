import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../project-360.html', import.meta.url), 'utf8');

test('Project 360 uses tenant-scoped project and phase endpoints', () => {
  assert.match(html, /\/api\/website\/v1\/projects\?limit=200/);
  assert.match(html, /\/api\/website\/v1\/projects\/'\+encodeURIComponent\(selected\.id\)\+'\/phases\?limit=100/);
  assert.match(html, /\/api\/website\/v1\/projects\/'\+encodeURIComponent\(selected\.id\)\+'\/phases/);
  assert.doesNotMatch(html, /\/api\/projects\/phases/);
});

test('Project 360 approval and professional forms use separate tenant API routes', () => {
  assert.match(html, /\/api\/website\/v1\/project-phases\/'\+encodeURIComponent\(phaseId\)\+'\/approvals/);
  assert.match(html, /\/api\/website\/v1\/project-phases\/'\+encodeURIComponent\(phaseId\)\+'\/professionals/);
  assert.match(html, /approval_type:/);
  assert.match(html, /professional_role:/);
  assert.match(html, /hasPermission\('real_estate_projects\.manage'\)/);
});

test('Project 360 inline application script parses', () => {
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1].trim())
    .filter(source => source.includes('function loadInventory(projectId)'));
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0], { filename: 'project-360-inline.js' }));
});
