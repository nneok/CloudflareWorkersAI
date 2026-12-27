/**
 * Cloudflare Workers AI API 管理面板 —— Pages Functions 后端
 *
 * 路由：functions/api/[[path]].js 捕获 /api/* 请求
 * 静态前端：public/ 目录
 * 凭证：Pages 项目环境变量 CF_ACCOUNT_ID / CF_API_TOKEN（本地用 .dev.vars）
 * 日志：可选 KV 绑定 PANEL_LOGS（见 wrangler.toml 注释）；未绑定时使用内存存储
 */

const CF_BASE = 'https://api.cloudflare.com/client/v4/accounts';

const DEMO_MODELS = [
  { id: '@cf/meta/llama-3.1-8b-instruct', name: 'Llama 3.1 8B Instruct', description: 'Meta 通用指令模型，适合对话与文本生成', task: 'Text Generation', categories: ['text-generation'], features: ['chat'] },
  { id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', name: 'Llama 3.3 70B Instruct FP8', description: '大规模高性能指令模型，复杂推理任务', task: 'Text Generation', categories: ['text-generation'], features: ['chat'] },
  { id: '@cf/google/gemma-3-12b-it', name: 'Gemma 3 12B IT', description: 'Google 多模态指令模型，支持图像输入', task: 'Text Generation', categories: ['text-generation', 'image-text-to-text'], features: ['chat', 'vision'] },
  { id: '@cf/deepseek/deepseek-r1-distill-qwen-32b', name: 'DeepSeek R1 Distill Qwen 32B', description: '深度推理蒸馏模型，擅长数学与代码', task: 'Text Generation', categories: ['text-generation'], features: ['reasoning'] },
  { id: '@cf/qwen/qwen3-30b-a3b-fp8', name: 'Qwen3 30B A3B FP8', description: '阿里通义千问 MoE 模型，多语言支持', task: 'Text Generation', categories: ['text-generation'], features: ['chat'] },
  { id: '@cf/mistralai/mistral-small-3.1-24b-instruct', name: 'Mistral Small 3.1 24B', description: 'Mistral 高效指令模型，低延迟', task: 'Text Generation', categories: ['text-generation'], features: ['chat'] },
  { id: '@cf/openai/gpt-oss-120b', name: 'GPT-OSS 120B', description: '开放权重大模型，面向 Agent 与推理', task: 'Text Generation', categories: ['text-generation'], features: ['reasoning', 'tools'] },
  { id: '@cf/black-forest-labs/flux-1-schnell', name: 'FLUX 1 Schnell', description: '快速文生图模型，适合实时预览', task: 'Text-to-Image', categories: ['text-to-image'], features: [] },
  { id: '@cf/black-forest-labs/flux-2-dev', name: 'FLUX 2 Dev', description: '高真实感文生图，支持多参考图编辑', task: 'Text-to-Image', categories: ['text-to-image'], features: ['image-edit'] },
  { id: '@cf/stabilityai/stable-diffusion-xl-base-1.0', name: 'Stable Diffusion XL', description: '经典开源文生图模型', task: 'Text-to-Image', categories: ['text-to-image'], features: [] },
  { id: '@cf/baai/bge-m3', name: 'BGE-M3', description: '多语言、多粒度文本嵌入，支持长文本', task: 'Text Embeddings', categories: ['text-embeddings'], features: ['multilingual'] },
  { id: '@cf/baai/bge-base-en-v1.5', name: 'BGE Base EN v1.5', description: '英文文本嵌入，768 维向量', task: 'Text Embeddings', categories: ['text-embeddings'], features: [] },
  { id: '@cf/baai/bge-small-en-v1.5', name: 'BGE Small EN v1.5', description: '轻量英文文本嵌入，384 维向量', task: 'Text Embeddings', categories: ['text-embeddings'], features: [] },
  { id: '@cf/google/embeddinggemma-300m', name: 'EmbeddingGemma 300M', description: 'Google 多模态嵌入，支持文本/图像/音频', task: 'Multimodal Embeddings', categories: ['text-embeddings', 'image-embeddings'], features: ['multimodal'] },
  { id: '@cf/openai/whisper-large-v3-turbo', name: 'Whisper Large V3 Turbo', description: '语音识别与翻译，多语言转写', task: 'Automatic Speech Recognition', categories: ['speech-recognition'], features: ['translation'] },
  { id: '@cf/meta/m2m100-1.2b', name: 'M2M100 1.2B', description: '多语言文本翻译模型', task: 'Translation', categories: ['translation'], features: ['multilingual'] },
  { id: '@cf/facebook/bart-large-cnn', name: 'BART Large CNN', description: '文本摘要模型', task: 'Summarization', categories: ['summarization'], features: [] },
  { id: '@cf/microsoft/resnet-50', name: 'ResNet-50', description: '图像分类模型', task: 'Image Classification', categories: ['image-classification'], features: [] },
];

const DEMO_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640">' +
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
  '<stop stop-color="#6d28d9"/><stop offset="0.55" stop-color="#2563eb"/>' +
  '<stop offset="1" stop-color="#06b6d4"/></linearGradient></defs>' +
  '<rect width="640" height="640" fill="url(#g)"/>' +
  '<circle cx="470" cy="150" r="90" fill="#ffffff" opacity="0.12"/>' +
  '<circle cx="150" cy="500" r="140" fill="#ffffff" opacity="0.08"/>' +
  '<text x="50%" y="47%" fill="#ffffff" font-size="76" font-weight="700" ' +
  'text-anchor="middle" font-family="sans-serif">CF AI</text>' +
  '<text x="50%" y="58%" fill="#ffffff" opacity="0.85" font-size="26" ' +
  'text-anchor="middle" font-family="sans-serif">演示模式生成图像</text></svg>';

let memoryLogs = [];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
    },
  });
}

