'use strict';
/* 智能导览助手：本地规则为主、大模型为可选增强
 * 归一 → 意图识别（设施 / 指定商户 / 排队 / 业态预算 / 概况）→ 检索 merchants / facilities
 * → 距离排序 → 模板应答（≤3 张卡片 + 1 个导航动作）
 * 大模型接入位：仅当 GT_LLM_ENABLED=1 且请求头带 x-llm-key 时启用，密钥不落库、不写日志。 */
const express = require('express');
const { db, cache } = require('../db');
const { requireAuth } = require('../auth');

const router = express.Router();

/* 口语同义词归一（顺序有意义：先长词，后短词） */
const SYNONYM = [
  [/搓一顿|吃个饭|吃饭|干饭|觅食|填肚子|餐厅|饭店|美食|吃的/g, '餐饮'],
  [/带娃|小孩|宝宝|亲子/g, '儿童'],
  [/美妆|化妆品|护肤/g, '美妆'],
  [/买衣服|服装|穿搭|衣服/g, '服饰'],
  [/看电影|影院|电影/g, '娱乐'],
  [/超市|买菜|生鲜/g, '零售'],
  [/手机|电脑|数码产品/g, '数码'],
  [/洗手间|厕所|解手|方便一下/g, '卫生间'],
  [/电梯|直梯/g, '客梯'],
  [/扶梯|手扶梯/g, '扶梯'],
  [/充电|没电/g, '充电桩'],
  [/喝水|饮水|接水/g, '直饮水'],
  [/取钱|atm|ATM/g, 'ATM'],
];

const FACILITY_WORDS = ['卫生间', '母婴室', '无障碍', '客梯', '扶梯', '服务台', '出入口', '充电桩', '直饮水', 'ATM', '休息区'];
const QUEUE_WORDS = /排队|等位|要等|人多|满员|有空位|不用等/;
const NAV_WORDS = /带我去|怎么走|怎么去|在哪|位置|导航|过去/;
const STRIP_WORDS = /带我去|我想去|我要去|怎么走|怎么去|在哪里|在哪|位置|导航|过去|要排队吗|排队吗|排队|等位|要等多久|多久|吗|呢|？|\?|，|,|。|！|!/g;

function normalize(text) {
  let t = String(text || '');
  SYNONYM.forEach(([re, to]) => { t = t.replace(re, to); });
  return t;
}

function dist(pos, target) {
  if (!pos) return 999;
  const dx = pos.x - target.x;
  const dz = pos.z - target.z;
  const floorPenalty = Math.abs((pos.floorNo || 0) - (target.floorNo || 0)) * 30;
  return Math.sqrt(dx * dx + dz * dz) + floorPenalty;
}

function cardOf(m) {
  const rt = db.prepare('SELECT current_count, queue_count, wait_minutes FROM merchants WHERE id = ?').get(m.id) || {};
  return {
    id: m.id, kind: 'merchant', name: m.name, floor: m.floorNo,
    category: m.category || '', current: rt.current_count || 0, queue: rt.queue_count || 0,
    wait: rt.wait_minutes || 0,
    desc: `${m.areaCode || ''} · 人均 ¥${m.avgPrice || '-'} · 在场 ${rt.current_count || 0} 人 · 排队 ${rt.queue_count || 0} 人`,
  };
}

function overview() {
  const s = db.prepare(`SELECT SUM(current_count) c, SUM(queue_count) q, COUNT(*) n FROM realtime_status`).get();
  const floors = cache.floors.map((f) => f.label).join(' / ');
  return {
    reply: `商场共 ${cache.floors.length} 层（${floors}），${s.n} 家店铺，当前在场 ${s.c || 0} 人、排队 ${s.q || 0} 人。可以说店名，或问「不用排队的餐厅」「最近的卫生间」。`,
    cards: [], suggestions: ['有没有不用排队的餐厅', '最近的卫生间在哪', '人均 100 以内的餐厅'],
  };
}

