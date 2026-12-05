'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { BaileysAdapter } = require('../lib/baileys-adapter');
const { authorized, escapeHTML, pairPage } = require('../lib/login');

test('pair dashboard uses Basic Authentication and escapes HTML', () => {
  assert.equal(authorized({headers:{}}, 'admin', 'more-than-twelve-char'), false);
  const auth = 'Basic ' + Buffer.from('admin:more-than-twelve-char').toString('base64');
  assert.equal(authorized({headers:{authorization:auth}}, 'admin', 'more-than-twelve-char'), true);
  assert.equal(escapeHTML('<b>'), '&lt;b&gt;');
  assert.match(pairPage(), /GET 8-CHARACTER CODE/);
  assert.match(pairPage(), /Link with phone number/);
  assert.doesNotMatch(pairPage(), /data:image\/png/);
});

test('Baileys adapter forwards messages and group operations', async () => {
  const calls = [];
  const sock = {
    async sendMessage(...args) { calls.push(['sendMessage', ...args]); return {key:{id:'sent1',fromMe:true}}; },
    async groupMetadata(id) { return {id,subject:'Test',desc:'About',participants:[{id:'1@s.whatsapp.net',admin:'admin'}]}; },
    async groupParticipantsUpdate(...args) { calls.push(['participants',...args]); },
    async groupUpdateSubject(...args) { calls.push(['subject',...args]); }
  };
  const received = [];
  const engine = { async message(m) { received.push(m); } };
  const adapter = new BaileysAdapter(sock, engine);

  const message = {key:{remoteJid:'123@g.us',id:'abc'},message:{conversation:'!ping'}};
  await adapter.handleMessage(message);
  assert.equal(received[0], message);

  const metadata = await adapter.groupMetadata('123@g.us');
  assert.equal(metadata.subject, 'Test');
  assert.equal(metadata.participants[0].admin, 'admin');

  await adapter.groupParticipantsUpdate('123@g.us',['1@s.whatsapp.net'],'remove');
  await adapter.groupUpdateSubject('123@g.us','New title');
  assert.deepEqual(calls[0], ['participants','123@g.us',['1@s.whatsapp.net'],'remove']);
  assert.deepEqual(calls[1], ['subject','123@g.us','New title']);

  await adapter.sendMessage('123@g.us',{text:'hello',mentions:['1@s.whatsapp.net']});
  assert.deepEqual(calls[2], ['sendMessage','123@g.us',{text:'hello'},{mentions:['1@s.whatsapp.net']}]);
});