function mask(value) {
  if (!value) return '';
  if (value.length <= 8) return value.slice(0, 2) + '****';
  return value.slice(0, 6) + '****' + value.slice(-4);
}

function creds(env) {
  return [
    String(env.CF_ACCOUNT_ID || '').trim(),
    String(env.CF_API_TOKEN || '').trim(),
  ];
}

async function loadLogs(env) {
  if (env.PANEL_LOGS) {
    try {
      const raw = await env.PANEL_LOGS.get('logs', 'text');
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      console.error('读取 KV 日志失败：', e);
      return [];
    }
  }
  return memoryLogs;
}

async function saveLogs(env, logs) {
  const capped = logs.slice(0, 500);
  if (env.PANEL_LOGS) {
    await env.PANEL_LOGS.put('logs', JSON.stringify(capped));
  } else {
    memoryLogs = capped;
  }
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function asTextList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v));
  if (value) return [String(value)];
  return [''];
}

function demoInference(model, payload, category) {
  if (category === 'text-to-image' || category === 'image') {
    return { result: { image: bytesToBase64(new TextEncoder().encode(DEMO_SVG)) }, usage: { prompt_tokens: 12, completion_tokens: 0, total_tokens: 12 } };
  }
  if (category === 'embeddings' || category === 'text-embeddings' || category === 'embedding') {
    const size = 32;
    const texts = asTextList(payload.text);
    const vectors = texts.map(() =>
      Array.from({ length: size }, () => Number((Math.random() * 0.6 - 0.3).toFixed(5)))
    );
    return { result: { data: vectors, shape: [vectors.length, size] }, usage: { prompt_tokens: 8, completion_tokens: 0, total_tokens: 8 } };
  }
  let prompt = payload.prompt || '';
  const messages = payload.messages;
  if (Array.isArray(messages) && messages.length) {
    const last = messages[messages.length - 1];
    prompt = (last && last.content) || prompt;
  }
  const preview = prompt.length > 60 ? prompt.slice(0, 60) + '…' : prompt;
  const answer =
    '【演示模式响应】\n\n' +
    '当前未配置 Cloudflare 凭证，这是一条模拟推理结果。\n' +
    '模型：' + model + '\n' +
    '收到输入：' + (preview || '（空）') + '\n\n' +
    '请通过 wrangler secret put 配置 CF_ACCOUNT_ID 与 CF_API_TOKEN 后重新部署，即可调用真实模型。';
  return { result: { response: answer }, usage: { prompt_tokens: 24, completion_tokens: 68, total_tokens: 92 } };
}

async function handleConfig(env) {
  const [account, token] = creds(env);
  return json({
    configured: Boolean(account && token),
    account_set: Boolean(account),
    token_set: Boolean(token),
    account_id: mask(account),
    token: mask(token),
    env_file: 'Pages 环境变量（控制台配置，前端不可见明文）',
    platform: 'cloudflare-pages',
    logs_persistent: Boolean(env.PANEL_LOGS),
  });
}

