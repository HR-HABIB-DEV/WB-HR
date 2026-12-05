'use strict';

require('dotenv').config();

const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { Store } = require('./lib/store');
const { Engine } = require('./lib/engine');
const { WhatsAppClient } = require('./lib/client');
const { authorized, pairPage } = require('./lib/login');

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.PAIR_PASSWORD || '';

if (ADMIN_PASSWORD.length < 12) {
  throw new Error('PAIR_PASSWORD must be set in Render Environment and contain at least 12 characters.');
}

function readJSON(request, maxBytes = 2048) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.on('data', chunk => {
      body += chunk.toString();
      if (body.length > maxBytes) {
        reject(new Error('Request body too large.'));
        request.destroy();
      }
    });
    request.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch { reject(new Error('Invalid JSON body.')); }
    });
    request.on('error', reject);
  });
}

async function main() {
  const dataDir = path.resolve(process.env.DATA_DIR || './data');
  fs.mkdirSync(dataDir, { recursive: true });

  const store = new Store(dataDir, process.env.PREFIX || '!');
  await store.load();

  let client;
  const engine = new Engine({
    store,
    send: async (...args) => {
      const sent = await client.send(...args);
      if (sent?.key?.id) engine.rememberMessage(args[0], sent);
      return sent;
    },
    socketProvider: () => client.adapter
  });

  client = new WhatsAppClient({ dataDir, engine });

  let lastPairAt = 0;
  let pairBusy = false;

  const server = http.createServer(async (request, response) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    response.setHeader('cache-control', 'no-store');
    response.setHeader('x-content-type-options', 'nosniff');

    if (pathname === '/health' || pathname === '/') {
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      return response.end(JSON.stringify({
        name: 'HR HABIB WhatsApp Bot',
        connection: client.status,
        connected: client.connected,
        commands: engine.commands.size,
        loginUrl: '/pair'
      }));
    }

    if (!authorized(request, ADMIN_USERNAME, ADMIN_PASSWORD)) {
      response.writeHead(401, {
        'www-authenticate': 'Basic realm="HR HABIB WhatsApp Pair Login"',
        'content-type': 'text/plain; charset=utf-8'
      });
      return response.end('Login required. Username: ADMIN_USERNAME, password: PAIR_PASSWORD from Render Environment.');
    }

    if (request.method === 'GET' && pathname === '/pair') {
      response.setHeader('content-security-policy', "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return response.end(pairPage(client.status));
    }

    if (request.method === 'GET' && pathname === '/status') {
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      return response.end(JSON.stringify({
        connection: client.status,
        connected: client.connected,
        registered: Boolean(client.auth?.state?.creds?.registered),
        commands: engine.commands.size
      }));
    }

    if (request.method === 'POST' && pathname === '/pair/request') {
      if (pairBusy) {
        response.writeHead(429, { 'content-type': 'application/json; charset=utf-8' });
        return response.end(JSON.stringify({ success: false, error: 'A pairing request is already running. Wait and try again.' }));
      }

      pairBusy = true;
      try {
        const data = await readJSON(request);
        const phone = String(data.phone || '').replace(/\D/g, '');
        if (phone.length < 10 || phone.length > 15) throw new Error('Enter a valid number with country code.');

        if (Date.now() - lastPairAt < 60000) {
          const wait = Math.ceil((60000 - (Date.now() - lastPairAt)) / 1000);
          throw new Error(`Please wait ${wait} seconds before requesting another code.`);
        }

        const code = await client.requestPairingCode(phone);
        lastPairAt = Date.now();

        response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        return response.end(JSON.stringify({ success: true, code }));
      } catch (error) {
        response.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
        return response.end(JSON.stringify({ success: false, error: error.message }));
      } finally {
        pairBusy = false;
      }
    }

    response.writeHead(404);
    response.end('Not found');
  });

  server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
    console.log(`HR HABIB HTTP server started. Commands: ${engine.commands.size}. Pair page: /pair`);
  });

  await client.start();

  let closing = false;
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      if (closing) return;
      closing = true;
      client.stop().finally(() => server.close(() => process.exit(0)));
    });
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error('Startup failure:', error);
    process.exitCode = 1;
  });
}

module.exports = { readJSON, main };