/* 从问句中提取可能的店名（去掉动词/疑问词后，与商户名或热词做包含匹配） */
function matchMerchants(text) {
  const raw = String(text || '');
  const q = raw.replace(STRIP_WORDS, '').replace(/\s/g, '').trim();
  if (q.length < 2) return [];
  const out = [];
  cache.merchants.forEach((m) => {
    const name = String(m.name || '').replace(/\s/g, '');
    const hot = (m.hotWords || []).filter(Boolean);
    let score = 0;
    if (name === q) score = 100;
    else if (name.indexOf(q) >= 0) score = 80 + Math.min(10, q.length);
    else if (hot.some((w) => q.indexOf(String(w)) >= 0 || String(w).indexOf(q) >= 0)) score = 70;
    else if (q.length >= 3 && q.indexOf(name.slice(0, Math.min(3, name.length))) >= 0) score = 40;
    if (score) out.push({ m, score });
  });
  return out.sort((a, b) => b.score - a.score || dist(null, a.m) - dist(null, b.m)).map((x) => x.m);
}

/* 单个子查询：返回 {reply, cards, action} */
function answerOne(q, ctx, prevCards) {
  const pos = ctx.userPos || null;
  const text = normalize(q);

  /* 商场概况 */
  if (/多少家|几家|总共有|面积多大|几层|哪些楼层/.test(text)) return overview();

  /* 指代消解：它家 / 这家 / 第一家 */
  const ref = /(它家|这家|那家|第一家|第一个|刚刚那家)/.test(text);
  if (ref && prevCards && prevCards.length) {
    const c = prevCards[0];
    if (QUEUE_WORDS.test(text)) {
      return {
        reply: `「${c.name}」当前在场 ${c.current || 0} 人、排队 ${c.queue || 0} 人，预计等位 ${c.wait || 0} 分钟。`,
        cards: [c], action: { type: 'navigate', merchantId: c.id },
      };
    }
    return { reply: `你说的是「${c.name}」，需要我带你过去吗？`, cards: [c], action: { type: 'navigate', merchantId: c.id } };
  }

  /* 指定商户：店名 / 热词命中 */
  const named = matchMerchants(q);
  if (named.length) {
    const m = named[0];
    const card = cardOf(m);
    if (QUEUE_WORDS.test(text)) {
      return {
        reply: `「${m.name}」在 ${m.floorNo < 0 ? 'B' + Math.abs(m.floorNo) : m.floorNo + 'F'} ${m.areaCode || ''}，当前在场 ${card.current} 人、排队 ${card.queue} 人，预计等位 ${card.wait} 分钟。`,
        cards: [card], action: { type: 'navigate', merchantId: m.id },
      };
    }
    return {
      reply: `「${m.name}」在 ${m.floorNo < 0 ? 'B' + Math.abs(m.floorNo) : m.floorNo + 'F'} ${m.areaCode || ''}，人均 ¥${m.avgPrice || '-'}，当前 ${card.current} 人、排队 ${card.queue} 人。点卡片可直接导航。`,
      cards: [card], action: { type: 'navigate', merchantId: m.id },
    };
  }

  /* 设施查询 */
  const facWord = FACILITY_WORDS.find((w) => text.indexOf(w) >= 0);
  if (facWord) {
    let list = cache.facilities.filter((f) => (f.subtype || '').indexOf(facWord) >= 0 || (f.name || '').indexOf(facWord) >= 0);
    if (!list.length) list = cache.facilities.filter((f) => f.type === 'wc' || f.type === 'elevator');
    list.sort((a, b) => dist(pos, a) - dist(pos, b));
    const cards = list.slice(0, 3).map((f) => ({
      id: f.id, kind: 'facility', name: f.name, floor: f.floorNo,
      desc: `${f.direction || ''} · 距你约 ${Math.round(dist(pos, f))} 米`,
    }));
    return {
      reply: cards.length ? `最近的${facWord}在 ${cards[0].name}，约 ${Math.round(dist(pos, list[0]))} 米。` : '暂时没有找到对应的设施。',
      cards, action: cards.length ? { type: 'navigate', facilityId: cards[0].id } : null,
    };
  }

  /* 业态 / 预算 / 排队筛选（normalize 后“餐厅/饭店/电影”已归一到字典业态） */
  const cat = cache.categories.find((c) => text.indexOf(c) >= 0);
  const budget = (text.match(/人均\s*(\d+)/) || [])[1];
  const wantQueue = /不排队|不用排队|人少|空一点|排队最短/.test(text);

  let list = cache.merchants.slice();
  if (cat) list = list.filter((m) => m.category === cat);
  if (budget) list = list.filter((m) => Number(m.avgPrice) <= Number(budget));
  if (wantQueue) {
    list.sort((a, b) => (a.queueCount || 0) - (b.queueCount || 0) || dist(pos, a) - dist(pos, b));
  } else {
    list.sort((a, b) => dist(pos, a) - dist(pos, b));
  }

  if (!list.length) {
    return { reply: '没有找到符合条件的店铺，可以放宽预算或换个业态试试。', cards: [] };
  }

  const cards = list.slice(0, 3).map(cardOf);
  const head = cat ? `${cat}类` : '';
  const tail = wantQueue ? '，按排队最短排序' : '，按距离排序';
  return {
    reply: `给你找到 ${cards.length} 家${head}店铺${tail}。点卡片可以看详情或直接导航。`,
    cards,
    action: { type: 'navigate', merchantId: cards[0].id },
  };
}

