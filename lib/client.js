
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

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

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
    this.pairingInProgress = false;

    this.logger = pino({
      level: process.env.BAILEYS_LOG_LEVEL || 'silent'
    });
  }

  // ---------------------------------------
  // GET WHATSAPP WEB VERSION
  // ---------------------------------------

  async getWhatsAppVersion() {
    let versionError = null;

    // First try: Live WhatsApp Web version.
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const live = await fetchLatestWaWebVersion();

        if (
          live &&
          live.isLatest === true &&
          Array.isArray(live.version) &&
          live.version.length === 3
        ) {
          console.log(
            'Using live WhatsApp Web version:',
            live.version.join('.')
          );

          return live.version;
        }

        versionError =
          live?.error ||
          new Error('Live WhatsApp version unavailable');

      } catch (error) {
        versionError = error;
      }

      console.warn(
        `Live version lookup failed (${attempt}/3):`,
        versionError?.message || 'Unknown error'
      );

      if (attempt < 3) {
        await sleep(attempt * 10000);
      }
    }

    // Second try: Baileys version fallback.
    try {
      const fallback = await fetchLatestBaileysVersion();

      if (
        Array.isArray(fallback?.version) &&
        fallback.version.length === 3
      ) {
        console.warn(
          'Using Baileys fallback version:',
          fallback.version.join('.')
        );

        if (!fallback.isLatest) {
          console.warn(
            'Warning: fallback version may be outdated.'
          );
        }

        return fallback.version;
      }
    } catch (error) {
      console.error(
        'Baileys fallback version lookup failed:',
        error.message
      );
    }

    throw new Error(
      'Unable to obtain a valid WhatsApp Web version. ' +
      (versionError?.message || '')
    );
  }

  // ---------------------------------------
  // START WHATSAPP CLIENT
  // ---------------------------------------

  async start() {
    if (
      this.stopped ||
      this.starting ||
      this.sock
    ) {
      return;
    }

    this.starting = true;
    this.status = 'starting';

    let newSock = null;

    try {
      const authDir = path.join(
        this.dataDir,
        'baileys_auth'
      );

      const auth = await useMultiFileAuthState(authDir);

      if (this.stopped) {
        this.starting = false;
        return;
      }

      this.auth = auth;

      const version = await this.getWhatsAppVersion();

      if (this.stopped) {
        this.starting = false;
        return;
      }

      // Initialize WhatsApp socket.
      newSock = makeWASocket({
        version,

        auth: auth.state,

        logger: this.logger,

        printQRInTerminal: false,

        browser: [
          'HR HABIB BOT',
          'Chrome',
          '1.0.0'
        ],

        markOnlineOnConnect: false,

        syncFullHistory: false,

        connectTimeoutMs: 60000,

        defaultQueryTimeoutMs: 60000,

        keepAliveIntervalMs: 25000
      });

      this.sock = newSock;

      const adapter = new BaileysAdapter(
        newSock,
        this.engine
      );

      this.adapter = adapter;
      this.status = 'connecting';

      // Save authentication credentials.
      newSock.ev.on(
        'creds.update',
        auth.saveCreds
      );

      // ---------------------------------------
      // CONNECTION EVENTS
      // ---------------------------------------

      newSock.ev.on(
        'connection.update',
        update => {
          // Ignore events from an old socket.
          if (this.sock !== newSock) return;

          const {
            connection,
            lastDisconnect
          } = update;

          if (connection === 'connecting') {
            this.status = 'connecting';

            console.log(
              'WhatsApp connecting...'
            );
          }

          if (connection === 'open') {
            this.status = 'connected';
            this.connected = true;
            this.retryCount = 0;

            console.log(
              'HR HABIB WhatsApp connected successfully!'
            );
          }

          if (connection === 'close') {
            this.connected = false;
            this.status = 'disconnected';

            const code =
              lastDisconnect?.error?.output?.statusCode;

            const reason =
              lastDisconnect?.error?.message ||
              'Connection closed';

            console.error(
              'WhatsApp connection closed:',
              code || 'unknown'
            );

            console.error(
              'Disconnect reason:',
              reason
            );

            // Clear current socket.
            if (this.sock === newSock) {
              this.sock = null;
              this.adapter = null;
            }

            // Logged out: user must pair again.
            if (
              code === DisconnectReason.loggedOut
            ) {
              this.status = 'logged_out';

              console.error(
                'WhatsApp logged out. New pairing required.'
              );

              return;
            }

            // Other errors: reconnect automatically.
            this.scheduleReconnect();
          }
        }
      );

      // ---------------------------------------
      // MESSAGE EVENTS
      // ---------------------------------------

      newSock.ev.on(
        'messages.upsert',
        async ({ messages, type }) => {
          if (
            this.sock !== newSock ||
            type !== 'notify'
          ) {
            return;
          }

          for (const message of messages || []) {
            try {
              await adapter.handleMessage(message);
            } catch (error) {
              console.error(
                'Message handler error:',
                error
              );
            }
          }
        }
      );

      // ---------------------------------------
      // GROUP PARTICIPANT EVENTS
      // ---------------------------------------

      newSock.ev.on(
        'group-participants.update',
        async update => {
          if (this.sock !== newSock) return;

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

      console.log(
        'WhatsApp client initialized. Open /pair to link your account.'
      );

    } catch (error) {
      this.connected = false;
      this.status = 'error';

      console.error(
        'WhatsApp startup error:',
        error
      );

      if (newSock) {
        try {
          newSock.end(undefined);
        } catch (_) {}

        if (this.sock === newSock) {
          this.sock = null;
          this.adapter = null;
        }
      }

      this.scheduleReconnect();

    } finally {
      this.starting = false;
    }
  }

  // ---------------------------------------
  // AUTOMATIC RECONNECT
  // ---------------------------------------

  scheduleReconnect() {
    if (
      this.stopped ||
      this.retryTimer ||
      this.starting
    ) {
      return;
    }

    const delay = Math.min(
      120000,
      5000 * (2 ** Math.min(this.retryCount, 4))
    );

    this.retryCount++;

    this.status = 'reconnecting';

    console.log(
      `WhatsApp reconnecting in ${Math.ceil(delay / 1000)} seconds...`
    );

    this.retryTimer = setTimeout(async () => {
      this.retryTimer = null;

      if (this.stopped) return;

      await this.start();

    }, delay);

    this.retryTimer.unref?.();
  }

  // ---------------------------------------
  // 8 CHARACTER PAIRING CODE
  // ---------------------------------------

  async requestPairingCode(phoneNumber) {
    if (this.pairingInProgress) {
      throw new Error(
        'Pairing request already in progress.'
      );
    }

    const phone = String(phoneNumber || '')
      .replace(/\D/g, '');

    if (
      phone.length < 10 ||
      phone.length > 15
    ) {
      throw new Error(
        'Enter a valid phone number with country code.'
      );
    }

    if (!this.sock || !this.auth) {
      throw new Error(
        'WhatsApp client is still starting. Wait and retry.'
      );
    }

    if (this.auth.state.creds.registered) {
      throw new Error(
        'This WhatsApp session is already linked.'
      );
    }

    if (
      typeof this.sock.requestPairingCode !== 'function'
    ) {
      throw new Error(
        'Pairing code is not supported by this Baileys version.'
      );
    }

    const currentSock = this.sock;

    this.pairingInProgress = true;

    try {
      await sleep(2000);

      if (
        this.stopped ||
        this.sock !== currentSock ||
        this.auth.state.creds.registered
      ) {
        throw new Error(
          'WhatsApp session changed. Refresh and retry.'
        );
      }

      const code =
        await currentSock.requestPairingCode(phone);

      if (this.sock !== currentSock) {
        throw new Error(
          'WhatsApp connection changed during pairing.'
        );
      }

      const value = String(code || '').trim();

      const normalized = value.replace(/-/g, '');

      if (
        !value ||
        normalized.length !== 8
      ) {
        throw new Error(
          'WhatsApp did not return a valid 8-character pairing code.'
        );
      }

      console.log(
        'WhatsApp pairing code generated successfully.'
      );

      return value;

    } finally {
      this.pairingInProgress = false;
    }
  }

  // ---------------------------------------
  // SEND MESSAGE
  // ---------------------------------------

  async send(...args) {
    if (
      !this.sock ||
      !this.adapter ||
      !this.connected
    ) {
      throw new Error(
        'WhatsApp is not connected.'
      );
    }

    return this.adapter.sendMessage(...args);
  }

  // ---------------------------------------
  // STOP CLIENT
  // ---------------------------------------

  async stop() {
    this.stopped = true;
    this.connected = false;
    this.status = 'stopped';

    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
    }

    this.retryTimer = null;

    const oldSock = this.sock;

    this.sock = null;
    this.adapter = null;

    try {
      oldSock?.end(undefined);
    } catch (error) {
      console.error(
        'WhatsApp shutdown error:',
        error.message
      );
    }

    console.log(
      'HR HABIB WhatsApp client stopped.'
    );
  }
}

module.exports = {
  WhatsAppClient
};
