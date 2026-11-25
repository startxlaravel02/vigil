// One entry per selectable monitor type. fields: [config key, what to enter, example]
export const TYPE_GUIDE = {
  website: {
    what: 'Checks that a web page answers. The simplest and most common monitor.',
    fields: [['url', 'Full address including https://. This is the only required field.', 'https://example.com'], ['method', 'Leave GET. Use HEAD for a lighter check.', 'GET'], ['expectedStatus', 'Status codes that count as healthy. Default accepts 200 to 399.', '200-399'], ['bodyContains', 'Optional. Fail the check if this text is missing from the page.', 'Add to cart'], ['bodyNotContains', 'Optional. Fail the check if this text appears on the page.', 'Internal Server Error'], ['headers', 'Optional request headers, for example a custom User-Agent.', 'User-Agent: Vigil'], ['ignoreTlsErrors', 'Accept an expired or self-signed certificate instead of failing the check.', 'off'], ['auth', 'Optional basic or bearer authentication for protected pages.', 'bearer + token']],
    tips: ['Name is optional: it is taken from the address.', 'Use "Check every (seconds)" and "Depends on" under Advanced options to set polling frequency and suppress alerts when a parent monitor is down.', 'Domain expiry, SSL certificate and blocklist/reputation checks run automatically — see the Security & Domain tab on the monitor.'],
  },
};
