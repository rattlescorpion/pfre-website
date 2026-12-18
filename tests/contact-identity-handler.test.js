import test from 'node:test';
import assert from 'node:assert/strict';
import { handleContactIdentity } from '../lib/contact-identity-handler.js';

function response() {
  return {
    statusCode:200,
    payload:null,
    status(code){this.statusCode=code;return this;},
    json(value){this.payload=value;return this;}
  };
}

test('identity API remains disabled until the Preview schema and key configuration are ready', async () => {
  const previous=process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  const res=response();
  let calls=0;
  try {
    await handleContactIdentity({method:'GET',query:{kind:'overview'}},res,{query:async()=>{calls++;return {rows:[]};}},{organizationId:'org'});
    assert.equal(res.statusCode,503);
    assert.match(res.payload.error,/not enabled/i);
    assert.equal(calls,0);
  } finally {
    if(previous===undefined) delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
    else process.env.PFRE_CONTACT_IDENTITY_ENABLED=previous;
  }
});

test('bank account creation is blocked rather than writing plaintext when encryption is unavailable', async () => {
  const previousFlag=process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  const previousKeys=process.env.PFRE_IDENTITY_ENCRYPTION_KEYS;
  const previousActive=process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID;
  process.env.PFRE_CONTACT_IDENTITY_ENABLED='true';
  delete process.env.PFRE_IDENTITY_ENCRYPTION_KEYS;
  delete process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID;
  const res=response();
  let calls=0;
  try {
    await handleContactIdentity({
      method:'POST',query:{kind:'bank-account'},
      body:{bankInstitutionName:'Example Bank',accountNumber:'123456789012',holder:{contactId:'contact-1'}}
    },res,{query:async()=>{calls++;return {rows:[]};}},{organizationId:'org'});
    assert.equal(res.statusCode,503);
    assert.match(res.payload.error,/encryption is not configured/i);
    assert.equal(calls,0);
  } finally {
    if(previousFlag===undefined) delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
    else process.env.PFRE_CONTACT_IDENTITY_ENABLED=previousFlag;
    if(previousKeys===undefined) delete process.env.PFRE_IDENTITY_ENCRYPTION_KEYS;
    else process.env.PFRE_IDENTITY_ENCRYPTION_KEYS=previousKeys;
    if(previousActive===undefined) delete process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID;
    else process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID=previousActive;
  }
});

test('SIM registration keeps the registered subscriber distinct and persists no holder name without encryption', async () => {
  const previous=process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  process.env.PFRE_CONTACT_IDENTITY_ENABLED='true';
  const queries=[];
  const db={query:async(sql,params)=>{queries.push({sql,params});return {rows:[{id:'55'}],rowCount:1};}};
  const res=response();
  try {
    await handleContactIdentity({
      method:'POST',query:{kind:'sim'},
      body:{contactPhoneNumberId:'21',subscriberContactId:'person-1',subscriberCompanyId:null,serviceProvider:'Airtel'}
    },res,db,{organizationId:'org'});
    assert.equal(res.statusCode,201);
    assert.equal(res.payload.simSubscription.id,'55');
    assert.equal(queries.length,1);
    assert.equal(queries[0].params[2],'person-1');
    assert.equal(queries[0].params[3],null);
    assert.equal(queries[0].params[4],null);
  } finally {
    if(previous===undefined) delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
    else process.env.PFRE_CONTACT_IDENTITY_ENABLED=previous;
  }
});

test('identity deactivation retains records through status and validity fields', async () => {
  const previous=process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  process.env.PFRE_CONTACT_IDENTITY_ENABLED='true';
  let executed='';
  const db={query:async(sql)=>{executed=sql;return {rows:[{id:'9'}],rowCount:1};}};
  const res=response();
  try {
    await handleContactIdentity({method:'DELETE',query:{kind:'phone-assignment'},body:{id:'9'}},res,db,{organizationId:'org'});
    assert.equal(res.statusCode,200);
    assert.match(executed,/UPDATE phone_number_assignments/);
    assert.doesNotMatch(executed,/DELETE FROM/);
    assert.match(res.payload.message,/History has been retained/);
  } finally {
    if(previous===undefined) delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
    else process.env.PFRE_CONTACT_IDENTITY_ENABLED=previous;
  }
});

