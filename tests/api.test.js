/**
 * @file API 层测试
 * 使用 Node 内置 http 模块测试 Express 路由
 * 运行: node tests/api.test.js
 */

import { createServer } from '../src/api/server.js';
import http from 'http';

let passed = 0;
let failed = 0;
let server;
let baseUrl;

function assert(condition, name) {
  if (condition) {
    console.log(`  \u2713 ${name}`);
    passed++;
  } else {
    console.log(`  \u2717 ${name}`);
    failed++;
  }
}

function assertEqual(actual, expected, name) {
  assert(actual === expected, `${name} (expected: ${expected}, got: ${actual})`);
}

/**
 * 发送 HTTP 请求
 * @param {string} method
 * @param {string} path
 * @param {Object} [body]
 * @returns {Promise<{status: number, body: Object}>}
 */
function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: '127.0.0.1',
      port: baseUrl.port,
      path,
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

const baseInput = {
  stroke: { phase: 'recovery', dysphagia: 0 },
  diabetes: { type: 2, nephropathy: 'no' },
  heartFailure: { nyha: 2, congestion: 'none', cachexia: 'no' },
  medications: {
    cardiac: ['acei_arb'],
    anticoagulant: ['aspirin'],
    diabetes: ['metformin'],
  },
  vitals: { weight: 65, height: 165, activity: 'moderate' },
};

