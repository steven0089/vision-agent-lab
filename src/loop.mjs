// A model can propose actions. Only the host can produce a verified completion.
export async function runAgent({ model, task, maxTurns = 6, signal = new AbortController().signal }) {
  if (!Number.isSafeInteger(maxTurns) || maxTurns < 1 || maxTurns > 20) {
    throw new RangeError('maxTurns must be between 1 and 20');
  }
  const messages = [
    { role: 'system', content: task.instructions },
    { role: 'user', content: task.request },
  ];
  const trace = [];
  const seen = new Set();
  function finish(code, artifact) {
    if (code === 'VERIFIED' && !artifact) code = 'MISSING_RECEIPT';
    const status = code === 'VERIFIED' ? 'completed' : code === 'CANCELLED' ? 'cancelled' : 'blocked';
    return { status, code, trace, ...(artifact && { artifact }) };
  }

  for (let turn = 1; turn <= maxTurns; turn++) {
    if (signal.aborted) return finish('CANCELLED');
    let reply;
    try {
      reply = await model({ messages: structuredClone(messages), tools: task.tools, signal });
    } catch (error) {
      if (signal.aborted) return finish('CANCELLED');
      return finish(error?.name === 'TimeoutError' ? 'MODEL_TIMEOUT' : 'MODEL_ERROR');
    }
    if (signal.aborted) return finish('CANCELLED');
    if (typeof reply?.text !== 'string' || !Array.isArray(reply.calls)) return finish('INVALID_REPLY');
    if (!reply.calls.length) {
      if (!reply.text.trim()) return finish('INVALID_REPLY');
      trace.push({ turn, action: 'final', code: 'MODEL_STOP' });
      try {
        const check = await task.verify();
        if (signal.aborted) return finish('CANCELLED');
        return finish(check.code, check.code === 'VERIFIED' ? check.artifact : undefined);
      } catch {
        return finish(signal.aborted ? 'CANCELLED' : 'VERIFICATION_FAILED');
      }
    }

    // A write must be based on observations from a previous model turn.
    if (reply.calls.length > 1) return finish('BATCH_REJECTED');
    const call = reply.calls[0];
    if (!call || typeof call.id !== 'string' || !call.id.trim() || call.id.length > 256) {
      return finish('INVALID_CALL');
    }
    if (seen.has(call.id)) return finish('DUPLICATE_CALL');
    seen.add(call.id);
    if (!task.tools.some(tool => tool.function.name === call.name)) return finish('UNKNOWN_TOOL');
    if (turn === maxTurns) return finish('TURN_LIMIT');

    let result;
    try {
      result = await task.execute(call.name, call.args, signal);
    } catch {
      return finish(signal.aborted ? 'CANCELLED' : 'TOOL_ERROR');
    }
    // Keep arbitrary model text, arguments and raw tool data out of diagnostic logs.
    trace.push({ turn, action: call.name, code: result.code });
    if (signal.aborted) return finish('CANCELLED');
    if (result.stop) return finish(result.code);
    messages.push({
      role: 'assistant', content: reply.text || null,
      tool_calls: [{ type: 'function', id: call.id, function: {
        name: call.name, arguments: JSON.stringify(call.args),
      } }],
    }, {
      role: 'tool', tool_call_id: call.id, content: JSON.stringify(result),
    });
  }
  return finish('TURN_LIMIT');
}
