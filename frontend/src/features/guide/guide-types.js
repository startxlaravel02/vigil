// One entry per selectable monitor type. fields: [config key, what to enter, example]
export const TYPE_GUIDE = {
  website: {
    what: 'Checks that a web page answers. The simplest and most common monitor.',
    fields: [['url', 'Full address including https://. This is the only required field.', 'https://example.com'], ['method', 'Leave GET. Use HEAD for a lighter check.', 'GET'], ['expectedStatus', 'Status codes that count as healthy. Default accepts 200 to 399.', '200-399'], ['bodyContains', 'Optional. Fail the check if this text is missing from the page.', 'Add to cart'], ['bodyNotContains', 'Optional. Fail the check if this text appears on the page.', 'Internal Server Error'], ['headers', 'Optional request headers, for example a custom User-Agent.', 'User-Agent: Vigil'], ['ignoreTlsErrors', 'Accept an expired or self-signed certificate instead of failing the check.', 'off'], ['auth', 'Optional basic or bearer authentication for protected pages.', 'bearer + token']],
    tips: ['Name is optional: it is taken from the address.', 'Use "Check every (seconds)" and "Depends on" under Advanced options to set polling frequency and suppress alerts when a parent monitor is down.', 'Domain expiry, SSL certificate and blocklist/reputation checks run automatically — see the Security & Domain tab on the monitor.'],
  },
  file_upload: {
    what: 'Uploads a small test file to your upload endpoint and checks that it comes back the same.',
    fields: [['uploadUrl', 'Endpoint that accepts the upload.', 'https://example.com/upload'], ['fieldName', 'Form field name the file is sent under.', 'file'], ['image', 'Optional test file: name, MIME type and base64 content. Leave empty to send a tiny built-in test PNG.', 'test.png / image/png'], ['responseUrlPath', 'Where the uploaded file\'s URL appears in the JSON response.', '$.url'], ['baseUrl', 'Optional base to resolve a relative URL against.', 'https://example.com'], ['deleteUrlTemplate', 'Optional clean-up call after the test. {id} and {url} are filled in.', 'https://example.com/files/{id}']],
    tips: ['The endpoint must reply with JSON containing the file\'s URL — that\'s what responseUrlPath points at.', 'After uploading, Vigil fetches that URL back and checks the status, content type and size all look right.', 'No real upload API yet? `node backend/scripts/test-upload-server.js` runs a tiny stand-in you can point this at.'],
  },
  webpage_speed: {
    what: 'Runs a Lighthouse test on a page and tracks the score and loading times.',
    fields: [['url', 'Page to test.', 'https://example.com'], ['device', 'desktop or mobile.', 'mobile'], ['runEvery', 'hour or day. Lighthouse is heavy, so day is usually enough.', 'day'], ['minScore', 'Fail when the performance score drops below this (0 to 100).', '70'], ['maxLcpMs', 'Fail when Largest Contentful Paint is slower than this.', '2500']],
    tips: ['Lighthouse launches a real headless Chrome, so this check is much slower and heavier than a normal Website check — keep the interval at an hour or more.', 'Score, LCP, CLS, Total Blocking Time, First Contentful Paint and Speed Index are all tracked over time as separate charts.'],
  },
  mail_delivery: {
    what: 'Sends a real test email through your SMTP server and confirms it actually arrives in a receiving mailbox — a true end-to-end delivery test, not just a connection check.',
    fields: [
      ['smtp.host', 'SMTP server to send through.', 'smtp.example.com'],
      ['smtp.port', 'SMTP port.', '587'],
      ['smtp.secure', 'Use TLS from the start of the connection (not STARTTLS).', 'off for port 587, on for port 465'],
      ['smtp.user', 'SMTP login username.', 'alerts@example.com'],
      ['smtp.pass', 'SMTP login password.', ''],
      ['smtp.from', 'Optional From address if different from the login username.', 'alerts@example.com'],
      ['receive.host', 'IMAP or POP3 server to check the test email arrived.', 'imap.example.com'],
      ['receive.port', 'IMAP/POP3 port.', '993 for IMAP over TLS, 995 for POP3 over TLS'],
      ['receive.protocol', 'imap or pop3.', 'imap'],
      ['receive.folder', 'Mailbox folder to search (IMAP only).', 'INBOX'],
      ['receive.user', 'Receiving mailbox login username.', 'alerts@example.com'],
      ['receive.pass', 'Receiving mailbox login password.', ''],
      ['testRecipient', 'Where the test email is sent — usually the same mailbox receive.* logs into.', 'alerts@example.com'],
    ],
    tips: [
      'The SMTP account sends the mail; the receive account (often the same mailbox) is where Vigil looks for it arriving. They can be the same account or different ones.',
      'Each check sends a real email with a unique subject, then polls the receiving mailbox until it shows up or the timeout is reached — it deletes the test message once found.',
      'Keep the interval reasonable (15+ minutes) — this sends a real email and does two real network round-trips every check.',
    ],
  },
  mail_server: {
    what: 'Connects to a mail server (SMTP, POP3 or IMAP) and checks it answers — a fast, lightweight "is it up" check. No email is sent; use Mail delivery for a full send-and-confirm-arrival test.',
    fields: [
      ['host', 'Mail server to connect to.', 'mail.example.com'],
      ['protocol', 'smtp, pop3 or imap.', 'smtp'],
      ['port', 'Optional. Defaults based on protocol + tlsMode (e.g. SMTP: 587 STARTTLS, 465 TLS, 25 none).', '465'],
      ['tlsMode', 'none, starttls, or tls (connect straight into TLS, no upgrade step).', 'tls'],
      ['login', 'Optional username + password. If given, the check also confirms login is accepted.', 'alerts@example.com'],
    ],
    tips: [
      'Without login, this only confirms the server is reachable and answers the greeting/handshake correctly — much faster than Mail delivery, so it can run every few minutes.',
      'If a port that should support STARTTLS times out, try the direct-TLS port instead (e.g. 465 instead of 587 for SMTP) — some hosts block the plain port entirely.',
    ],
  },
};
