// A tiny stand-in "upload API" for testing the File upload monitor type.
// Accepts a multipart POST, saves the file, and returns { url } pointing back at itself —
// exactly the shape the File upload checker expects (responseUrlPath: $.url).
// Usage: node scripts/test-upload-server.js [port]
const http = require('http');
const crypto = require('crypto');

const PORT = Number(process.argv[2] || 8899);
const files = new Map();

function parseMultipart(buf, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  const boundary = m && (m[1] || m[2]);
  if (!boundary) return null;
  const marker = Buffer.from(`--${boundary}`);
  const parts = [];
  let start = buf.indexOf(marker) + marker.length;
  for (;;) {
    const next = buf.indexOf(marker, start);
    if (next === -1) break;
    const chunk = buf.slice(start, next);
    const headerEnd = chunk.indexOf('\r\n\r\n');
    if (headerEnd !== -1) {
      const head = chunk.slice(0, headerEnd).toString();
      const body = chunk.slice(headerEnd + 4, chunk.length - 2); // trim trailing \r\n before boundary
      const filename = /filename="([^"]*)"/.exec(head)?.[1];
      const mime = /Content-Type:\s*([^\r\n]+)/i.exec(head)?.[1] || 'application/octet-stream';
      if (filename) parts.push({ filename, mime, data: body });
    }
    start = next + marker.length;
    if (buf.slice(start, start + 2).toString() === '--') break;
  }
  return parts;
}

const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const buf = Buffer.concat(chunks);

    if (req.method === 'POST' && req.url === '/upload') {
      const parts = parseMultipart(buf, req.headers['content-type'] || '');
      const file = parts && parts[0];
      if (!file) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'no file in request' })); }
      const id = crypto.randomBytes(8).toString('hex');
      files.set(id, file);
      console.log(`[upload] stored ${file.filename} (${file.data.length} bytes) as /files/${id}`);
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ url: `http://localhost:${PORT}/files/${id}` }));
    }

    if (req.method === 'GET' && req.url.startsWith('/files/')) {
      const id = req.url.split('/').pop();
      const file = files.get(id);
      if (!file) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': file.mime, 'content-length': file.data.length });
      return res.end(file.data);
    }

    res.writeHead(404);
    res.end('not found');
  });
});

server.listen(PORT, () => console.log(`[test-upload-server] listening on http://localhost:${PORT}  (upload endpoint: POST /upload)`));
