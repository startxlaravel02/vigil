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
};
