const { Injectable } = require('@nestjs/common');
const nodemailer = require('nodemailer');
const config = require('../config');
const { logger } = require('../common/logger');

@Injectable()
class MailerService {
  constructor() {
    this.transports = new Map();
  }

  transportFor(smtp) {
    const key = JSON.stringify(smtp);
    if (!this.transports.has(key)) {
      this.transports.set(key, nodemailer.createTransport({
        host: smtp.host, port: smtp.port, secure: smtp.secure,
        auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
        connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
      }));
    }
    return this.transports.get(key);
  }

  async send({ to, subject, text, html, smtp, from, headers, attachments }) {
    const settings = smtp?.host ? smtp : config.smtp;
    if (!settings.host) {
      logger.info({ to, subject, text }, 'email not sent (SMTP_HOST is empty), printing instead');
      return { logged: true };
    }
    return this.transportFor(settings).sendMail({
      from: from || settings.from || config.smtp.from, to, subject, text, html, headers, attachments,
    });
  }
}

module.exports = { MailerService };
