import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function sidebar(html, startAfter = 0) {
  const start = html.indexOf('<nav', startAfter);
  assert.notEqual(start, -1, 'sidebar navigation must exist');
  const end = html.indexOf('</nav>', start);
  assert.notEqual(end, -1, 'sidebar navigation must close');
  return html.slice(start, end + '</nav>'.length);
}

function assertNoNestedAnchors(markup, file) {
  const tokens = markup.match(/<\/?a\b[^>]*>/gi) || [];
  let depth = 0;
  for (const token of tokens) {
    if (/^<\/a/i.test(token)) {
      depth -= 1;
      assert.ok(depth >= 0, `${file}: closing anchor without an opening anchor`);
    } else {
      assert.equal(depth, 0, `${file}: nested anchor element detected`);
      depth += 1;
    }
  }
  assert.equal(depth, 0, `${file}: unclosed anchor element`);
}

test('Omni 360° authenticated navigation has valid, non-nested links', () => {
  const admin = read('../admin.html');
  const contacts = read('../contacts.html');
  const crm = read('../crm.html');
  const adminStart = admin.indexOf('<div id="dashboardApp">');
  const adminNav = sidebar(admin, adminStart);
  const contactsNav = sidebar(contacts);
  const crmNav = sidebar(crm);

  assertNoNestedAnchors(adminNav, 'admin.html');
  assertNoNestedAnchors(contactsNav, 'contacts.html');
  assertNoNestedAnchors(crmNav, 'crm.html');

  for (const [file, nav] of [
    ['admin.html', adminNav],
    ['contacts.html', contactsNav],
    ['crm.html', crmNav]
  ]) {
    for (const route of ['/contacts.html', '/company-360.html', '/project-360.html', '/property-360.html']) {
      assert.ok(nav.includes(route), `${file}: missing Omni 360° module link ${route}`);
    }
  }
  assert.ok(adminNav.includes('crm.html'), 'admin.html: lead pipeline route must remain available');
  assert.ok(crmNav.includes('crm.html'), 'crm.html: lead pipeline route must remain available');
});

test('Omni 360° sign-in is branded without changing PFRE public PWA identity', () => {
  const login = read('../login.html');
  const manifest = JSON.parse(read('../manifest.json'));
  assert.match(login, /Sign In[^<]*Omni 360°|Omni 360°[^<]*Sign In/i);
  assert.equal(manifest.name, 'Property Finder Real Estate');
  assert.equal(manifest.short_name, 'PFRE');
});
