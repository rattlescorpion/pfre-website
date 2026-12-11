import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('PFRE publishes the training certificate without claiming agent registration', async () => {
  const config = await read('js/config.js');
  assert.match(config, /reraNumber:\s*''/);
  assert.match(config, /trainingCertificateNumber:\s*'MRAT114639204'/);
  assert.match(config, /agent registration number not verified/i);

  const about = await read('about.html');
  assert.match(about, /href="\/public\/documents\/maharera-training-completion-certificate\.pdf"[^>]*target="_blank"/i);
  assert.doesNotMatch(about, /download\s*=/i);
  assert.doesNotMatch(about, /MahaRERA agent registration has not yet been obtained/i);
  assert.match(about, /MRAT114639204/);

  const publicFiles = [
    'services.html', 'contact.html', 'post-property.html', 'index.html',
    'js/i18n.js', 'js/layout.js', 'privacy.html', 'terms.html',
    'hrms.html', 'email-templates.html'
  ];
  for (const path of publicFiles) {
    const content = await read(path);
    assert.doesNotMatch(content, /A51800000412/);
    assert.doesNotMatch(content, /training in progress/i);
  }

  const terms = await read('terms.html');
  assert.match(terms, /not a MahaRERA agent registration certificate/i);
  const privacy = await read('privacy.html');
  assert.match(privacy, /not a MahaRERA agent registration certificate/i);
});

test('the public training certificate file exists', async () => {
  const pdf = await readFile(new URL('../public/documents/maharera-training-completion-certificate.pdf', import.meta.url));
  assert.ok(pdf.length > 100_000);
  assert.equal(pdf.subarray(0, 4).toString('ascii'), '%PDF');
});