async function runTests() {
  // 启动测试服务器
  const app = createServer();
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => { server.on('listening', resolve); });
  const addr = server.address();
  baseUrl = { port: addr.port };

  console.log('\n=== API 层测试 ===\n');

  // ===== T1: 健康检查 =====
  console.log('T1: 健康检查');
  const health = await request('GET', '/api/health');
  assertEqual(health.status, 200, 'GET /api/health 状态码 200');
  assertEqual(health.body.status, 'ok', '健康检查返回 ok');
  assertEqual(health.body.version, '0.1.0', '版本号正确');

  // ===== T2: 规则列表 =====
  console.log('\nT2: 规则列表');
  const rules = await request('GET', '/api/rules');
  assertEqual(rules.status, 200, 'GET /api/rules 状态码 200');
  assert(Array.isArray(rules.body.rules), 'rules 为数组');
  assertEqual(rules.body.rules.length, 7, '返回 7 条规则');
  assertEqual(rules.body.rules[0].id, 'R1', '第一条规则 ID 为 R1');

  // ===== T3: 运行引擎 =====
  console.log('\nT3: 运行引擎');
  const engine = await request('POST', '/api/engine/run', baseInput);
  assertEqual(engine.status, 200, 'POST /api/engine/run 状态码 200');
  assertEqual(engine.body.boundaries.length, 7, '返回 7 条边界');
  assert(typeof engine.body.conflictCount === 'number', 'conflictCount 为数字');
  assert(engine.body.summary.length > 0, 'summary 非空');

  // ===== T4: 引擎输入校验失败 =====
  console.log('\nT4: 引擎输入校验失败');
  const badEngine = await request('POST', '/api/engine/run', { stroke: {} });
  assertEqual(badEngine.status, 400, '无效输入返回 400');
  assert(badEngine.body.error.length > 0, '错误信息非空');

  // ===== T5: 生成食谱 =====
  console.log('\nT5: 生成食谱');
  const recipe = await request('POST', '/api/recipes/generate', { input: baseInput });
  assertEqual(recipe.status, 200, 'POST /api/recipes/generate 状态码 200');
  assertEqual(recipe.body.plan.blocked, false, '正常输入不阻断');
  assertEqual(recipe.body.plan.days.length, 7, '生成 7 天食谱');
  assert(recipe.body.plan.weeklySummary.avgEnergy > 0, '日均能量 > 0');
  assert(typeof recipe.body.plan.seed === 'number', '食谱包含种子');

  // ===== T6: 食谱可复现性 (相同种子) =====
  console.log('\nT6: 食谱可复现性');
  const recipe1 = await request('POST', '/api/recipes/generate', { input: baseInput, seed: 12345 });
  const recipe2 = await request('POST', '/api/recipes/generate', { input: baseInput, seed: 12345 });
  assertEqual(recipe1.body.plan.seed, 12345, '种子 1 = 12345');
  assertEqual(recipe2.body.plan.seed, 12345, '种子 2 = 12345');
  const day1Names = recipe1.body.plan.days.map(d => d.meals.map(m => m.name).join(','));
  const day2Names = recipe2.body.plan.days.map(d => d.meals.map(m => m.name).join(','));
  assertEqual(JSON.stringify(day1Names), JSON.stringify(day2Names), '相同种子 → 相同食谱');

  // ===== T7: 食谱缺失 input =====
  console.log('\nT7: 食谱缺失 input');
  const noInput = await request('POST', '/api/recipes/generate', {});
  assertEqual(noInput.status, 400, '缺少 input 返回 400');
  assertEqual(noInput.body.error, '缺少 input 字段', '错误信息正确');

  // ===== T8: 食物搜索 =====
  console.log('\nT8: 食物搜索');
  const search = await request('GET', `/api/foods/search?q=${encodeURIComponent('\u9e21\u86cb')}&limit=5`);
  assertEqual(search.status, 200, 'GET /api/foods/search 状态码 200');
  assert(search.body.foods.length > 0, '搜索"鸡蛋"有结果');
  assertEqual(search.body.query, '\u9e21\u86cb', 'query 回显正确');

  // ===== T9: 按 ID 获取食物 =====
  console.log('\nT9: 按 ID 获取食物');
  const food = await request('GET', '/api/foods/579');
  assertEqual(food.status, 200, 'GET /api/foods/579 状态码 200');
  assertEqual(food.body.id, 579, '食物 ID 为 579');
  assert(food.body.name.includes('\u9e21\u86cb'), '食物名称包含 鸡蛋');

  // ===== T10: 不存在的食物 ID =====
  console.log('\nT10: 不存在的食物 ID');
  const notFound = await request('GET', '/api/foods/99999');
  assertEqual(notFound.status, 404, '不存在的 ID 返回 404');

  // ===== T11: 营养计算 =====
  console.log('\nT11: 营养计算');
  const calc = await request('POST', '/api/foods/calculate', {
    ingredients: [{ foodId: 579, grams: 100 }],
  });
  assertEqual(calc.status, 200, 'POST /api/foods/calculate 状态码 200');
  assert(calc.body.nutrition.energy > 0, '鸡蛋能量 > 0');

  // ===== T12: 营养计算缺少 ingredients =====
  console.log('\nT12: 营养计算缺少 ingredients');
  const badCalc = await request('POST', '/api/foods/calculate', {});
  assertEqual(badCalc.status, 400, '缺少 ingredients 返回 400');

  // ===== T13: 按营养素筛选 =====
  console.log('\nT13: 按营养素筛选');
  const nutrient = await request('GET', '/api/foods/nutrient/potassium?max=100&limit=5&sort=asc');
  assertEqual(nutrient.status, 200, 'GET /api/foods/nutrient/potassium 状态码 200');
  assert(nutrient.body.foods.length > 0, '低钾食物结果非空');
  assert(nutrient.body.foods.every(f => f.potassium <= 100), '所有结果钾 <= 100');

  // ===== T14: 低钾替代 =====
  console.log('\nT14: 低钾替代');
  const alt = await request('GET', `/api/foods/alternatives/${encodeURIComponent('\u83e0\u83dc')}?maxK=150&limit=3`);
  assertEqual(alt.status, 200, 'GET /api/foods/alternatives/菠菜 状态码 200');
  assert(alt.body.alternatives.length > 0, '菠菜有低钾替代');
  assert(alt.body.alternatives.every(a => a.potassium <= 150), '所有替代钾 <= 150');

  // ===== T15: 食物数据库信息 =====
  console.log('\nT15: 食物数据库信息');
  const dbInfo = await request('GET', '/api/foods');
  assertEqual(dbInfo.status, 200, 'GET /api/foods 状态码 200');
  assertEqual(dbInfo.body.foodCount, 1724, '1724 种食物');

  // ===== T16: 404 路由 =====
  console.log('\nT16: 404 路由');
  const notFoundRoute = await request('GET', '/api/nonexistent');
  assertEqual(notFoundRoute.status, 404, '未知路由返回 404');

  // ===== T17: 无效 JSON =====
  console.log('\nT17: 无效 JSON');
  const badJson = await new Promise((resolve) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: baseUrl.port,
      path: '/api/engine/run',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.write('{invalid json}');
    req.end();
  });
  assertEqual(badJson.status, 400, '无效 JSON 返回 400');

  // ===== Summary =====
  console.log(`\n=== 测试结果 ===`);
  console.log(`通过: ${passed} / ${passed + failed}`);
  if (failed > 0) {
    console.log(`失败: ${failed}`);
  }

  server.close();
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('测试运行错误:', err);
  if (server) server.close();
  process.exit(1);
});
