const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  createWork,
  emptyAgentData,
  runWork,
  decideMemory,
  parseAgentData,
  requirePublicData,
  safeSourceUrl,
} = require('../.build/shared/wallet-ui/src/agentWork.js');
const config = {
  endpoint: 'https://api.openai.com',
  apiKey: 'public-api-key-fixture',
  model: 'public-model-1',
  effort: 'default',
};
const response = (output, extra = {}) => ({
  status: 200,
  body: JSON.stringify({ status: 'completed', model: config.model, output, ...extra }),
});
const call = (id, name, args) => ({
  type: 'function_call',
  status: 'completed',
  call_id: id,
  name,
  arguments: JSON.stringify(args),
});
const message = (text, annotations = []) => ({
  type: 'message',
  role: 'assistant',
  status: 'completed',
  content: [{ type: 'output_text', text, annotations }],
});
function setup(responses, prompt = '整理本地资料', chosen = config, initial) {
  let data = initial ?? createWork(emptyAgentData(), chosen, prompt, 'work-public-1', []);
  let foreground = true,
    nextId = 0;
  const requests = [],
    commits = [];
  const options = {
    data,
    taskId: 'work-public-1',
    config: chosen,
    transport: {
      async request(request) {
        requests.push(request);
        assert.ok(!request.body.includes(chosen.apiKey));
        if (!responses.length) throw Error('unexpected request');
        const r = responses.shift();
        return typeof r === 'function' ? r(request) : r;
      },
      cancel() {},
    },
    nextRequestId: () => ++nextId,
    current: () => foreground,
    async save(next) {
      data = { ...next, revision: data.revision + 1 };
      parseAgentData(JSON.stringify(data));
      commits.push(structuredClone(data));
      return data;
    },
    status() {},
  };
  return {
    options,
    requests,
    commits,
    read: () => data,
    pause: () => {
      foreground = false;
    },
  };
}
test('real tool loop reads app memory, saves work, retains complete text and click-safe sources', async () => {
  const initial = createWork(
    {
      ...emptyAgentData(),
      memories: [
        {
          id: 'memory-public',
          title: '公开资料',
          content: '公开项目目标',
          updatedAt: '2026-10-15',
        },
      ],
    },
    config,
    '搜索并整理资料',
    'work-public-1',
    [],
  );
  const large = '完整结果'.repeat(100000);
  const s = setup(
    [
      response([
        {
          type: 'web_search_call',
          status: 'completed',
          action: {
            type: 'search',
            sources: [{ type: 'url', url: 'https://example.com/source', title: '公开来源' }],
          },
        },
        call('call-1', 'memory_list', {}),
      ]),
      response([call('call-2', 'memory_read', { id: 'memory-public' })]),
      response([
        call('call-3', 'work_note', {
          title: '资料与待办',
          content: '1. 核对来源\n2. 整理公开资料',
        }),
      ]),
      response([
        message(large, [
          {
            type: 'url_citation',
            url: 'https://example.com/source',
            title: '公开来源',
            start_index: 0,
            end_index: 4,
          },
        ]),
      ]),
    ],
    undefined,
    config,
    initial,
  );
  const data = await runWork(s.options),
    task = data.tasks[0];
  assert.equal(task.status, 'completed');
  assert.equal(task.messages.at(-1).content, large);
  assert.equal(task.notes.length, 1);
  assert.equal(task.sources.length, 1);
  assert.equal(task.sources[0].url, 'https://example.com/source');
  assert.equal(s.requests.length, 4);
  assert.equal(s.commits.length, 7);
  const first = JSON.parse(s.requests[0].body);
  assert.equal(first.tool_choice.type, 'web_search');
  assert.equal(first.store, false);
  const later = JSON.parse(s.requests[2].body);
  assert.equal(later.tool_choice, 'auto');
  assert.ok(
    later.input.some((i) => i.type === 'function_call_output' && i.output.includes('公开项目目标')),
  );
});
test('proposed memory never commits without user confirmation; approval and refusal survive reload', async () => {
  const s = setup([
    response([
      call('memory-call', 'propose_memory', {
        title: '偏好',
        content: '工作成果使用中文',
        memoryId: null,
      }),
    ]),
  ]);
  const pending = await runWork(s.options);
  assert.equal(pending.memories.length, 0);
  assert.equal(pending.tasks[0].status, 'awaiting_confirmation');
  const restored = parseAgentData(JSON.stringify(pending));
  const approved = decideMemory(restored, 'work-public-1', true);
  assert.equal(approved.memories.length, 1);
  assert.equal(approved.tasks[0].status, 'paused');
  assert.equal(approved.tasks[0].proposal, null);
  assert.equal(JSON.parse(approved.tasks[0].input.at(-1).output).status, 'saved');
  const declined = decideMemory(restored, 'work-public-1', false);
  assert.equal(declined.memories.length, 0);
  assert.equal(JSON.parse(declined.tasks[0].input.at(-1).output).status, 'declined');
  assert.throws(() => decideMemory(approved, 'work-public-1', true));
});
test('lost save acknowledgement resumes a durable pending local call once, before another model request', async () => {
  const first = setup([
    response([call('note-1', 'work_note', { title: '成果', content: '公开检查清单' })]),
  ]);
  const realSave = first.options.save;
  let cut = true;
  first.options.save = async (next) => {
    const saved = await realSave(next);
    if (cut) {
      cut = false;
      throw Error('lost ACK');
    }
    return saved;
  };
  await assert.rejects(runWork(first.options));
  const durable = parseAgentData(JSON.stringify(first.read()));
  assert.equal(durable.tasks[0].waiting.id, 'note-1');
  assert.equal(durable.tasks[0].notes.length, 0);
  const resumed = setup([response([message('已整理并保存')])], undefined, config, durable);
  const result = await runWork(resumed.options);
  assert.equal(result.tasks[0].notes.length, 1);
  assert.equal(result.tasks[0].status, 'completed');
  assert.equal(JSON.parse(resumed.requests[0].body).input.at(-1).type, 'function_call_output');
});
test('pause discards late HTTP responses without accepting a tool or pretending completion', async () => {
  let s;
  s = setup([
    () => {
      s.pause();
      return response([call('late', 'work_note', { title: '迟到', content: '不能保存' })]);
    },
  ]);
  await assert.rejects(runWork(s.options), (e) => e.code === 'CANCELLED');
  assert.equal(s.read().tasks[0].notes.length, 0);
  assert.equal(s.commits.length, 0);
});
test('budget pause preserves the full chain and continuation does not replay previous tool results', async () => {
  const responses = Array.from({ length: 4 }, (_, i) =>
    response([call('list-' + i, 'memory_list', {})]),
  );
  const s = setup(responses);
  const paused = await runWork(s.options);
  assert.equal(paused.tasks[0].status, 'paused');
  assert.equal(paused.tasks[0].waiting, null);
  assert.equal(paused.tasks[0].input.filter((i) => i.type === 'function_call_output').length, 4);
  const resumed = setup(
    [response([message('继续后完成')])],
    undefined,
    config,
    parseAgentData(JSON.stringify(paused)),
  );
  const done = await runWork(resumed.options);
  assert.equal(done.tasks[0].status, 'completed');
  assert.equal(resumed.requests.length, 1);
});
test('unsupported search, unknown signing tools, wrong models and incomplete responses are explicit failures', async () => {
  const unsupported = setup([], '请搜索网络', { ...config, endpoint: 'https://custom.example' });
  await assert.rejects(runWork(unsupported.options), (e) => e.code === 'SEARCH_UNAVAILABLE');
  assert.equal(unsupported.requests.length, 0);
  for (const [r, code] of [
    [response([call('bad', 'transfer_funds', { amount: '10' })]), 'RESPONSE'],
    [response([message('bad')], { model: 'another-model' }), 'MODEL_MISMATCH'],
    [response([message('partial')], { status: 'incomplete' }), 'INCOMPLETE'],
    [{ status: 403, body: 'provider secret error must not surface' }, 'HTTP'],
    [
      response([
        message('link', [{ type: 'url_citation', title: 'bad', url: 'javascript:alert(1)' }]),
      ]),
      'RESPONSE',
    ],
  ]) {
    const s = setup([r]);
    await assert.rejects(
      runWork(s.options),
      (e) => e.code === code && !e.message.includes('provider secret'),
    );
    assert.equal(s.commits.length, 0);
  }
});
test('credentials and wallet recovery strings cannot enter inputs, tools, results, or persistent notes', async () => {
  assert.throws(
    () => createWork(emptyAgentData(), config, 'Key: ' + config.apiKey, 'work-public-1', []),
    (e) => e.code === 'SECRET_INPUT',
  );
  assert.throws(
    () => requirePublicData({ nested: { content: '助记词: public test' } }),
    (e) => e.code === 'SECRET_INPUT',
  );
  const s = setup([
    response([call('secret', 'work_note', { title: '秘密', content: 'echo ' + config.apiKey })]),
  ]);
  await assert.rejects(runWork(s.options), (e) => e.code === 'SECRET_INPUT');
  assert.equal(s.commits.length, 0);
  const bad = createWork(emptyAgentData(), config, '公开工作', 'work-public-1', []);
  bad.revision = 1;
  bad.tasks[0].notes.push({ id: 'x', title: 'x', content: 'sk-public-fixture-secret' });
  assert.throws(() => parseAgentData(JSON.stringify(bad)));
});
test('decoded function arguments cannot hide a credential with nested JSON escaping before a checkpoint', async () => {
  const escaped = config.apiKey
    .split('')
    .map((c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
    .join('');
  const item = call('escaped-key', 'work_note', {});
  item.arguments = '{"title":"public","content":"' + escaped + '"}';
  const s = setup([response([item])]);
  await assert.rejects(runWork(s.options), (e) => e.code === 'SECRET_INPUT');
  assert.equal(s.commits.length, 0);
});
test('unlabelled public BIP39 mnemonic fixtures are blocked from model context and persisted memory', () => {
  const fixture = Array(11).fill('abandon').concat('about').join(' ');
  assert.throws(
    () => requirePublicData(fixture),
    (e) => e.code === 'SECRET_INPUT',
  );
  assert.throws(
    () => createWork(emptyAgentData(), config, fixture, 'work-public-1', []),
    (e) => e.code === 'SECRET_INPUT',
  );
  assert.doesNotThrow(() => requirePublicData('请读取我的公开工作笔记并整理成待办。'));
});
test('memory edits bind an existing ID and a resumed task keeps the original provider/model', async () => {
  const s = setup([
    response([
      call('edit', 'propose_memory', { title: '不存在', content: '不能更新', memoryId: 'missing' }),
    ]),
    response([message('记忆不存在')]),
  ]);
  const result = await runWork(s.options);
  assert.equal(result.memories.length, 0);
  assert.equal(result.tasks[0].proposal, null);
  const mismatch = setup([], undefined, { ...config, model: 'changed-model' }, result);
  await assert.rejects(runWork(mismatch.options), (e) => e.code === 'CONFIG');
});
test('custom compatible provider uses actual function messages; no hosted search is advertised', async () => {
  const chosen = { ...config, endpoint: 'https://custom.example' };
  const s = setup(
    [
      {
        status: 200,
        body: JSON.stringify({
          model: chosen.model,
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'local',
                    type: 'function',
                    function: { name: 'memory_list', arguments: '{}' },
                  },
                ],
              },
            },
          ],
        }),
      },
      {
        status: 200,
        body: JSON.stringify({
          model: chosen.model,
          choices: [
            { finish_reason: 'stop', message: { role: 'assistant', content: '没有已保存记忆' } },
          ],
        }),
      },
    ],
    '读取记忆',
    chosen,
  );
  const data = await runWork(s.options);
  assert.equal(data.tasks[0].status, 'completed');
  assert.ok(s.requests.every((r) => r.url.endsWith('/v1/chat/completions')));
  assert.equal(JSON.parse(s.requests[1].body).messages.at(-1).role, 'tool');
  assert.equal(
    JSON.parse(s.requests[0].body).tools.some((t) => t.type === 'web_search'),
    false,
  );
});
test('source links are inert unless their scheme and authority are acceptable', () => {
  for (const bad of [
    'javascript:alert(1)',
    'file:///data/data/private',
    'https://user:secret@example.com',
    'https://example.com/\nsecret',
    'https://example.com\\@evil',
  ])
    assert.equal(safeSourceUrl(bad), false);
  assert.equal(safeSourceUrl('https://example.com/path?q=source#section'), true);
});
