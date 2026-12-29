const MAX_BYTES = 1024 * 1024;

class ChatError extends Error {}

function endpoint(baseURL) {
  if (typeof baseURL !== 'string' ||
      !/^https?:\/\/[^/?#@\\\s]+(?:\/[^?#\\\s]*)?$/i.test(baseURL) ||
      !URL.canParse(baseURL)) {
    throw new ChatError('Invalid chat base URL');
  }

  const url = new URL(baseURL);
  const loopback = ['localhost', '[::1]'].includes(url.hostname) || /^127(?:\.\d+){3}$/.test(url.hostname);
  if (url.protocol !== 'https:' && !loopback) {
    throw new ChatError('HTTP is allowed only on loopback');
  }
  url.pathname = url.pathname.replace(/\/+$/, '') + '/chat/completions';
  return url.href;
}

function nonempty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function parseCall(call) {
  const fn = call?.function;
  if (!nonempty(call?.id) || call.type !== 'function' ||
      !nonempty(fn?.name) || typeof fn.arguments !== 'string') {
    throw new ChatError('Invalid tool call');
  }

  const args = JSON.parse(fn.arguments);
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    throw new ChatError('Invalid tool arguments');
  }
  return { id: call.id, name: fn.name, args };
}

function parseReply(reply) {
  if (!Array.isArray(reply?.choices) || reply.choices.length !== 1) {
    throw new ChatError('Expected one chat completion');
  }
  const choice = reply.choices[0];
  const message = choice?.message;
  if (message?.role !== 'assistant') throw new ChatError('Invalid assistant message');
  if (message.refusal) throw new ChatError('Chat request refused');

  const text = message.content ?? '';
  const calls = message.tool_calls ?? [];
  if (typeof text !== 'string' || !Array.isArray(calls) || (!calls.length && !nonempty(text))) {
    throw new ChatError('Invalid assistant message');
  }
  if (choice.finish_reason !== (calls.length ? 'tool_calls' : 'stop')) {
    throw new ChatError('Incomplete chat response');
  }
  const parsed = calls.map(parseCall);
  if (new Set(parsed.map(call => call.id)).size !== parsed.length) {
    throw new ChatError('Duplicate tool call ID');
  }
  return { text, calls: parsed };
}

async function request(fetchImpl, url, options) {
  const response = await fetchImpl(url, options);
  if (!response.ok || response.redirected) {
    await response.body?.cancel();
    throw new ChatError('Chat HTTP request failed');
  }

  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let body = '';
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new ChatError('Chat response exceeds 1 MiB');
    body += decoder.decode(chunk, { stream: true });
  }
  return parseReply(JSON.parse(body + decoder.decode()));
}

export function chatModel({ baseURL, apiKey, model, fetchImpl = globalThis.fetch, timeoutMs = 30000 }) {
  const url = endpoint(baseURL);
  if (!nonempty(apiKey) || /[^\x21-\x7e]/.test(apiKey) || !nonempty(model) || typeof fetchImpl !== 'function' ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new ChatError('Invalid chat configuration');
  }

  return async ({ messages, tools = [], signal }) => {
    if (!Array.isArray(messages) || !Array.isArray(tools) ||
        (signal != null && !(signal instanceof AbortSignal))) {
      throw new ChatError('Invalid chat input');
    }
    const deadline = new AbortController();
    const active = signal ? AbortSignal.any([deadline.signal, signal]) : deadline.signal;
    const timer = setTimeout(() => deadline.abort(), timeoutMs);
    const cancelled = Promise.withResolvers();
    const onAbort = () => cancelled.reject(active.reason);
    try {
      const payload = { model, messages };
      if (tools.length) Object.assign(payload, { tools, parallel_tool_calls: false });
      const options = {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: active,
      };
      active.throwIfAborted();
      active.addEventListener('abort', onAbort, { once: true });
      return await Promise.race([request(fetchImpl, url, options), cancelled.promise]);
    } catch (error) {
      if (signal?.aborted) throw new DOMException('Chat request cancelled', 'AbortError');
      if (deadline.signal.aborted) throw new DOMException('Chat request timed out', 'TimeoutError');
      if (error instanceof ChatError) throw error;
      if (error instanceof SyntaxError) throw new ChatError('Invalid chat JSON');
      throw new ChatError('Chat request failed');
    } finally {
      clearTimeout(timer);
      active.removeEventListener('abort', onAbort);
    }
  };
}
