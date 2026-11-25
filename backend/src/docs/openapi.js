const { ModulesContainer } = require('@nestjs/core');
const { PATH_METADATA, METHOD_METADATA } = require('@nestjs/common/constants');

const METHODS = ['get', 'post', 'put', 'delete', 'patch'];
const join = (...parts) => `/${parts.map((p) => String(p).replace(/^\/|\/$/g, '')).filter(Boolean).join('/')}`;

function buildSpec(app) {
  const paths = {};
  for (const module of app.get(ModulesContainer).values()) {
    for (const { metatype } of module.controllers.values()) {
      if (!metatype) continue;
      const base = Reflect.getMetadata(PATH_METADATA, metatype) ?? '';
      const isNoPrefix = ['HealthController'].includes(metatype.name);
      const tag = metatype.name.replace('Controller', '');
      for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
        const handler = metatype.prototype[name];
        const method = Reflect.getMetadata(METHOD_METADATA, handler);
        if (method === undefined) continue;
        const sub = Reflect.getMetadata(PATH_METADATA, handler) ?? '';
        const path = join(isNoPrefix ? '' : '/api/v1', base, sub).replace(/:([A-Za-z]+)/g, '{$1}');
        const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
        const perm = Reflect.getMetadata('perm', handler);
        const isPublic = Reflect.getMetadata('public', handler) || Reflect.getMetadata('public', metatype);
        paths[path] = paths[path] || {};
        paths[path][METHODS[method] || 'get'] = {
          tags: [tag], operationId: `${tag}_${name}`, parameters: params,
          description: perm ? `Requires permission: ${perm}` : undefined,
          security: isPublic ? [] : [{ bearer: [] }],
          responses: { 200: { description: 'OK' }, 4: { description: 'Error: { statusCode, code, message, details }' } },
        };
      }
    }
  }
  return {
    openapi: '3.0.3',
    info: { title: 'Vigil API', version: '1.0.0', description: 'Send `Authorization: Bearer <JWT or vgl_ API key>` and `X-Org-Id` for JWT sessions.' },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
    paths,
  };
}

const page = `<!doctype html><html><head><meta charset="utf-8"><title>Vigil API docs</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="ui"></div><script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: '/api/docs/openapi.json', dom_id: '#ui' })</script></body></html>`;

function mount(app) {
  const http = app.getHttpAdapter().getInstance();
  let spec;
  http.get('/api/docs/openapi.json', (_req, res) => res.json((spec = spec || buildSpec(app))));
  http.get('/api/docs', (_req, res) => res.set('Content-Security-Policy', "default-src 'self' https://unpkg.com 'unsafe-inline'; img-src 'self' data: https:").type('html').send(page));
}

module.exports = { mount };
