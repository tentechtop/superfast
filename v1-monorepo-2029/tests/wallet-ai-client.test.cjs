/** Only new AI client; public local fixtures never enter product source. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const babel = require('@babel/core');
const { test } = require('node:test');
const sourcePath = 'packages/wallet-ui/src/aiClient.ts';
let modulePath = process.env.SUPERFAST_AI_CLIENT_MODULE;
if (!modulePath) {
  const work = path.resolve(`.build/ai-client-test-${Date.now()}-${process.pid}`);
  fs.mkdirSync(work, { recursive: true });
  modulePath = path.join(work, 'aiClient.js');
  fs.writeFileSync(
    modulePath,
    babel.transformFileSync(sourcePath, {
      babelrc: false,
      configFile: false,
      presets: ['module:@react-native/babel-preset'],
    }).code,
    { flag: 'wx' },
  );
}
const client = require(path.resolve(modulePath));
const key = 'LOCAL_TEST_ONLY_API_KEY_0123456789';
const selectedModel = 'public-text-fixture-model';
const config = (changes = {}) => ({
  endpoint: 'https://public-fixture.invalid',
  apiKey: key,
  model: selectedModel,
  effort: 'default',
  ...changes,
});
const messages = [{ role: 'user', content: 'Explain this public test message.' }];
const reply = (changes = {}) => ({
  model: selectedModel,
  choices: [
    {
      finish_reason: 'stop',
      message: { role: 'assistant', content: 'Actual public HTTP fixture response.' },
    },
  ],
  ...changes,
});
function responseTransport(value, status = 200) {
  const calls = [];
  return {
    calls,
    request: async (input) => {
      calls.push(input);
      return { status, body: typeof value === 'string' ? value : JSON.stringify(value) };
    },
    cancel() {},
  };
}
function fixed(error, codes, mod = client) {
  const expected = Array.isArray(codes) ? codes : [codes];
  assert.ok(error instanceof mod.AiClientError);
  assert.ok(expected.includes(error.code), `unexpected fixed code ${error.code}`);
  assert.equal(error.name, 'AiClientError');
  assert.equal(error.message, error.code);
  assert.ok(!error.message.includes(key));
  assert.ok(!error.message.includes('PRIVATE_PROVIDER_EXCEPTION'));
  return true;
}
const rejects = (action, codes, mod = client) =>
  assert.rejects(
    async () => action(),
    (error) => fixed(error, codes, mod),
  );

test('endpoint root policy accepts TLS and precise loopback; rejects credential/query/path/plain external input', async (t) => {
  for (const [input, expected] of [
    ['https://public-fixture.invalid', 'https://public-fixture.invalid'],
    ['https://public-fixture.invalid/v1/', 'https://public-fixture.invalid'],
    ['http://127.0.0.1:8317/v1', 'http://127.0.0.1:8317'],
    ['http://localhost:8317/', 'http://localhost:8317'],
    ['http://[::1]:8317/v1/', 'http://[::1]:8317'],
  ])
    await t.test(input, () => assert.equal(client.normalizeAiEndpoint(input), expected));
  for (const input of [
    'http://public-fixture.invalid',
    'http://127.0.0.2:8317',
    'http://10.0.2.2:8317',
    'http://localhost.public-fixture.invalid',
    'ftp://localhost',
    'file:///tmp/a',
    'https://user:public-password@public-fixture.invalid',
    'https://public-fixture.invalid?x=1',
    'https://public-fixture.invalid#part',
    'https://public-fixture.invalid/v1/models',
    'https://public-fixture.invalid/custom',
    ' https://public-fixture.invalid',
    'https://public-fixture.invalid ',
    '',
    'x'.repeat(2049),
  ])
    await t.test(`refuse ${input.slice(0, 60)}`, () =>
      assert.throws(
        () => client.normalizeAiEndpoint(input),
        (error) => fixed(error, 'CONFIG'),
      ),
    );
});

test('RN locked URL runtime supports the same IPv6 endpoint, without treating Node URL as native proof', () => {
  const rnURLSource = babel.transformFileSync('node_modules/react-native/Libraries/Blob/URL.js', {
    babelrc: false,
    configFile: false,
    presets: ['module:@react-native/babel-preset'],
  }).code;
  const rn = { exports: {} };
  vm.runInNewContext(
    rnURLSource,
    {
      module: rn,
      exports: rn.exports,
      require(name) {
        if (name === './NativeBlobModule') return { __esModule: true, default: null };
        if (name === './URLSearchParams') return { URLSearchParams };
        if (name.startsWith('@babel/runtime/helpers/')) return require(name);
        throw new Error('unexpected URL dependency');
      },
      Object,
      Reflect,
      Array,
      Number,
      String,
      Error,
      TypeError,
      URLSearchParams,
    },
    { filename: 'locked-RN-URL' },
  );
  const mod = { exports: {} };
  vm.runInNewContext(
    fs.readFileSync(modulePath, 'utf8'),
    {
      module: mod,
      exports: mod.exports,
      require(name) {
        if (name.startsWith('@babel/runtime/helpers/')) return require(name);
        throw new Error('unexpected AI client dependency');
      },
      Object,
      Reflect,
      Array,
      Number,
      String,
      JSON,
      Error,
      URL: rn.exports.URL,
    },
    { filename: 'ai-client-with-real-RN-URL-class' },
  );
  assert.equal(mod.exports.normalizeAiEndpoint('http://[::1]:8317/v1'), 'http://[::1]:8317');
});

test('self parsed endpoint grammar rejects ambiguous authorities and preserves exact safe roots', async (t) => {
  for (const [input, expected] of [
    ['HTTPS://Public-Fixture.Invalid:443/v1/', 'https://public-fixture.invalid'],
    ['http://localhost:80', 'http://localhost'],
    ['https://[2001:db8::1]:65535', 'https://[2001:db8::1]:65535'],
  ])
    await t.test(input, () => assert.equal(client.normalizeAiEndpoint(input), expected));
  for (const input of [
    'https://public-fixture.invalid?',
    'https://public-fixture.invalid#',
    'http://localhost:0',
    'https://public-fixture.invalid:65536',
    'https://127.1',
    'https://127.000.0.1',
    'https://256.0.0.1',
    'https://[2001:::1]',
    'https://[1:2:3:4:5:6:7]',
    'https://[1:2:3:4:5:6:7:8::]',
  ])
    await t.test(input, () =>
      assert.throws(
        () => client.normalizeAiEndpoint(input),
        (error) => fixed(error, 'CONFIG'),
      ),
    );
});

test('former request and JSON response size thresholds preserve complete UTF8 content', async (t) => {
  await t.test('request at 128KiB and above both reach transport in full', async () => {
    const baseline = responseTransport(reply());
    await client.sendAiChat(
      config(),
      Array.from({ length: 6 }, () => ({ role: 'user', content: 'x' })),
      baseline,
      17,
    );
    const overhead = Buffer.byteLength(baseline.calls[0].body, 'utf8') - 6;
    const payloadBytes = 131072 - overhead;
    const text = '漢'.repeat(Math.floor(payloadBytes / 3)) + 'x'.repeat(payloadBytes % 3);
    const bounded = Array.from({ length: 6 }, (_, i) => ({
      role: 'user',
      content: text.slice(i * 8000, (i + 1) * 8000),
    }));
    assert.ok(bounded.every((v) => v.content.length > 0 && v.content.length <= 8000));
    const accepted = responseTransport(reply());
    await client.sendAiChat(config(), bounded, accepted, 18);
    assert.equal(Buffer.byteLength(accepted.calls[0].body, 'utf8'), 131072);
    const excessive = bounded.map((v) => ({ ...v }));
    excessive[5].content += 'x';
    const larger = responseTransport(reply());
    await client.sendAiChat(config(), excessive, larger, 19);
    assert.equal(Buffer.byteLength(larger.calls[0].body, 'utf8'), 131073);
    assert.deepEqual(JSON.parse(larger.calls[0].body).messages.slice(1), excessive);
  });
  await t.test(
    'valid surrogate pairs fit byte budget rather than being counted twice',
    async () => {
      const transport = responseTransport(reply());
      await client.sendAiChat(
        config(),
        Array.from({ length: 8 }, () => ({ role: 'user', content: '😀'.repeat(4000) })),
        transport,
        20,
      );
      assert.ok(Buffer.byteLength(transport.calls[0].body, 'utf8') < 131072);
    },
  );
  await t.test('JSON at 1MiB and above both retain the complete model list', async () => {
    const overhead = Buffer.byteLength(JSON.stringify({ data: [], padding: '' }), 'utf8');
    const payloadBytes = 1048576 - overhead;
    const padding = '漢'.repeat(Math.floor(payloadBytes / 3)) + 'x'.repeat(payloadBytes % 3);
    const exact = JSON.stringify({ data: [], padding });
    assert.equal(Buffer.byteLength(exact, 'utf8'), 1048576);
    assert.ok(exact.length < 1048576);
    assert.deepEqual(await client.listAiModels(config(), responseTransport(exact), 21), []);
    const excessive = JSON.stringify({ data: [], padding: padding + 'x' });
    assert.equal(Buffer.byteLength(excessive, 'utf8'), 1048577);
    assert.ok(excessive.length < 1048576);
    assert.deepEqual(await client.listAiModels(config(), responseTransport(excessive), 22), []);
  });
});

test('exact config/message host shapes reject accessors, inherited fields and secrets before any transport', async (t) => {
  for (const mode of ['extra', 'symbol', 'getter', 'prototype', 'missing'])
    await t.test(mode, async () => {
      let value = config();
      if (mode === 'extra') value.trusted = true;
      if (mode === 'symbol') value[Symbol('private')] = true;
      if (mode === 'getter')
        Object.defineProperty(value, 'apiKey', {
          enumerable: true,
          get() {
            assert.fail('accessor was evaluated');
          },
        });
      if (mode === 'prototype') value = Object.create(value);
      if (mode === 'missing') delete value.effort;
      const transport = responseTransport(reply());
      await rejects(() => client.sendAiChat(value, messages, transport, 1), 'CONFIG');
      assert.equal(transport.calls.length, 0);
    });
  for (const content of [
    key,
    `API value ${key}`,
    `private_key: ${'a'.repeat(64)}`,
    `私钥 = 0x${'b'.repeat(64)}`,
    'mnemonic: public fake word list',
    '助记词: public fixture only',
  ])
    await t.test(`secret input ${content.slice(0, 18)}`, async () => {
      const transport = responseTransport(reply());
      await rejects(
        () => client.sendAiChat(config(), [{ role: 'user', content }], transport, 2),
        'SECRET_INPUT',
      );
      assert.equal(transport.calls.length, 0);
    });
  const transport = responseTransport(reply());
  await rejects(
    () =>
      client.sendAiChat(config(), [{ role: 'system', content: 'caller override' }], transport, 3),
    'MESSAGES',
  );
  assert.equal(transport.calls.length, 0);
});

test('message budgets and invalid IDs stop locally, with copied content and no body credential', async (t) => {
  const cases = [
    [],
    [{ role: 'user', content: ' ' }],
    [{ role: 'assistant', content: 'not a new user question' }],
  ];
  for (const history of [
    [{ role: 'user', content: 'x'.repeat(8001) }],
    Array.from({ length: 33 }, () => ({ role: 'user', content: 'valid text' })),
    Array.from({ length: 9 }, () => ({ role: 'user', content: 'x'.repeat(8000) })),
    Array.from({ length: 3 }, () => ({ role: 'user', content: 'x' + '\u0001'.repeat(7999) })),
  ]) {
    await t.test(`full history ${history.length}/${history[0].content.length}`, async () => {
      const transport = responseTransport(reply());
      await client.sendAiChat(config(), history, transport, 4);
      assert.deepEqual(JSON.parse(transport.calls[0].body).messages.slice(1), history);
    });
  }
  for (let i = 0; i < cases.length; i++)
    await t.test(`budget ${i}`, async () => {
      const transport = responseTransport(reply());
      await rejects(() => client.sendAiChat(config(), cases[i], transport, 4), 'MESSAGES');
      assert.equal(transport.calls.length, 0);
    });
  for (const id of [0, -1, 0.5, NaN, Infinity, 2147483648])
    await t.test(`id ${id}`, async () => {
      const transport = responseTransport(reply());
      await rejects(() => client.sendAiChat(config(), messages, transport, id), 'CONFIG');
      assert.equal(transport.calls.length, 0);
    });
  const original = config(),
    history = [
      { role: 'user', content: 'first' },
      { role: 'assistant', content: 'prior actual text' },
      { role: 'user', content: 'second' },
    ];
  const transport = responseTransport(reply());
  const pending = client.sendAiChat(original, history, transport, 5);
  original.apiKey = 'CHANGED_PUBLIC_FIXTURE_ONLY';
  history[2].content = 'changed after request';
  await pending;
  const sent = transport.calls[0],
    body = JSON.parse(sent.body);
  assert.equal(sent.apiKey, key);
  assert.equal(sent.id, 5);
  assert.deepEqual(body.messages.slice(1), [
    { role: 'user', content: 'first' },
    { role: 'assistant', content: 'prior actual text' },
    { role: 'user', content: 'second' },
  ]);
  assert.ok(!sent.body.includes(key));
});

test('model list is actual bounded data, has no screenshot fallback and rejects secret IDs', async (t) => {
  for (const count of [129, 4096, 4097, 50000]) {
    await t.test(`complete ${count}-item actual list remains selectable`, async () => {
      const data = Array.from({ length: count }, (_, i) => ({ id: `public-text-${i}` }));
      const models = await client.listAiModels(config(), responseTransport({ data }), 6);
      assert.equal(models.length, count);
      assert.deepEqual(
        models,
        data.map((item) => item.id),
      );
      assert.equal(models.at(-1), `public-text-${count - 1}`);
    });
  }
  await t.test(
    'late duplicate or secret past the visible first page rejects the whole list',
    async () => {
      const data = Array.from({ length: 129 }, (_, i) => ({ id: `public-text-${i}` }));
      data[128] = data[0];
      await rejects(
        () => client.listAiModels(config(), responseTransport({ data }), 6),
        'RESPONSE',
      );
      data[128] = { id: key };
      await rejects(
        () => client.listAiModels(config(), responseTransport({ data }), 6),
        'SECRET_INPUT',
      );
    },
  );
  const actual = responseTransport({
    data: [{ id: selectedModel }, { id: 'public-image-fixture' }],
  });
  assert.deepEqual(await client.listAiModels(config({ model: '' }), actual, 6), [
    selectedModel,
    'public-image-fixture',
  ]);
  assert.deepEqual(
    actual.calls.map((v) => ({ url: v.url, method: v.method, body: v.body })),
    [{ url: 'https://public-fixture.invalid/v1/models', method: 'GET', body: '' }],
  );
  for (const [name, value, code] of [
    ['empty actual list', { data: [] }, null],
    ['missing data', {}, 'RESPONSE'],
    ['duplicate', { data: [{ id: selectedModel }, { id: selectedModel }] }, 'RESPONSE'],
    ['invalid ID grammar', { data: [{ id: 'model with spaces' }] }, 'MODEL'],
  ])
    await t.test(name, async () => {
      const transport = responseTransport(value);
      if (code === null) assert.deepEqual(await client.listAiModels(config(), transport, 7), []);
      else await rejects(() => client.listAiModels(config(), transport, 7), code);
      assert.equal(transport.calls.length, 1);
    });
  await t.test('configured API key is never a displayed provider model ID', async () => {
    await rejects(
      () => client.listAiModels(config(), responseTransport({ data: [{ id: key }] }), 8),
      ['SECRET_INPUT', 'RESPONSE', 'MODEL'],
    );
  });
  await t.test(
    'configured API key is never included as selected model in request body',
    async () => {
      const transport = responseTransport(reply({ model: key }));
      await rejects(
        () => client.sendAiChat(config({ model: key }), messages, transport, 9),
        ['SECRET_INPUT', 'CONFIG', 'MODEL'],
      );
      assert.equal(transport.calls.length, 0);
    },
  );
});

test('complete assistant text only: no tools, incomplete results, provider errors or secret echoes', async (t) => {
  const malformed = [
    [null, 'RESPONSE'],
    [{}, 'MODEL'],
    [reply({ choices: [] }), 'RESPONSE'],
    [
      reply({
        choices: [{ finish_reason: 'length', message: { role: 'assistant', content: 'partial' } }],
      }),
      'INCOMPLETE',
    ],
    [
      reply({
        choices: [{ finish_reason: 'stop', message: { role: 'user', content: 'wrong role' } }],
      }),
      'RESPONSE',
    ],
    [
      reply({
        choices: [
          {
            finish_reason: 'stop',
            message: { role: 'assistant', content: 'tool', tool_calls: [{ id: 'call-public' }] },
          },
        ],
      }),
      'RESPONSE',
    ],
    [
      reply({
        choices: [
          {
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: 'function',
              function_call: { name: 'transfer' },
            },
          },
        ],
      }),
      'RESPONSE',
    ],
    [
      reply({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '' } }] }),
      'RESPONSE',
    ],
    [
      reply({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: key } }] }),
      'SECRET_INPUT',
    ],
    [reply({ model: 'different-public-model' }), 'MODEL_MISMATCH'],
    ['{invalid-json', 'RESPONSE'],
    ['x'.repeat(1048577), 'RESPONSE'],
  ];
  for (let i = 0; i < malformed.length; i++)
    await t.test(`reply boundary ${i}`, async () => {
      const transport = responseTransport(malformed[i][0]);
      await rejects(() => client.sendAiChat(config(), messages, transport, 10), malformed[i][1]);
      assert.equal(transport.calls.length, 1);
    });
  await t.test('provider non200 body is not parsed or exposed', async () => {
    const transport = responseTransport(`PRIVATE_PROVIDER_EXCEPTION:${key}`, 401);
    await assert.rejects(
      () => client.sendAiChat(config(), messages, transport, 11),
      (error) => {
        fixed(error, 'HTTP');
        assert.equal(error.status, 401);
        return true;
      },
    );
    assert.equal(transport.calls.length, 1);
  });
});

test('all effort values are exact and provider refusal never triggers downgrade/retry', async (t) => {
  for (const effort of ['default', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
    await t.test(effort, async () => {
      const transport = responseTransport('PRIVATE_PROVIDER_EXCEPTION', 400);
      await rejects(() => client.sendAiChat(config({ effort }), messages, transport, 12), 'HTTP');
      assert.equal(transport.calls.length, 1);
      const body = JSON.parse(transport.calls[0].body);
      if (effort === 'default') assert.equal(Object.hasOwn(body, 'reasoning_effort'), false);
      else assert.equal(body.reasoning_effort, effort);
      assert.equal(body.stream, false);
      assert.equal(body.store, false);
      assert.equal(Object.hasOwn(body, 'max_completion_tokens'), false);
      assert.equal(Object.hasOwn(body, 'tools'), false);
      assert.equal(Object.hasOwn(body, 'functions'), false);
    });
});

test('complete replies above former 32000-character and 1MiB thresholds remain exact and reusable in history', async () => {
  const full = 'PUBLIC 汉🌐\n'.repeat(180000);
  const value = reply({
    choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: full } }],
  });
  const result = await client.sendAiChat(config(), messages, responseTransport(value), 91);
  assert.equal(result.text, full);
  const followup = responseTransport(reply());
  await client.sendAiChat(
    config(),
    [...messages, { role: 'assistant', content: full }, { role: 'user', content: 'next' }],
    followup,
    92,
  );
  assert.equal(JSON.parse(followup.calls[0].body).messages[2].content, full);
  const secretAtEnd = reply({
    choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: full + key } }],
  });
  await rejects(
    () => client.sendAiChat(config(), messages, responseTransport(secretAtEnd), 93),
    'SECRET_INPUT',
  );
});

test('new pure-client network and cancellation error categories stay fixed', async (t) => {
  for (const code of ['CANCELLED', 'TIMEOUT', 'UNAVAILABLE'])
    await t.test(code, async () => {
      const transport = {
        async request() {
          throw new client.AiClientError(code);
        },
        cancel() {},
      };
      await rejects(() => client.sendAiChat(config(), messages, transport, 13), code);
    });
  await rejects(
    () =>
      client.sendAiChat(
        config(),
        messages,
        {
          async request() {
            throw new Error(`PRIVATE_PROVIDER_EXCEPTION:${key}`);
          },
          cancel() {},
        },
        14,
      ),
    'NETWORK',
  );
});

test('transport error mapping only returns fresh fixed whitelisted errors without external getters', async (t) => {
  const cases = [
    [
      'known mutable message',
      () => {
        const error = new client.AiClientError('TIMEOUT', 408);
        error.message = `PRIVATE_PROVIDER_EXCEPTION:${key}`;
        error.name = key;
        return error;
      },
      'TIMEOUT',
      408,
    ],
    [
      'unknown mutable code',
      () => {
        const error = new client.AiClientError('TIMEOUT');
        error.code = key;
        return error;
      },
      'NETWORK',
      undefined,
    ],
    [
      'code accessor',
      () => {
        const error = new client.AiClientError('TIMEOUT');
        Object.defineProperty(error, 'code', {
          get() {
            assert.fail('code getter executed');
          },
        });
        return error;
      },
      'NETWORK',
      undefined,
    ],
    [
      'status accessor',
      () => {
        const error = new client.AiClientError('TIMEOUT');
        Object.defineProperty(error, 'status', {
          get() {
            assert.fail('status getter executed');
          },
        });
        return error;
      },
      'TIMEOUT',
      undefined,
    ],
    ['foreign shaped error', () => ({ code: 'TIMEOUT', message: key }), 'NETWORK', undefined],
  ];
  for (const [name, makeError, code, status] of cases)
    await t.test(name, async () => {
      const external = makeError();
      const transport = {
        async request() {
          throw external;
        },
        cancel() {},
      };
      await assert.rejects(
        () => client.sendAiChat(config(), messages, transport, 23),
        (error) => {
          fixed(error, code);
          assert.notEqual(error, external);
          assert.equal(error.status, status);
          return true;
        },
      );
    });
});

test('real localhost HTTP captures exact route/header/body; Node transport does not substitute for Android acceptance', async () => {
  const seen = [];
  const server = http.createServer((request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      seen.push({
        method: request.method,
        url: request.url,
        authorization: request.headers.authorization,
        body,
      });
      response.setHeader('Content-Type', 'application/json');
      if (request.url === '/v1/models')
        response.end(JSON.stringify({ data: [{ id: selectedModel }] }));
      else if (request.url === '/v1/chat/completions') response.end(JSON.stringify(reply()));
      else {
        response.statusCode = 404;
        response.end('not a product fixture route');
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const active = new Map();
  const transport = {
    request(input) {
      return new Promise((resolve, reject) => {
        const request = http.request(
          input.url,
          {
            method: input.method,
            headers: {
              Authorization: `Bearer ${input.apiKey}`,
              ...(input.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
            },
          },
          (response) => {
            const chunks = [];
            response.on('data', (chunk) => chunks.push(chunk));
            response.on('end', () => {
              active.delete(input.id);
              resolve({
                status: response.statusCode,
                body: Buffer.concat(chunks).toString('utf8'),
              });
            });
          },
        );
        active.set(input.id, request);
        request.on('error', (error) => {
          active.delete(input.id);
          reject(error);
        });
        request.end(input.body);
      });
    },
    cancel(id) {
      active.get(id)?.destroy(new client.AiClientError('CANCELLED'));
    },
  };
  try {
    const chosen = config({ endpoint: origin + '/v1/' });
    assert.deepEqual(await client.listAiModels(chosen, transport, 15), [selectedModel]);
    assert.deepEqual(await client.sendAiChat(chosen, messages, transport, 16), {
      text: 'Actual public HTTP fixture response.',
      responseModel: selectedModel,
    });
    assert.equal(seen.length, 2);
    assert.deepEqual(
      seen.map((v) => [v.method, v.url]),
      [
        ['GET', '/v1/models'],
        ['POST', '/v1/chat/completions'],
      ],
    );
    assert.ok(seen.every((v) => v.authorization === `Bearer ${key}`));
    assert.ok(seen.every((v) => !v.url.includes(key) && !v.body.includes(key)));
    const body = JSON.parse(seen[1].body);
    assert.equal(body.model, selectedModel);
    assert.deepEqual(body.messages.slice(1), messages);
    assert.equal(body.messages[0].role, 'system');
    assert.equal(body.stream, false);
    assert.equal(body.store, false);
    assert.equal(Object.hasOwn(body, 'tools'), false);
    assert.equal(Object.hasOwn(body, 'functions'), false);
  } finally {
    for (const request of active.values()) request.destroy();
    await new Promise((resolve) => server.close(resolve));
  }
});
