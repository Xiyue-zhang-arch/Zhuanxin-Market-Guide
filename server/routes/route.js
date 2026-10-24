'use strict';
/* 服务端 A*：与浏览器端同一套代价函数，用于路径记录复核与第三方调用
 * f(n) = g(n) + h(n)，h 取欧氏距离（可采纳）
 * 水平权重 = 欧氏距离；垂直权重 = 层高 × 系数（电梯 0.8，扶梯 1.0）；换乘 +8
 * 跨层策略：先只允许电梯边搜索，保证“优先电梯”；无解时回退到电梯+扶梯。 */
const express = require('express');
const { cache, floorBaseY } = require('../db');
const { requireAuth } = require('../auth');

const FLOOR_H = 4.5;
const ELEVATOR_COEF = 0.8;
const ESCALATOR_COEF = 1.0;
const WALK_SPEED = 1.2;
const TRANSFER_COST = 8;
const ELEVATOR_SEC_PER_LEVEL = 18;
const ESCALATOR_SEC_PER_LEVEL = 26;

const router = express.Router();

function nowMs() {
  return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
}
function isVertical(t) { return t === 'elevator' || t === 'escalator'; }
function coef(t) { return t === 'elevator' ? ELEVATOR_COEF : ESCALATOR_COEF; }

/* 楼层数按标高差计算：B1=-4.5、1F=0、2F=4.5，B1↔1F 只算 1 层 */
function levelsBetween(a, b) {
  return Math.abs(floorBaseY(a.floorNo) - floorBaseY(b.floorNo)) / FLOOR_H;
}

function edgeCost(a, b) {
  if (a.floorNo === b.floorNo) {
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    return isVertical(a.type) !== isVertical(b.type) ? d + TRANSFER_COST : d;
  }
  return levelsBetween(a, b) * FLOOR_H * coef(a.type === b.type ? a.type : 'escalator');
}

function heuristic(a, b) {
  const dh = Math.hypot(a.x - b.x, a.z - b.z);
  const dv = levelsBetween(a, b) * FLOOR_H * Math.min(ELEVATOR_COEF, ESCALATOR_COEF);
  return dh + dv;
}

/* 单次搜索；elevatorOnly=true 时跨层边只允许 elevator→elevator */
function search(startCode, endCode, elevatorOnly) {
  const start = cache.nodeByCode.get(startCode);
  const end = cache.nodeByCode.get(endCode);
  if (!start || !end) return { ok: false, error: '起点或终点节点不存在' };
  if (startCode === endCode) return { ok: false, error: '您已在该店铺附近' };

  const open = [{ code: startCode, g: 0, f: heuristic(start, end) }];
  const gScore = new Map([[startCode, 0]]);
  const came = new Map();
  const closed = new Set();
  let visited = 0;

  while (open.length) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift();
    if (closed.has(cur.code)) continue;
    closed.add(cur.code);
    visited += 1;
    if (cur.code === endCode) break;

    const node = cache.nodeByCode.get(cur.code);
    if (!node) continue;
    (node.link || []).forEach((nextCode) => {
      const nb = cache.nodeByCode.get(nextCode);
      if (!nb || closed.has(nextCode)) return;
      if (elevatorOnly && node.floorNo !== nb.floorNo) {
        if (!(node.type === 'elevator' && nb.type === 'elevator')) return;
      }
      const tentative = cur.g + edgeCost(node, nb);
      if (tentative < (gScore.has(nextCode) ? gScore.get(nextCode) : Infinity)) {
        gScore.set(nextCode, tentative);
        came.set(nextCode, cur.code);
        open.push({ code: nextCode, g: tentative, f: tentative + heuristic(nb, end) });
      }
    });
  }

  if (!came.has(endCode)) return { ok: false, error: '两点之间不存在可达路径' };

  const path = [endCode];
  let cur = endCode;
  let guard = 0;
  while (came.has(cur) && guard++ < 5000) {
    cur = came.get(cur);
    path.unshift(cur);
    if (cur === startCode) break;
  }
  return { ok: true, path, cost: gScore.get(endCode), visited };
}

/* 返回 { ok, path, segments, distance, durationMs, verticalFloors, planMs, mode } */
function plan(startCode, endCode) {
  const t0 = nowMs();
  const start = cache.nodeByCode.get(startCode);
  const end = cache.nodeByCode.get(endCode);
  if (!start || !end) return { ok: false, error: '起点或终点节点不存在' };
  if (startCode === endCode) return { ok: false, error: '您已在该店铺附近' };

  /* 先走“只许电梯”的搜索；存在解即采用，保证“跨层优先电梯、不可用回退扶梯” */
  let searched = search(startCode, endCode, true);
  let mode = 'elevator-first';
  if (!searched.ok) {
    searched = search(startCode, endCode, false);
    mode = 'mixed';
  }
  if (!searched.ok) return { ok: false, error: searched.error || '两点之间不存在可达路径' };

  const path = searched.path;
  const segments = [];
  let horizontal = 0;
  let verticalFloors = 0;
  let transferSeconds = 0;

  path.forEach((code, i) => {
    const n = cache.nodeByCode.get(code);
    const point = { x: Math.round(n.x * 100) / 100, z: Math.round(n.z * 100) / 100, code, type: n.type };
    if (i === 0) {
      segments.push({ floorNo: n.floorNo, points: [point] });
      return;
    }
    const prev = cache.nodeByCode.get(path[i - 1]);
    if (prev.floorNo === n.floorNo) {
      horizontal += Math.hypot(prev.x - n.x, prev.z - n.z);
      segments[segments.length - 1].points.push(point);
      return;
    }
    const levels = levelsBetween(prev, n);
    verticalFloors += levels;
    transferSeconds += levels * (n.type === 'elevator' ? ELEVATOR_SEC_PER_LEVEL : ESCALATOR_SEC_PER_LEVEL);
    segments.push({
      floorNo: n.floorNo,
      points: [point],
      transfer: { type: n.type, from: prev.floorNo, to: n.floorNo, floors: levels },
    });
  });

  const distance = Math.round(horizontal * 10) / 10;
  const walkSeconds = distance / WALK_SPEED;
  const travelSeconds = walkSeconds + transferSeconds;
  const planMs = Math.max(0, Math.round((nowMs() - t0) * 1000) / 1000);

  return {
    ok: true,
    path,
    segments,
    distance,
    verticalFloors,
    walkSeconds: Math.round(walkSeconds),
    transferSeconds: Math.round(transferSeconds),
    durationMs: Math.round(travelSeconds * 1000),
    planMs,
    mode,
  };
}

/* 仅用路径点序列复算平面距离（用于路径记录一致性校验） */
function measure(segments) {
  let total = 0;
  (segments || []).forEach((seg) => {
    const pts = seg.points || [];
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    }
  });
  return Math.round(total * 10) / 10;
}

router.post('/route', requireAuth, (req, res) => {
  const { startNode, endNode } = req.body || {};
  if (!startNode || !endNode) return res.status(400).json({ ok: false, error: '缺少起点或终点' });
  const r = plan(startNode, endNode);
  if (!r.ok) return res.status(400).json({ ok: false, error: r.error });
  res.json({ ok: true, data: r });
});

module.exports = router;
module.exports.plan = plan;
module.exports.measure = measure;
module.exports.levelsBetween = levelsBetween;