async function handleConfigTest(env) {
  const [account, token] = creds(env);
  if (!account || !token) return json({ success: false, error: '尚未配置完整凭证' });
  try {
    const resp = await fetch(`${CF_BASE}/${account}/ai/models`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await resp.json();
    if (resp.ok && data.success) {
      return json({ success: true, message: `连接成功，账户共有 ${(data.result || []).length} 个可用模型` });
    }
    const err = (data.errors || [])[0];
    return json({ success: false, error: String((err && err.message) || `HTTP ${resp.status}`) });
  } catch (e) {
    return json({ success: false, error: String(e) });
  }
}

async function handleModels(env, params) {
  const [account, token] = creds(env);
  let models = [];
  let demo = true;
  if (account && token) {
    try {
      const resp = await fetch(`${CF_BASE}/${account}/ai/models`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await resp.json();
      if (resp.ok && data.success) {
        models = data.result || [];
        demo = false;
      }
    } catch (e) {
      console.error('获取模型列表失败：', e);
    }
  }
  if (!models.length) {
    models = DEMO_MODELS;
    demo = true;
  }

  const search = (params.get('search') || '').trim().toLowerCase();
  const task = params.get('task') || 'all';
  if (search) {
    models = models.filter((m) =>
      [m.id, m.name, m.description, m.task].some((v) => String(v || '').toLowerCase().includes(search))
    );
  }
  if (task !== 'all') {
    models = models.filter((m) => m.task === task || (m.categories || []).includes(task));
  }
  const tasks = [...new Set(models.map((m) => String(m.task || 'Other')))].sort();
  return json({ models, total: models.length, demo, tasks });
}

async function handleInference(request, env) {
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ success: false, error: '请求体不是合法 JSON' }, 400);
  }
  const model = String(body.model || '').trim();
  const payload = body.input || {};
  const category = String(body.category || 'text').trim();
  if (!model) return json({ success: false, error: '请选择模型' });

  const [account, token] = creds(env);
  const demo = !(account && token);
  const started = Date.now();
  let result = null;
  let usage = {};
  let error = null;
  let success = true;

  if (demo) {
    const d = demoInference(model, payload, category);
    result = d.result;
    usage = d.usage;
  } else {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    try {
      const resp = await fetch(`${CF_BASE}/${account}/ai/run/${model}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const ctype = resp.headers.get('content-type') || '';
      if (ctype.includes('application/json')) {
        const data = await resp.json();
        if (resp.ok && data.success) {
          result = data.result;
          usage = (result && result.usage) || {};
        } else {
          success = false;
          const err = (data.errors || [])[0];
          error = String((err && err.message) || `HTTP ${resp.status}`);
        }
      } else if (resp.ok && ctype.startsWith('image/')) {
        result = { image: bytesToBase64(new Uint8Array(await resp.arrayBuffer())), mime: ctype };
      } else {
        success = false;
        error = `HTTP ${resp.status}: ${(await resp.text()).slice(0, 200)}`;
      }
    } catch (e) {
      success = false;
      error = String(e);
    } finally {
      clearTimeout(timer);
    }
  }

  const durationMs = Date.now() - started;
  const log = {
    id: crypto.randomUUID().slice(0, 12),
    time: new Date().toISOString(),
    model,
    category,
    status: success ? 'success' : 'error',
    duration_ms: durationMs,
    prompt_tokens: usage.prompt_tokens || 0,
    completion_tokens: usage.completion_tokens || 0,
    total_tokens: usage.total_tokens || 0,
    demo,
    error,
  };
  const logs = await loadLogs(env);
  logs.unshift(log);
  await saveLogs(env, logs);

  return json({
    success, result, error, demo, usage, duration_ms: durationMs, log_id: log.id,
  });
}

async function handleStats(env) {
  const logs = await loadLogs(env);
  const total = logs.length;
  const successCount = logs.filter((l) => l.status === 'success').length;
  const failed = total - successCount;
  const totalTokens = logs.reduce((sum, l) => sum + Number(l.total_tokens || 0), 0);
  const avgMs = total ? Math.round(logs.reduce((sum, l) => sum + Number(l.duration_ms || 0), 0) / total) : 0;

  const byModel = {};
  const byCategory = {};
  for (const l of logs) {
    byModel[l.model || 'unknown'] = (byModel[l.model || 'unknown'] || 0) + 1;
    byCategory[l.category || 'other'] = (byCategory[l.category || 'other'] || 0) + 1;
  }
  const top = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 10);

  return json({
    total,
    success: successCount,
    failed,
    success_rate: total ? Math.round((successCount / total) * 1000) / 10 : 0,
    total_tokens: totalTokens,
    avg_duration_ms: avgMs,
    by_model: top(byModel),
    by_category: top(byCategory),
    recent: logs.slice(0, 5),
  });
}

export const onRequest = async ({ request, env }) => {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS' } });
  }

  try {
    if (path === '/api/config' && method === 'GET') return await handleConfig(env);
    if (path === '/api/config' && method === 'POST') {
      return json({ success: false, error: 'Cloudflare Pages 凭证请在项目设置 → 环境变量中配置，不支持在页面中运行时修改' }, 403);
    }
    if (path === '/api/config/test' && method === 'POST') return await handleConfigTest(env);
    if (path === '/api/models' && method === 'GET') return await handleModels(env, url.searchParams);
    if (path === '/api/inference' && method === 'POST') return await handleInference(request, env);
    if (path === '/api/logs' && method === 'GET') {
      const limit = Math.min(Number(url.searchParams.get('limit')) || 100, 500);
      const logs = await loadLogs(env);
      return json({ logs: logs.slice(0, limit), total: logs.length });
    }
    if (path === '/api/logs' && method === 'DELETE') {
      await saveLogs(env, []);
      return json({ success: true, message: '日志已清空' });
    }
    if (path === '/api/stats' && method === 'GET') return await handleStats(env);
    return json({ error: 'Not found' }, 404);
  } catch (e) {
    console.error('处理请求失败：', e);
    return json({ success: false, error: String(e) }, 500);
  }
};
