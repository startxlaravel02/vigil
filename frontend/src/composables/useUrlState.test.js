import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createApp, nextTick } from 'vue';
import { useUrlState } from './useUrlState';

async function setup(query = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { template: '<i/>' } }] });
  router.push({ path: '/', query });
  await router.isReady();
  let api;
  const app = createApp({ setup() { api = useUrlState({ q: '', page: 1, unread: false }); return () => null; } });
  app.use(router).mount(document.createElement('div'));
  return { router, api };
}

describe('useUrlState', () => {
  it('reads typed values from the query string', async () => {
    const { api } = await setup({ q: 'api', page: '3', unread: '1' });
    expect(api.state).toMatchObject({ q: 'api', page: 3, unread: true });
  });
  it('writes only non-default values back to the URL', async () => {
    const { api, router } = await setup();
    api.state.q = 'down';
    await nextTick();
    await new Promise((r) => setTimeout(r, 20));
    expect(router.currentRoute.value.query).toEqual({ q: 'down' });
  });
});
