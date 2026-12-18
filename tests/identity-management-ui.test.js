import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../identity-management.html',import.meta.url),'utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(match=>match[1]);

test('SIM and bank identity management page has syntactically valid client JavaScript',()=>{
  assert.equal(scripts.length,1,'expected one inline controller script');
  assert.doesNotThrow(()=>new vm.Script(scripts[0]));
});

test('identity management page exposes separate SIM, assignment, account and relationship workflows',()=>{
  for(const id of ['simForm','assignmentForm','bankForm','relationshipForm','simTable','assignmentTable','bankTable']) {
    assert.match(html,new RegExp('id="'+id+'"'));
  }
  assert.match(html,/Back to Contacts 360°/);
  assert.match(html,/registered subscriber/);
  assert.match(html,/actual user/);
  assert.match(html,/Legal holder type/);
  assert.match(html,/Bank notification channel/);
});

test('identity management page does not offer raw account-number retrieval or credential storage',()=>{
  assert.doesNotMatch(html,/decryptIdentityValue|showFullAccountNumber|accountPassword|accountPin|cvv/i);
  assert.match(html,/masked_account_number/);
  assert.match(html,/data-edit-kind/);
  assert.ok(html.includes("api(recordId?'PUT':'POST'"));
});
