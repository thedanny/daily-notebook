import { Invalid } from './store.mjs';

const modernVersion = '2026-07-28';
const legacyVersions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const supported = [modernVersion, ...legacyVersions];
const serverInfo = { name:'daybook', version:'1.0.0' };
const capabilities = { tools: { listChanged:false } };
const instructions = 'Send only authorized tasks. Use a stable source and externalId per item. Use the intended local calendar date.';
const text = (maxLength, minLength = 1) => ({ type:'string', minLength, maxLength });
const record = (properties, required) => ({ type:'object', properties, required, additionalProperties:false });
const date = { type:'string', format:'date', description:'Local calendar date, YYYY-MM-DD.' };
const source = { ...text(80), description:'Stable name of the sending application.' };
const url = { ...text(4096), format:'uri', description:'An HTTP, HTTPS or Slack link without embedded credentials.' };
const fields = {
  title:text(500), externalId:{ ...text(256), description:'Stable identifier unique within this source across all days.' },
  category:text(30), notes:text(10000,0), starred:{type:'boolean'},
  url, label:text(60,0),
  links:{ type:'array', maxItems:12, items:record({ url, label:text(60,0) }, ['url']) }
};
const annotations = { readOnlyHint:false, destructiveHint:false, idempotentHint:true, openWorldHint:false };
const tools = [
  {
    name:'add_task', description:'Add one task to Daybook. Supply url and optional label, or links. Retrying preserves existing tasks.',
    annotations, inputSchema:record({ date,source,...fields },['date','source','title','externalId'])
  },
  {
    name:'import_tasks', description:'Import 1–200 tasks atomically for one date and source. Use url or links. Existing source and externalId pairs are skipped.',
    annotations, inputSchema:record({ date,source,tasks:{ type:'array',minItems:1,maxItems:200,
      items:record(fields,['title','externalId']) } },['date','source','tasks'])
  }
];

const isRecord = o => !!o && typeof o === 'object' && !Array.isArray(o);
function validate(schema, value, path = 'arguments') {
  if (schema.type === 'object') {
    if (!isRecord(value)) throw new Invalid(path + ' must be an object.');
    for (const key of schema.required) if (!Object.hasOwn(value,key)) throw new Invalid(path + '.' + key + ' is required.');
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(schema.properties,key)) throw new Invalid('Unexpected property in ' + path + '. Check tools/list.');
      validate(schema.properties[key], value[key], path + '.' + key);
    }
  } else if (schema.type === 'array') {
    if (!Array.isArray(value) || value.length < (schema.minItems ?? 0) || value.length > schema.maxItems) {
      throw new Invalid(path + ' must have ' + (schema.minItems ?? 0) + '–' + schema.maxItems + ' items.');
    }
    value.forEach((v,i) => validate(schema.items,v,path + '[' + i + ']'));
  } else if (schema.type !== typeof value) {
    throw new Invalid(path + ' must be a ' + schema.type + '.');
  } else if (schema.type === 'string' && (value.trim().length < schema.minLength || value.length > schema.maxLength)) {
    throw new Invalid(path + ' must be ' + schema.minLength + '–' + schema.maxLength + ' characters.');
  }
  // The REST endpoint checks calendar validity, URL schemes and credentials.
}

async function callTool(port, tool, args) {
  validate(tool.inputSchema, args);
  const bulk = tool.name === 'import_tasks';
  const path = bulk ? '/api/import' : '/api/tasks';
  // Only this process's loopback listener can receive a tool request.
  const response = await fetch('http://127.0.0.1:' + port + path, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(args),
    signal:AbortSignal.timeout(8000), redirect:'error'
  });
  const result = await response.json();
  if (!response.ok) throw new Invalid(result.error);
  const created = bulk ? result.created : Number(response.status === 201);
  const taskIds = bulk ? result.tasks.map(t => t.id) : [result.id];
  return { created, skipped: taskIds.length - created, taskIds };
}

function decodeName(value) {
  if (!value?.startsWith('=?base64?') || !value.endsWith('?=')) return value;
  const data = value.slice(9,-2);
  const bytes = Buffer.from(data,'base64');
  return bytes.toString('base64') === data ? bytes.toString() : undefined;
}