test('SIM and assignment date validation rejects impossible calendar dates before database writes', async () => {
  const previous=process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  process.env.PFRE_CONTACT_IDENTITY_ENABLED='true';
  const res=response();
  let calls=0;
  try {
    await handleContactIdentity({
      method:'POST',query:{kind:'phone-assignment'},
      body:{contactPhoneNumberId:'21',assignedContactId:'person-1',assignedCompanyId:null,validFrom:'2026-02-31'}
    },res,{query:async()=>{calls++;return {rows:[{id:'1'}],rowCount:1};}},{organizationId:'org'});
    assert.equal(res.statusCode,400);
    assert.match(res.payload.error,/real calendar date/i);
    assert.equal(calls,0);
  } finally {
    if(previous===undefined) delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
    else process.env.PFRE_CONTACT_IDENTITY_ENABLED=previous;
  }
});

test('SIM edits can switch the registered subscriber from a company to a person without retaining both', async () => {
  const previous=process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  process.env.PFRE_CONTACT_IDENTITY_ENABLED='true';
  let params;
  const db={query:async(sql,values)=>{params=values;return {rows:[{id:'55'}],rowCount:1};}};
  const res=response();
  try {
    await handleContactIdentity({
      method:'PUT',query:{kind:'sim'},
      body:{id:'55',subscriberContactId:'person-2',subscriberCompanyId:null,serviceProvider:'Jio'}
    },res,db,{organizationId:'org'});
    assert.equal(res.statusCode,200);
    assert.equal(params[3],'person-2');
    assert.equal(params[4],null);
    assert.equal(params[18],true);
  } finally {
    if(previous===undefined) delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
    else process.env.PFRE_CONTACT_IDENTITY_ENABLED=previous;
  }
});

test('bank account metadata can be edited without exposing or rewriting the encrypted account number', async () => {
  const previous=process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  process.env.PFRE_CONTACT_IDENTITY_ENABLED='true';
  let params;
  const db={query:async(sql,values)=>{params=values;return {rows:[{id:'account-1'}],rowCount:1};}};
  const res=response();
  try {
    await handleContactIdentity({
      method:'PUT',query:{kind:'bank-account'},
      body:{id:'account-1',bankInstitutionName:'Updated Bank',branchName:'Malad'}
    },res,db,{organizationId:'org'});
    assert.equal(res.statusCode,200);
    assert.equal(params[2],'Updated Bank');
    assert.equal(params[8],false);
    assert.equal(params[9],null);
    assert.equal(params[10],null);
  } finally {
    if(previous===undefined) delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
    else process.env.PFRE_CONTACT_IDENTITY_ENABLED=previous;
  }
});

test('Companies 360 master records are available independently of the SIM and bank feature flag', async () => {
  const previous=process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  const res=response();
  const db={query:async(sql)=>({rows:[{id:'company-1',legal_name:'Example Private Limited'}],rowCount:1})};
  try {
    await handleContactIdentity({method:'GET',query:{kind:'companies'}},res,db,{organizationId:'org'});
    assert.equal(res.statusCode,200);
    assert.equal(res.payload.companies[0].legal_name,'Example Private Limited');
  } finally {
    if(previous===undefined) delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
    else process.env.PFRE_CONTACT_IDENTITY_ENABLED=previous;
  }
});

test('Companies 360 creation validates and persists the legal entity identity', async () => {
  const previous=process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  let params;
  const db={query:async(sql,values)=>{params=values;return {rows:[{id:'company-1',legal_name:'PFRE Services LLP'}],rowCount:1};}};
  const res=response();
  try {
    await handleContactIdentity({method:'POST',query:{kind:'companies'},body:{
      legalName:'PFRE Services LLP',tradeName:'PFRE',entityType:'llp',businessStatus:'active',
      registeredAddress:{city:'Mumbai',state:'Maharashtra',country:'India'},formerNames:['Old PFRE']
    }},res,db,{organizationId:'org'});
    assert.equal(res.statusCode,201);
    assert.equal(params[1],'PFRE Services LLP');
    assert.equal(params[2],'PFRE');
    assert.match(params[11],/Mumbai/);
    assert.match(params[12],/Old PFRE/);
  } finally {
    if(previous===undefined) delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
    else process.env.PFRE_CONTACT_IDENTITY_ENABLED=previous;
  }
});

test('Companies 360 archives records using soft-delete rather than physical deletion', async () => {
  const previous=process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
  let sql='';
  const db={query:async(statement)=>{sql=statement;return {rows:[{id:'company-1'}],rowCount:1};}};
  const res=response();
  try {
    await handleContactIdentity({method:'DELETE',query:{kind:'companies'},body:{id:'company-1'}},res,db,{organizationId:'org'});
    assert.equal(res.statusCode,200);
    assert.match(sql,/UPDATE companies SET deleted_at=now\(\)/);
    assert.doesNotMatch(sql,/DELETE FROM/);
  } finally {
    if(previous===undefined) delete process.env.PFRE_CONTACT_IDENTITY_ENABLED;
    else process.env.PFRE_CONTACT_IDENTITY_ENABLED=previous;
  }
});
