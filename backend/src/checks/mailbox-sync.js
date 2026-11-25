const { z } = require('./common/schemas');

// Created automatically for every connected mailbox; not selectable by users
module.exports = {
  type: 'mailbox_sync', kind: 'push', internal: true, group: 'Mail', label: 'Mailbox sync', schema: z.object({ accountId: z.string().optional() }).passthrough(),
  secrets: [], defaults: { intervalSec: 60, timeoutMs: 10000, failureThreshold: 1 },
};
