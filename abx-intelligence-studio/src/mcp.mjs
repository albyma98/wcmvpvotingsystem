import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const protocol = '2025-11-25';
const supportedProtocols = new Set([protocol, '2025-06-18', '2025-03-26', '2024-11-05']);
const maxMessageBytes = 256 * 1024;
const methods = new Set(['tools/list', 'resources/list', 'resources/read', 'tools/call']);

export class McpError extends Error {
  constructor(code, context = '') {
    super(context ? `${code} (${context})` : code);
    this.name = 'McpError';
    this.code = code;
  }
}

function assertMethod(method) {
  if (!methods.has(method)) throw new McpError('unsupported_mcp_method');
}

export async function openStdio({ command, args = [], cwd, timeoutMs = 8_000 }) {
  if (typeof command !== 'string' || !command.trim() || !Array.isArray(args) ||
      !args.every((value) => typeof value === 'string') || !Number.isInteger(timeoutMs) ||
      timeoutMs < 1 || timeoutMs > 120_000) throw new McpError('invalid_stdio_configuration');

  const child = spawn(command, args, { cwd, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  const pending = new Map();
  let nextId = 0;
  let buffer = '';
  let closed;
  let exited = false;
  let finish;
  const finished = new Promise((resolve) => { finish = resolve; });

  function stop(code) {
    closed ??= new McpError(code);
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(closed);
    }
    pending.clear();
  }

  function abort(code) {
    stop(code);
    child.kill();
  }

  function send(message) {
    if (closed) throw closed;
    if (!child.stdin.writable) throw new McpError('mcp_connection_closed');
    const line = JSON.stringify({ jsonrpc: '2.0', ...message });
    if (Buffer.byteLength(line) > maxMessageBytes) throw new McpError('mcp_message_limit');
    child.stdin.write(`${line}\n`);
  }

  function receive(line) {
    if (Buffer.byteLength(line) > maxMessageBytes) return abort('mcp_message_limit');
    let message;
    try { message = JSON.parse(line); } catch { return abort('invalid_mcp_message'); }
    if (message?.jsonrpc !== '2.0') return abort('invalid_mcp_message');
    if (message.method) {
      // Ping is the only server request this client supports. No sampling, roots or elicitation.
      if (message.id !== undefined) {
        const reply = message.method === 'ping' ? { result: {} } :
          { error: { code: -32601, message: 'Method not found' } };
        send({ id: message.id, ...reply });
      }
      return;
    }
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    clearTimeout(waiter.timer);
    if (message.error) waiter.reject(new McpError('mcp_rpc_error', waiter.method));
    else if (!Object.hasOwn(message, 'result')) waiter.reject(new McpError('invalid_mcp_message', waiter.method));
    else waiter.resolve(message.result);
  }

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    if (closed) return;
    buffer += chunk;
    let boundary;
    try {
      while (!closed && (boundary = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 1);
        receive(line);
      }
      if (Buffer.byteLength(buffer) > maxMessageBytes) abort('mcp_message_limit');
    } catch { abort('invalid_mcp_message'); }
  });
  child.on('error', () => stop('mcp_process_failed'));
  child.stdin.on('error', () => stop('mcp_connection_closed'));
  child.stdout.on('error', () => stop('mcp_connection_closed'));
  child.on('close', () => {
    exited = true;
    stop('mcp_connection_closed');
    finish();
  });

  function request(method, params = {}) {
    if (closed) return Promise.reject(closed);
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new McpError('mcp_timeout', method));
        try { send({ method: 'notifications/cancelled', params: { requestId: id } }); } catch { /* disconnected */ }
      }, timeoutMs);
      pending.set(id, { method, timer, reject, resolve });
      try { send({ id, method, params }); } catch (error) {
        pending.delete(id);
        clearTimeout(timer);
        reject(error);
      }
    });
  }

  async function close() {
    stop('mcp_connection_closed');
    child.stdin.end();
    if (exited) return;
    await Promise.race([finished, delay(350, null, { ref: false })]);
    if (!exited) child.kill();
    if (exited) return;
    await Promise.race([finished, delay(350, null, { ref: false })]);
    if (!exited) child.kill('SIGKILL');
  }

  let capabilities;
  try {
    const initialized = await request('initialize', {
      protocolVersion: protocol,
      capabilities: {},
      clientInfo: { name: 'abx-intelligence-studio', version: '1.0.0' },
    });
    if (initialized?.serverInfo?.name !== 'arenaboostx-founder' ||
        !supportedProtocols.has(initialized.protocolVersion) || !initialized.capabilities?.tools) {
      throw new McpError('incompatible_abx_mcp_server');
    }
    capabilities = initialized.capabilities;
    send({ method: 'notifications/initialized' });
  } catch (error) {
    await close();
    throw error;
  }

  return {
    capabilities,
    request(method, params) {
      assertMethod(method);
      if (method.startsWith('resources/') && !capabilities.resources) throw new McpError('mcp_resource_capability_unavailable');
      return request(method, params);
    },
    close,
  };
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

// Replays projected, authorized MCP results captured by another client. No headers or connection config.
export function replayClient(entries) {
  if (!Array.isArray(entries) || entries.length > 1024) throw new McpError('invalid_mcp_replay');
  const responses = new Map();
  const keyFor = (method, params) => JSON.stringify([method, canonical(params ?? {})]);
  for (const entry of entries) {
    if (!entry || !Object.hasOwn(entry, 'result')) throw new McpError('invalid_mcp_replay');
    assertMethod(entry.method);
    const key = keyFor(entry.method, entry.params);
    if (!responses.has(key)) responses.set(key, []);
    responses.get(key).push(entry.result);
  }
  return {
    async request(method, params) {
      assertMethod(method);
      const queue = responses.get(keyFor(method, params));
      if (!queue?.length) throw new McpError('mcp_replay_response_missing', method);
      return queue.shift();
    },
    async close() {},
  };
}
