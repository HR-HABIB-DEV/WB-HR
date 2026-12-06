
'use strict';

const path = require('node:path');
const pino = require('pino');

const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion
} = require('@whiskeysockets/baileys');

const { BaileysAdapter } = require('./baileys-adapter');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

class WhatsAppClient {
  constructor({ dataDir, engine }) {
    this.dataDir = dataDir;
    this.engine = engine;
    this.sock = null;
    this.adapter = null;
    this.auth = null;
    this.status = 'starting';
    this.connected = false;
    this.stopped = false;
    this.starting = false;
    this.retryTimer = null;
    this.retryCount = 0;

    this.logger = pino({
      level: process.env.BAILEYS_LOG_LEVEL || 'silent'
    });
  }

  async start() {
    if (this.stopped || this.starting || this.sock) return;

    this.starting = true;
    this.status = 'starting';

    try {
      const authDir = path.join(this.dataDir, 'baileys_auth');

      const auth = await useMultiFileAuthState(authDir);
      this.auth = auth;

      // Get the current WhatsApp Web version.
      let version;

      if (typeof fetchLatestWaWebVersion === 'function') {
        try {
          const liveVersion = await fetchLatestWaWebVersion({
            timeout: 10000
          });

          if (
            liveVersion?.isLatest &&
            Array.isArray(liveVersion.version)
          ) {
            version = liveVersion.version;

            console.log(
              'Using live WhatsApp Web version:',
              version.join('.')
            );
          } else {
            throw new Error(
              liveVersion?.error?.message ||
              'Live WhatsApp version unavailable'
            );
          }
        } catch (error) {
          console.warn(
            'Live version lookup failed:',
            error.message
          );
        }
      } else {
        console.warn(
          'fetchLatestWaWebVersion is not exported by this Baileys package.'
        );
      }

      // Fallback if live version lookup fails.
      if (!version) {
        const fallback = await fetchLatestBaileysVersion();

        version = fallback.version;

        console.warn(
          'Using Baileys fallback version:',
          version.join('.')
        );

        if (!fallback.isLatest) {
          console.warn(
            'Warning: fallback version may be outdated.'
          );
        }
      }

      const sock = makeWASocket({
        version,
        auth: auth.state,
        logger: this.logger,
        printQRInTerminal: false,
        browser: ['HR HABIB BOT', 'Chrome', '1.0.0'],
        markOnlineOnConnect: false,
        syncFullHistory: false,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 25000
      });

      this.sock = sock;
      this.adapter = new BaileysAdapter(sock, this.engine);
      this.status = 'connecting';

      sock.ev.on('creds.update', auth.saveCreds);

      sock.ev.on('connection.update', update => {
        const { connection, lastDisconnect } = update;

        if (connection === 'connecting') {
          this.status = 'connecting';
          console.log('WhatsApp connecting...');
        }

        if (connection === 'open') {
          this.status = 'connected';
          this.connected = true;
          this.retryCount = 0;

          console.log('HR HABIB WhatsApp connected.');
        }

        if (connection === 'close') {
          this.connected = false;
          this.status = 'disconnected';

          const code =
            lastDisconnect?.error?.output?.statusCode;

          console.error(
            'WhatsApp connection closed:',
            code || 'unknown'
          );

          if (this.sock === sock) {
            this.sock = null;
            this.adapter = null;
          }

          if (code === DisconnectReason.loggedOut) {
            this.status = 'logged_out';

            console.error(
              'WhatsApp logged out. A new pairing is required.'
            );

            return;
          }

          this.scheduleReconnect();
        }
      });

      sock.ev.on(
        'messages.upsert',
        async ({ messages, type }) => {
          if (type !== 'notify') return;

          for (const message of messages || []) {
            try {
              await this.adapter?.handleMessage(message);
            } catch (error) {
              console.error(
                'Message handler error:',
                error
              );
            }
          }
        }
      );

      sock.ev.on(
        'group-participants.update',
        async update => {
          try {
            await this.engine.groupUpdate(update);
          } catch (error) {
            console.error(
              'Group participant event error:',
              error
            );
          }
        }
      );

      this.starting = false;

      console.log(
        'WhatsApp client initialized. Open /pair to link your account.'
      );

    } catch (error) {
      this.starting = false;
      this.connected = false;
      this.status = 'error';

      console.error('WhatsApp startup error:', error);

      this.scheduleReconnect();
    }
  }

  scheduleReconnect() {
    if (this.stopped || this.retryTimer) return;

    const delay = Math.min(
      60000,
      5000 * (2 ** Math.min(this.retryCount++, 3))
    );

    this.status = 'reconnecting';

    console.log(
      `WhatsApp reconnecting in ${Math.ceil(delay / 1000)} seconds...`
    );

    this.retryTimer = setTimeout(async () => {
      this.retryTimer = null;

      if (this.stopped) return;

      await this.start();
    }, delay);
  }

  async requestPairingCode(phoneNumber) {
    const phone = String(phoneNumber || '').replace(/\D/g, '');

    if (phone.length < 10 || phone.length > 15) {
      throw new Error(
        'Enter a valid phone number with country code.'
      );
    }

    if (!this.sock || !this.auth) {
      throw new Error(
        'WhatsApp client is still starting. Wait a few seconds and retry.'
      );
    }

    if (this.auth.state.creds.registered) {
      throw new Error(
        'This WhatsApp session is already linked.'
      );
    }

    await sleep(1500);

    if (!this.sock || this.auth.state.creds.registered) {
      throw new Error(
        'WhatsApp session changed. Refresh the page and try again.'
      );
    }

    const code = await this.sock.requestPairingCode(phone);

    const value = String(code || '').trim();
    const normalized = value.replace(/-/g, '');

    if (!value || normalized.length !== 8) {
      throw new Error(
        'WhatsApp did not return a valid 8-character pairing code.'
      );
    }

    return value;
  }

  async send(...args) {
    if (!this.sock || !this.adapter || !this.connected) {
      throw new Error('WhatsApp is not connected.');
    }

    return this.adapter.sendMessage(...args);
  }

  async stop() {
    this.stopped = true;
    this.connected = false;
    this.status = 'stopped';

    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
    }

    this.retryTimer = null;

    try {
      this.sock?.end(undefined);
    } catch (error) {
      console.error(
        'WhatsApp shutdown error:',
        error.message
      );
    }

    this.sock = null;
    this.adapter = null;
  }
}

module.exports = { WhatsAppClient };
