import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { chatModel } from '../src/chat.mjs';

const config = { baseURL: 'https://example.invalid/v1/', apiKey: 'private-key', model: 'private-model' };
const messages = [{ role: 'user', content: 'Look up item 123.' }];
const tools = [{ type: 'function', function: { name: 'lookup', parameters: { type: 'object' } } }];
const call = { id: 'c1', type: 'function', function: { name: 'lookup', arguments: JSON.stringify({ item: 123 }) } };

function reply(message = { content: 'Done.' }, finish_reason = 'stop') {
  return { choices: [{ finish_reason, message: { role: 'assistant', ...message } }] };
}

function stub(fetchImpl, options = {}) {
  return chatModel({ ...config, fetchImpl, ...options });
}

function redacted(error) {
  assert.doesNotMatch(error.stack, /private-key|private-model|private-body/);
  assert.equal(error.cause, undefined);
  return true;
}

test('sends Chat Completions inputs unchanged and decodes a function call', async t => {
  const requests = [];
  const server = createServer(async (req, res) => {
    let body = '';
    req.setEncoding('utf8');
    for await (const chunk of req) body += chunk;
    requests.push({ method: req.method, path: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
    if (req.url.startsWith('/redirect/')) {
      res.writeHead(307, { Location: '/trap' }).end();
      return;
    }
    res.end(JSON.stringify(reply({ content: null, tool_calls: [call] }, 'tool_calls')));
  });
  server.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const chat = chatModel({ ...config, baseURL: origin + '/gateway/v1/' });
  assert.deepEqual(await chat({ messages, tools }), {
    text: '',
    calls: [{ id: 'c1', name: 'lookup', args: { item: 123 } }],
  });
  assert.deepEqual(requests, [{
    method: 'POST',
    path: '/gateway/v1/chat/completions',
    auth: 'Bearer ' + config.apiKey,
    body: { model: config.model, messages, tools, parallel_tool_calls: false },
  }]);

  const redirect = chatModel({ ...config, baseURL: origin + '/redirect' });
  await assert.rejects(redirect({ messages }), redacted);
  assert.equal(requests.length, 2);
});

test('omits empty tools and preserves UTF-8 across chunks', async () => {
  const bytes = new TextEncoder().encode(JSON.stringify(reply({ content: 'Café' })));
  const split = bytes.indexOf(0xc3) + 1;
  let request;
  const chat = stub((url, options) => {
    request = { url, body: JSON.parse(options.body) };
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, split));
        controller.enqueue(bytes.slice(split));
        controller.close();
      },
    }));
  });
  assert.deepEqual(await chat({ messages, tools: [] }), { text: 'Café', calls: [] });
  assert.deepEqual(request, {
    url: 'https://example.invalid/v1/chat/completions',
    body: { model: config.model, messages },
  });
});

test('accepts HTTP only on loopback and rejects unsafe or malformed base URLs', () => {
  for (const baseURL of ['http://localhost', 'http://[::1]:8080/v1', 'http://127.0.0.2']) {
    assert.doesNotThrow(() => chatModel({ ...config, baseURL }));
  }
  for (const baseURL of [
    'http://example.invalid', 'http://127.0.0.1.example.invalid', 'ftp://localhost',
    'https://user:private-key@example.invalid', 'https://@example.invalid',
    'https://example.invalid/v1?private-key', 'https://example.invalid/#private-key',
    'https://example.invalid?', 'https://example.invalid#', 'private-key',
  ]) {
    assert.throws(() => chatModel({ ...config, baseURL }), redacted);
  }
});

test('rejects invalid configuration and input before calling fetch', async () => {
  let sent = false;
  const fetchImpl = () => { sent = true; };
  for (const options of [
    { timeoutMs: 0 }, { timeoutMs: 2 ** 31 }, { apiKey: 'private-key\n' }, { model: ' ' },
  ]) {
    assert.throws(() => stub(fetchImpl, options), redacted);
  }
  const chat = stub(fetchImpl);
  await assert.rejects(chat({ messages, signal: 'private-key' }), redacted);
  await assert.rejects(chat({ messages, tools: {} }), redacted);
  assert.equal(sent, false);
});

test('rejects incomplete, refused, ambiguous and malformed responses', async () => {
  const toolReply = calls => reply({ tool_calls: calls }, 'tool_calls');
  for (const body of [
    {}, { choices: [] }, { choices: [...reply().choices, ...reply().choices] },
    reply({ content: 'partial' }, 'length'), reply({ content: 'x' }, 'content_filter'),
    reply({ refusal: 'private-body', content: 'x' }), reply({ role: 'user', content: 'x' }),
    reply({ content: [] }), reply({ content: null }), reply({ content: 'x' }, 'tool_calls'),
    reply({ tool_calls: [call] }, 'stop'), toolReply([call, call]), toolReply([{}]),
    toolReply([{ ...call, id: '' }]), toolReply([{ ...call, type: 'unknown' }]),
    ...['private-body', '[]', 'null', '42', {}].map(args =>
      toolReply([{ ...call, function: { name: 'lookup', arguments: args } }])),
  ]) {
    await assert.rejects(stub(() => Response.json(body))({ messages, tools }), redacted);
  }
});

test('does not leak response bodies or network errors', async () => {
  const detail = 'private-key private-model private-body';
  for (const fetchImpl of [
    () => new Response(detail, { status: 401, statusText: detail }),
    () => new Response(detail),
    () => new Response(new Uint8Array([0xff])),
    () => { throw new Error(detail); },
  ]) {
    await assert.rejects(stub(fetchImpl)({ messages }), redacted);
  }
});

test('stops reading at 1 MiB even without Content-Length', async () => {
  let cancelled = false;
  const chat = stub(() => new Response(new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(600_000)); },
    cancel() { cancelled = true; },
  })));
  await assert.rejects(chat({ messages }), /exceeds 1 MiB/);
  assert.equal(cancelled, true);
});

test('honors cancellation before and during fetch without disclosing the reason', async () => {
  const controller = new AbortController();
  let requests = 0;
  const chat = stub(() => {
    requests++;
    return new Promise(() => {});
  });
  const run = () => chat({ messages, signal: controller.signal });
  const pending = run();
  controller.abort(new Error('private-body'));
  for (const promise of [pending, run()]) {
    await assert.rejects(promise, error => error.name === 'AbortError' && redacted(error));
  }
  assert.equal(requests, 1);
});

test('timeout covers a stalled response body and aborts the request', async () => {
  let active;
  const chat = stub((url, options) => {
    active = options.signal;
    return new Response(new ReadableStream());
  }, { timeoutMs: 15 });
  await assert.rejects(chat({ messages }), { name: 'TimeoutError' });
  assert.equal(active.aborted, true);
});
