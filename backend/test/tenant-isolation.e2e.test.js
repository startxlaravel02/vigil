// Needs a running API with the demo seed: API_URL=http://localhost:4000 npm test
const API = process.env.API_URL;
const run = API ? describe : describe.skip;

async function call(path, { token, org, method = 'GET', body } = {}) {
  const res = await fetch(`${API}/api/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(org ? { 'x-org-id': org } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

run('tenant isolation', () => {
  let demo;
  let outsider;
  beforeAll(async () => {
    const login = await call('/auth/login', { method: 'POST', body: { email: 'demo@vigil.local', password: 'Demo@12345' } });
    const me = await call('/me', { token: login.json.accessToken });
    demo = { token: login.json.accessToken, org: me.json.organizations[0].id };
    const reg = await call('/auth/register', { method: 'POST', body: { name: 'Outsider', email: `out-${Date.now()}@t.local`, password: 'Passw0rd!xyz' } });
    outsider = { token: reg.json.accessToken };
  });

  test('members can read their own monitors', async () => {
    const res = await call('/monitors', demo);
    expect(res.status).toBe(200);
    expect(res.json.data.length).toBeGreaterThan(0);
  });

  test('a non-member cannot read another organisation by sending its id', async () => {
    const res = await call('/monitors', { ...outsider, org: demo.org });
    expect([403, 404]).toContain(res.status);
  });

  test('a non-member cannot fetch a known monitor id', async () => {
    const list = await call('/monitors', demo);
    const res = await call(`/monitors/${list.json.data[0].id}`, { ...outsider, org: demo.org });
    expect([403, 404]).toContain(res.status);
  });

  test('requests without a token are rejected', async () => {
    expect((await call('/monitors')).status).toBe(401);
  });
});
