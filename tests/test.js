// Zero-dependency unit tests for DisasterLens (run with: node tests/test.js)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const handler = require('../api/ai.js');

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(obj) { this.body = obj; return this; },
  };
}

async function testApi() {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevModel = process.env.GEMINI_MODEL;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;

  try {
    let res = mockRes();
    await handler({ method: 'GET' }, res);
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.body.ok, true);
    assert.strictEqual(res.body.configured, false);

    res = mockRes();
    await handler({ method: 'PUT' }, res);
    assert.strictEqual(res.statusCode, 405);
    assert.strictEqual(res.body.error.code, 'method_not_allowed');

    res = mockRes();
    await handler({ method: 'POST', body: { action: 'assess' } }, res);
    assert.strictEqual(res.statusCode, 500);
    assert.strictEqual(res.body.error.code, 'missing_key');

    process.env.GEMINI_API_KEY = 'test-key';

    res = mockRes();
    await handler({ method: 'POST', body: 'not-json' }, res);
    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(res.body.error.code, 'bad_request');

    res = mockRes();
    await handler({ method: 'POST', body: { action: 'assess', image: { mimeType: 'image/gif', data: 'abc' } } }, res);
    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(res.body.error.code, 'bad_image');

    res = mockRes();
    await handler({ method: 'POST', body: { action: 'assess', image: { mimeType: 'image/jpeg', data: 'A'.repeat(3500001) } } }, res);
    assert.strictEqual(res.statusCode, 413);
    assert.strictEqual(res.body.error.code, 'image_too_large');

    res = mockRes();
    await handler({ method: 'POST', body: { action: 'briefing', incidents: [] } }, res);
    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(res.body.error.code, 'bad_request');

    // Mocked Gemini: model_not_found fallback -> 200, rate_limit -> 429, blocked -> 422, bad_json -> 502
    const origFetch = global.fetch;
    try {
      let calls = 0;
      global.fetch = async () => {
        calls++;
        if (calls === 1) return { ok: false, status: 404, json: async () => ({ error: { message: 'model not found' } }) };
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    disaster_type: 'flood',
                    summary: 'Flooded street.',
                    severity: 'high',
                    confidence: 1.5,
                    counts: { people: -2, buildings: 10, vehicles: 1 },
                    visible_damage: ['Road flooded'],
                    access_issues: ['Main road blocked'],
                    recommendations: [{ action: 'Deploy boats', reason: 'Water blocks road' }],
                    limitations: 'Depth unknown.',
                  }),
                }],
              },
            }],
          }),
        };
      };
      res = mockRes();
      await handler({ method: 'POST', body: { action: 'assess', image: { mimeType: 'image/jpeg', data: 'A'.repeat(120) } } }, res);
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.model, 'gemini-3.7-flash');
      assert.strictEqual(res.body.result.confidence, 1);
      assert.strictEqual(res.body.result.counts.people, 0);

      global.fetch = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'quota' } }) });
      res = mockRes();
      await handler({ method: 'POST', body: { action: 'briefing', incidents: [{ title: 'T1', severity: 'high', people: 2, buildings: 1 }] } } }, res);
      assert.strictEqual(res.statusCode, 429);
      assert.strictEqual(res.body.error.code, 'rate_limit');

      global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ promptFeedback: { blockReason: 'SAFETY' } }) });
      res = mockRes();
      await handler({ method: 'POST', body: { action: 'assess', image: { mimeType: 'image/jpeg', data: 'A'.repeat(120) } } }, res);
      assert.strictEqual(res.statusCode, 422);
      assert.strictEqual(res.body.error.code, 'blocked');

      global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'not-json' }] } }] }) });
      res = mockRes();
      await handler({ method: 'POST', body: { action: 'assess', image: { mimeType: 'image/jpeg', data: 'A'.repeat(120) } } }, res);
      assert.strictEqual(res.statusCode, 502);
      assert.strictEqual(res.body.error.code, 'bad_json');
    } finally {
      global.fetch = origFetch;
    }
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    else delete process.env.GEMINI_API_KEY;
    if (prevModel !== undefined) process.env.GEMINI_MODEL = prevModel;
    else delete process.env.GEMINI_MODEL;
  }
}

function testFrontendHelpers() {
  const code = fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8');
  const elements = {};
  const makeEl = (id) => ({
    id, hidden: false, disabled: false, textContent: '', innerHTML: '', value: '', checked: false,
    className: '', files: [], src: '', href: '', attributes: {},
    addEventListener() {}, removeAttribute() {}, getAttribute() { return null; },
    closest() { return null; }, reset() {}, scrollIntoView() {}, remove() {}, click() {},
  });
  const sandbox = {
    console, Math, Number, String, Array, Object, Date, JSON, Error, Promise, encodeURIComponent,
    setTimeout, clearTimeout,
    Blob: class Blob { constructor(parts, opts) { this.parts = parts; this.type = opts.type; } },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    document: {
      getElementById: (id) => elements[id] || (elements[id] = makeEl(id)),
      addEventListener() {},
      createElement: (tag) => makeEl(tag),
      body: { appendChild() {} },
    },
    window: {},
    fetch: async () => ({ status: 500, json: async () => ({ ok: false, error: { code: 'missing_key', message: 'missing' } }) }),
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  assert.strictEqual(sandbox.parseCoord('13.0827', -90, 90), 13.0827);
  assert.strictEqual(sandbox.parseCoord('-33.8688', -90, 90), -33.8688);
  assert.strictEqual(sandbox.parseCoord('91', -90, 90), null);
  assert.strictEqual(sandbox.parseCoord('abc', -90, 90), null);

  assert.strictEqual(sandbox.csvCell(-33.8688), '"-33.8688"');
  assert.strictEqual(sandbox.csvCell('=SUM(A1)'), '"\'=SUM(A1)"');
  assert.strictEqual(sandbox.esc('<script>"&\''), '&lt;script&gt;&quot;&amp;&#39;');

  const p = sandbox.computePriority({ severity: 'high', counts: { people: 2, buildings: 3 }, access_issues: ['blocked'] }, false);
  assert.strictEqual(p.score, 43);
  assert.strictEqual(p.level, 'High');
}

(async () => {
  await testApi();
  testFrontendHelpers();
  console.log('ALL_TESTS_PASSED');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
