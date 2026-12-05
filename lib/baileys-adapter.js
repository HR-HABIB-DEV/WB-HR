'use strict';

class BaileysAdapter {
  constructor(sock, engine) {
    this.sock = sock;
    this.engine = engine;
  }

  async handleMessage(message) {
    if (!message?.key?.remoteJid) return;
    const jid = message.key.remoteJid;
    if (jid === 'status@broadcast' || jid.endsWith('@newsletter')) return;
    await this.engine.message(message);
  }

  async sendMessage(chat, content, options = {}) {
    let payload = content;

    if (content && typeof content === 'object' && !Array.isArray(content)) {
      payload = { ...content };

      // The command engine keeps mentions beside the text; Baileys expects
      // them in the send options.
      if (Array.isArray(payload.mentions)) {
        options = { ...options, mentions: payload.mentions };
        delete payload.mentions;
      }
    }

    return this.sock.sendMessage(chat, payload, options);
  }

  async groupMetadata(id) {
    const metadata = await this.sock.groupMetadata(id);
    return {
      id: metadata.id,
      subject: metadata.subject || '',
      desc: metadata.desc || '',
      participants: (metadata.participants || []).map(participant => ({
        id: participant.id,
        admin: participant.admin || null
      }))
    };
  }

  async groupParticipantsUpdate(id, participants, action) {
    if (!['remove', 'promote', 'demote', 'add'].includes(action)) {
      throw new Error('Unsupported group action.');
    }
    return this.sock.groupParticipantsUpdate(id, participants, action);
  }

  async groupUpdateSubject(id, subject) {
    return this.sock.groupUpdateSubject(id, subject);
  }
}

module.exports = { BaileysAdapter };
