const str = (extra = {}) => ({ type: 'string', ...extra });

export const CHANNELS = {
  email: { label: 'Email', icon: 'mail', secrets: ['config.smtp.pass'], schema: { type: 'object', required: ['to'], properties: { to: { type: 'array', items: str(), default: [], title: 'Recipients' }, smtp: { type: 'object', title: 'Custom SMTP (optional)', properties: { host: str(), port: { type: 'integer', default: 587 }, secure: { type: 'boolean', default: false }, user: str(), pass: str({ title: 'Password' }), from: str({ title: 'From address' }) }, required: ['host'] } } } },
  in_app: { label: 'In-app', icon: 'bell', secrets: [], schema: { type: 'object', properties: {} } },
};

export const channelTypeOptions = Object.entries(CHANNELS).map(([value, c]) => ({ value, label: c.label }));
