import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../companies.html',import.meta.url),'utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(match=>match[1]);

test('Companies 360 page client JavaScript parses',()=>{
  assert.equal(scripts.length,1);
  assert.doesNotThrow(()=>new vm.Script(scripts[0]));
});

test('Companies 360 exposes legal entity, trade name, former names and soft archive',()=>{
  for(const field of ['legalName','tradeName','entityType','businessStatus','incorporationDate','formerNames','registeredAddress','notes']) {
    assert.ok(html.includes(field),field+' should be represented in the Companies 360 page');
  }
  assert.match(html,/Archive this company/);
  assert.match(html,/SIM &amp; Bank Identity/);
});
