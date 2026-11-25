// One entry per monitor type. fields: [config key, what to enter, example]
export const TYPE_GUIDE = {
  website: {
    what: 'Checks that a web page answers. The simplest and most common monitor.',
    fields: [['url', 'Full address including https://. This is the only required field.', 'https://example.com'], ['method', 'Leave GET. Use HEAD for a lighter check.', 'GET'], ['expectedStatus', 'Status codes that count as healthy. Default accepts 200 to 399.', '200-399'], ['bodyContains', 'Optional. Fail the check if this text is missing from the page.', 'Add to cart'], ['bodyNotContains', 'Optional. Fail the check if this text appears on the page.', 'Internal Server Error'], ['headers', 'Optional request headers, for example a custom User-Agent.', 'User-Agent: Vigil'], ['ignoreTlsErrors', 'Accept an expired or self-signed certificate instead of failing the check.', 'off'], ['auth', 'Optional basic or bearer authentication for protected pages.', 'bearer + token']],
    tips: ['Name is optional: it is taken from the address.', 'Use "Check every (seconds)" and "Depends on" under Advanced options to set polling frequency and suppress alerts when a parent monitor is down.'],
  },
  rest_api: {
    what: 'Calls an API endpoint and checks the status code and the content of the response.',
    fields: [['url', 'API endpoint.', 'https://api.example.com/health'], ['method', 'HTTP method.', 'GET'], ['body', 'Request body for POST, PUT or PATCH.', '{"ping":true}'], ['headers', 'For example Content-Type or an API key header.', 'x-api-key: ...'], ['auth', 'Basic, bearer or API key authentication.', 'bearer'], ['expectedStatus', 'Healthy status codes.', '200'], ['assertions', 'Rules on the response. Pick a source (body, header, jsonpath, status, response_time), a property, an operator and a value.', 'jsonpath $.status equals ok'], ['maxResponseMs', 'Fail when the API is slower than this.', '1500']],
    tips: ['Use a jsonpath assertion to confirm the API reports itself healthy, not only that it answers.'],
  },
  rest_transaction: {
    what: 'Runs several API calls in a row (log in, then call an endpoint) and checks every step.',
    fields: [['oauth2', 'Optional. Token URL, client id and secret to fetch an access token first.', 'https://auth.example.com/token'], ['steps', 'Add one entry per call: name, url, method, optional body and assertions. Each step runs in order.', '1. login, 2. list orders']],
    tips: ['Values from earlier steps can be used in later ones through assertions and variables.'],
  },
  chatbot: {
    what: 'Sends a test message to a chatbot and checks that it answers.',
    fields: [['transport', 'rest for a normal API, websocket for a live socket.', 'rest'], ['url', 'Chatbot endpoint.', 'https://bot.example.com/chat'], ['testMessage', 'Message to send.', 'Hello'], ['bodyTemplate', 'JSON body with the message placeholder.', '{"message":"{{message}}"}'], ['replyPath', 'Where the reply sits in the JSON response.', '$.reply'], ['expectReply', 'What a good reply looks like: not empty, contains text, or a JSON value.', 'non_empty'], ['errorPhrases', 'Phrases that mean the bot is failing.', 'Sorry, something went wrong'], ['maxReplyMs', 'Maximum reply time.', '8000']],
    tips: [],
  },
  file_upload: {
    what: 'Uploads a small test image to your upload endpoint and checks that it is stored.',
    fields: [['uploadUrl', 'Endpoint that accepts the upload.', 'https://example.com/upload'], ['fieldName', 'Form field name of the file.', 'file'], ['image', 'Test file: name, MIME type and base64 content.', 'test.png / image/png'], ['responseUrlPath', 'Where the uploaded file URL appears in the response.', '$.url'], ['deleteUrlTemplate', 'Optional clean-up call after the test.', 'https://example.com/files/{id}']],
    tips: [],
  },
  websocket: {
    what: 'Opens a WebSocket connection, optionally sends a message and checks the reply.',
    fields: [['url', 'ws:// or wss:// address.', 'wss://example.com/socket'], ['message', 'Optional message to send after connecting.', '{"type":"ping"}'], ['expectReply', 'Optional check on the reply: not empty, contains, regex or JSON path.', 'contains: pong']],
    tips: [],
  },
  webpage_speed: {
    what: 'Runs a Lighthouse test on a page and tracks the score and loading times.',
    fields: [['url', 'Page to test.', 'https://example.com'], ['device', 'desktop or mobile.', 'mobile'], ['runEvery', 'hour or day. Lighthouse is heavy, so day is usually enough.', 'day'], ['minScore', 'Fail when the performance score drops below this (0 to 100).', '70'], ['maxLcpMs', 'Fail when Largest Contentful Paint is slower than this.', '2500']],
    tips: [],
  },
  ssl: {
    what: 'Watches a TLS certificate and warns before it expires.',
    fields: [['host', 'Domain name only, no https://.', 'example.com'], ['port', 'Leave empty for 443.', '443'], ['warnDays', 'Days before expiry that raise a warning.', '30, 14, 7'], ['failDays', 'Days before expiry at which the monitor goes down.', '3'], ['checkHostname', 'Also verify the certificate matches the domain.', 'on']],
    tips: ['Interval of one hour or more is plenty.'],
  },
  domain_expiry: {
    what: 'Warns before a domain registration runs out.',
    fields: [['domain', 'Registered domain, without www.', 'example.com'], ['warnDays', 'Days before expiry that raise a warning.', '60, 30, 14'], ['failDays', 'Days before expiry at which the monitor goes down.', '7']],
    tips: ['Use the root domain, not a subdomain.'],
  },
  dns: {
    what: 'Checks that DNS records resolve, and optionally that they equal what you expect.',
    fields: [['domain', 'Domain to look up.', 'example.com'], ['recordType', 'A, AAAA, CNAME, MX, TXT, NS and so on.', 'A'], ['resolver', 'Optional resolver IP, for example 1.1.1.1.', '1.1.1.1'], ['expected', 'Optional list of values the answer must have.', '93.184.216.34'], ['match', 'all, any or exact, for the expected list.', 'any']],
    tips: ['Leave Expected empty to only check that the record exists.'],
  },
  defacement: {
    what: 'Detects a changed or hacked page by comparing content.',
    fields: [['url', 'Page to watch.', 'https://example.com'], ['requiredText', 'Words that must always be present.', 'Copyright 2026'], ['forbiddenText', 'Words that must never appear.', 'hacked by'], ['changeThresholdPercent', 'Alert when more than this share of the page changed.', '30'], ['ignoreSelectors', 'CSS selectors of parts that change often, such as a clock.', '.timestamp']],
    tips: [],
  },
  ping: {
    what: 'Sends ICMP pings to a server and measures loss and delay.',
    fields: [['host', 'IP address or host name.', '8.8.8.8'], ['count', 'Pings per check.', '4'], ['maxLossPercent', 'Fail when more than this percentage is lost.', '50']],
    tips: ['Some hosts block ping. Use a TCP port monitor instead.'],
  },
  port: {
    what: 'Checks that a TCP port accepts connections. Works for SSH, databases, game servers and more.',
    fields: [['host', 'Server address.', 'db.example.com'], ['port', 'TCP port number.', '5432'], ['send', 'Optional text to send after connecting.', 'PING\\r\\n'], ['expect', 'Optional text the server must answer with.', '+PONG']],
    tips: [],
  },
  mysql: {
    what: 'Logs in to MySQL or MariaDB and runs a health query.',
    fields: [['host', 'Database server.', 'db.example.com'], ['port', 'Default 3306.', '3306'], ['user', 'Read-only account.', 'vigil'], ['password', 'Account password. Stored encrypted.', ''], ['database', 'Optional database name.', 'app'], ['tls', 'Use an encrypted connection.', 'on'], ['maxQueryMs', 'Fail when the test query is slower.', '500'], ['maxConnectionPercent', 'Fail when connections use more than this share of the limit.', '85']],
    tips: ['Create a dedicated user with no write rights.'],
  },
  postgres: {
    what: 'Logs in to PostgreSQL and checks connection, query time and replication.',
    fields: [['host', 'Database server.', 'db.example.com'], ['port', 'Default 5432.', '5432'], ['user', 'Read-only account.', 'vigil'], ['password', 'Stored encrypted.', ''], ['database', 'Database name.', 'postgres'], ['sslMode', 'disable, require or verify-full.', 'require'], ['maxQueryMs', 'Fail when the test query is slower.', '500'], ['maxReplicationLagSec', 'Fail when a replica falls behind.', '30']],
    tips: [],
  },
  mail_server: {
    what: 'Connects to a mail server (SMTP, IMAP or POP3) and optionally logs in.',
    fields: [['host', 'Mail server.', 'mail.example.com'], ['protocol', 'smtp, imap or pop3.', 'imap'], ['port', 'Leave empty for the protocol default.', '993'], ['tlsMode', 'none, starttls or tls.', 'tls'], ['login', 'Optional user and password to test sign-in.', 'monitor@example.com']],
    tips: [],
  },
  mail_delivery: {
    what: 'Sends a real test email and checks that it arrives.',
    fields: [['smtp', 'Sending server: host, port, user, password and optional from address.', 'smtp.example.com:587'], ['testRecipient', 'Address that receives the test.', 'probe@example.com'], ['receive', 'Receiving mailbox: host, port, user, password, protocol and folder.', 'imap.example.com:993']],
    tips: ['Use a dedicated mailbox for the receiving side.'],
  },
  blocklist: {
    what: 'Checks whether an IP or domain is on spam blocklists.',
    fields: [['target', 'Mail server IP or sending domain.', '203.0.113.5'], ['zones', 'Optional list of DNSBL zones. Leave empty for the default set.', 'zen.spamhaus.org']],
    tips: [],
  },
  heartbeat: {
    what: 'Push monitor for cron jobs and backups. Your job calls Vigil; Vigil alerts when the call stops.',
    fields: [['expectedPeriodSec', 'How often the job should report, in seconds.', '86400 for daily'], ['graceSec', 'Extra time allowed before it is late.', '1800']],
    tips: ['After saving, open the monitor and copy the Ingest URL.', 'Add a call at the end of the job: curl -fsS <ingest url>', 'Call <ingest url>/fail to report a failure right away.'],
  },
  node_metrics: {
    what: 'Receives metrics from a Node.js app (memory, event loop, request rate).',
    fields: [['serviceName', 'Label of the service.', 'checkout'], ['staleAfterSec', 'Go down when no data arrives for this long.', '300']],
    tips: ['Send JSON to the monitor Ingest URL every minute, or point an OpenTelemetry exporter at the OTLP URL.'],
  },
  server_metrics: {
    what: 'Receives CPU, memory and disk figures from a server.',
    fields: [['hostname', 'Name of the server.', 'web-01'], ['staleAfterSec', 'Go down when no data arrives for this long.', '300']],
    tips: ['Run the Vigil probe agent or send JSON to the Ingest URL from a cron job.'],
  },
  rum: {
    what: 'Real user monitoring: measures what visitors actually experience on your site.',
    fields: [['siteUrl', 'Your site address.', 'https://example.com'], ['allowedOrigins', 'Sites allowed to send data.', 'https://example.com'], ['samplingRate', '1 records every visit, 0.1 records one in ten.', '1'], ['staleAfterSec', 'Go down when no visits are reported for this long.', '3600']],
    tips: ['Paste the tracking snippet shown on the monitor page before </head> on your site.'],
  },
};
