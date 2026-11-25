const str = (extra = {}) => ({ type: 'string', ...extra });

export const CHANNELS = {
  email: { label: 'Email', icon: 'mail', secrets: ['config.smtp.pass'], schema: { type: 'object', required: ['to'], properties: { to: { type: 'array', items: str(), default: [], title: 'Recipients' }, smtp: { type: 'object', title: 'Custom SMTP (optional)', properties: { host: str(), port: { type: 'integer', default: 587 }, secure: { type: 'boolean', default: false }, user: str(), pass: str({ title: 'Password' }), from: str({ title: 'From address' }) }, required: ['host'] } } } },
  slack: { label: 'Slack', icon: 'zap', secrets: ['config.webhookUrl', 'config.botToken'], schema: { type: 'object', properties: { webhookUrl: str({ title: 'Incoming webhook URL' }), botToken: str({ title: 'Bot token (alternative)' }), channel: str({ title: 'Channel (bot token only)' }) } } },
  discord: { label: 'Discord', icon: 'zap', secrets: ['config.webhookUrl'], schema: { type: 'object', required: ['webhookUrl'], properties: { webhookUrl: str({ title: 'Webhook URL' }) } } },
  teams: { label: 'Microsoft Teams', icon: 'zap', secrets: ['config.webhookUrl'], schema: { type: 'object', required: ['webhookUrl'], properties: { webhookUrl: str({ title: 'Webhook URL' }) } } },
  telegram: { label: 'Telegram', icon: 'send', secrets: ['config.botToken'], schema: { type: 'object', required: ['botToken', 'chatId'], properties: { botToken: str({ title: 'Bot token' }), chatId: str({ title: 'Chat ID' }) } } },
  webhook: { label: 'Webhook', icon: 'webhook', secrets: ['config.secret'], schema: { type: 'object', required: ['url'], properties: { url: str({ format: 'uri', title: 'URL' }), secret: str({ title: 'Signing secret' }), headers: { type: 'object', additionalProperties: { type: 'string' }, default: {} } } } },
  in_app: { label: 'In-app', icon: 'bell', secrets: [], schema: { type: 'object', properties: {} } },
};

export const channelTypeOptions = Object.entries(CHANNELS).map(([value, c]) => ({ value, label: c.label }));
