const test = require('node:test');
const assert = require('node:assert/strict');

test('session errors redirect once, without logging out a newer user or a denied user', async t => {
  const api = (await import('../frontend/src/api/axiosClient.js')).default;
  const store = new Map([['token', 'old'], ['user', '{}']]);
  const redirects = [];
  Object.defineProperty(global, 'localStorage', { configurable:true, value:{
    getItem: key => store.get(key), removeItem: key => store.delete(key)
  }});
  global.window = {location:{replace: path => redirects.push(path)}};
  t.after(() => { delete global.localStorage; delete global.window; });
  async function reject(status, error, beforeResponse = () => {}) {
    await assert.rejects(api.get('/cases', { adapter: async config => {
      beforeResponse();
      throw Object.assign(new Error('test response'), {config, response:{status,data:{error}}});
    }}), /test response/);
  }
  await reject(403, 'Access denied');
  assert.equal(store.get('token'), 'old');
  await reject(403, 'Invalid or expired token', () => store.set('token','new'));
  assert.equal(store.get('token'), 'new');
  await reject(403, 'Invalid or expired token');
  assert.equal(store.size, 0);
  assert.deepEqual(redirects, ['/login']);
});