export function mcpServer() {
  let calls = 0, since = Date.now();
  return async function handle(req,res,read,json,port) {
    const headers = req.headers;
    let id;
    function fail(code, message, status = 200, data) {
      return json({ jsonrpc:'2.0', id, error:{code, message, data} }, status);
    }
    function accepted() { res.writeHead(202); res.end(); }
    if (req.method !== 'POST') {
      res.setHeader('Allow','POST');
      return fail(-32600,'Use HTTP POST.',405);
    }
    const accept = headers.accept?.toLowerCase() ?? '';
    if (!accept.includes('application/json') || !accept.includes('text/event-stream')) {
      return fail(-32600,'Accept both application/json and text/event-stream.',406);
    }
    let msg;
    try { msg = await read(req, false); }
    catch (e) { return fail(-32700, e.status === 400 ? 'Parse error' : e.message, e.status ?? 400); }
    if (!isRecord(msg) || msg.jsonrpc !== '2.0' ||
        ('id' in msg && typeof msg.id !== 'string' && !Number.isSafeInteger(msg.id))) {
      return fail(-32600,'Invalid request',400);
    }
    id = msg.id;
    const { method, params = {} } = msg;
    const version = headers['mcp-protocol-version'];
    const meta = params?._meta;
    const bodyVersion = meta?.['io.modelcontextprotocol/protocolVersion'];
    const modern = version === modernVersion || bodyVersion !== undefined || method === 'server/discover';
    if (version && !supported.includes(version)) {
      return fail(-32022,'Unsupported protocol version',400,{supported,requested:version});
    }
    if (!modern && !method && id !== undefined && ('result' in msg || 'error' in msg)) return accepted();
    if (typeof method !== 'string' || !isRecord(params)) return fail(-32600,'Invalid request',400);
    if (id === undefined) {
      if (!method.startsWith('notifications/')) return fail(-32600,'A request ID is required.',400);
      return accepted();
    }
    if (modern) {
      if (version !== modernVersion || version !== bodyVersion || headers['mcp-method'] !== method ||
          (method === 'tools/call' && (!headers['mcp-name'] || decodeName(headers['mcp-name']) !== params.name))) {
        return fail(-32020,'HeaderMismatch',400);
      }
      const info = meta['io.modelcontextprotocol/clientInfo'];
      if (typeof info?.name !== 'string' || typeof info?.version !== 'string' ||
          !isRecord(meta['io.modelcontextprotocol/clientCapabilities'])) return fail(-32602,'Invalid client metadata',400);
    }
    const success = result => json({ jsonrpc:'2.0',id,result:modern ?
      { resultType:'complete', _meta:{ 'io.modelcontextprotocol/serverInfo':serverInfo }, ...result } : result });
    if (method === 'server/discover') return success({supportedVersions:supported,capabilities,instructions});
    if (!modern && method === 'initialize') {
      if (typeof params.protocolVersion !== 'string' || !isRecord(params.capabilities) ||
          typeof params.clientInfo?.name !== 'string' || typeof params.clientInfo?.version !== 'string') {
        return fail(-32602,'Expected protocolVersion, capabilities and clientInfo.');
      }
      const protocolVersion = legacyVersions.includes(params.protocolVersion) ? params.protocolVersion : legacyVersions[0];
      return success({protocolVersion,serverInfo,capabilities,instructions});
    }
    if (method === 'ping') return success({});
    if (method === 'tools/list') return success({tools});
    if (method !== 'tools/call') return fail(-32601,'Method not found',modern ? 404 : 200);
    const tool = tools.find(t => t.name === params.name);
    if (!tool) return fail(-32602,'Unknown tool. Use tools/list.');
    if (Date.now() - since >= 60000) { since = Date.now(); calls = 0; }
    if (++calls > 60) return fail(-32000,'Tool rate limit reached. Retry in one minute.',429);
    try {
      const data = await callTool(port, tool, params.arguments);
      const result = {isError:false, content:[{type:'text',text:JSON.stringify(data)}]};
      if (version !== '2025-03-26') result.structuredContent = data;
      return success(result);
    } catch (e) {
      const text = e instanceof Invalid ? e.message : 'Local API unavailable. Retry with the same external IDs.';
      return success({isError:true,content:[{type:'text',text}]});
    }
  };
}