/* 复合句拆分：先……再…… */
function splitCompound(text) {
  const parts = String(text).split(/[，,；;]?\s*(?:然后|再|之后|接着)\s*/).filter(Boolean);
  return parts.length > 1 ? parts : [text];
}

/* 可选大模型接入：默认关闭；开启后仅在本地规则无卡片时兜底，密钥只在本请求内使用 */
async function llmAnswer(req, message) {
  if (process.env.GT_LLM_ENABLED !== '1') return null;
  const key = req.headers['x-llm-key'];
  if (!key) return null;
  const base = String(req.headers['x-llm-base'] || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
  const model = String(req.headers['x-llm-model'] || 'deepseek-chat');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        messages: [
          { role: 'system', content: '你是商场导览助手。只根据用户问题给出简短中文回答；不确定时建议用户换一种说法。不要编造店铺名。' },
          { role: 'user', content: String(message || '') },
        ],
      }),
      signal: ctrl.signal,
    });
    if (!r.ok) return null;
    const j = await r.json();
    const text = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    return text ? String(text).trim() : null;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

router.post('/chat', requireAuth, async (req, res) => {
  const body = req.body || {};
  const message = String(body.message || '').trim();
  const ctx = body.context || {};
  if (!message) return res.status(400).json({ ok: false, error: '问题不能为空' });

  const parts = splitCompound(message);
  const prevCards = (Array.isArray(ctx.history) ? ctx.history : [])
    .slice()
    .reverse()
    .reduce((acc, m) => (acc.length ? acc : (m.cards || [])), []);

  const results = parts.map((p) => answerOne(p, ctx, prevCards));
  const merge = {
    reply: results.map((r) => r.reply).join(' '),
    cards: [].concat(...results.map((r) => (r.cards || []).slice(0, results.length > 1 ? 2 : 3))).slice(0, 3),
    action: (results.find((r) => r.action) || {}).action || null,
    suggestions: ['有没有不用排队的餐厅', '最近的卫生间在哪', '带我去海底捞'],
  };

  /* 本地规则已经给出明确结果时直接返回；否则再尝试可选大模型 */
  if (merge.cards.length || merge.action) {
    return res.json({ ok: true, data: Object.assign(merge, { source: 'rule' }) });
  }
  const llm = await llmAnswer(req, message);
  if (llm) {
    return res.json({ ok: true, data: { reply: llm, cards: [], action: null, suggestions: merge.suggestions, source: 'llm' } });
  }
  res.json({ ok: true, data: Object.assign(merge, { source: 'rule' }) });
});

module.exports = router;
