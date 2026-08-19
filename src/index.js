/**
 * @file 应用入口
 * 启动 Express 服务器
 */

try { process.loadEnvFile(); } catch {}

import { createServer } from './api/server.js';

const PORT = process.env.PORT || 3000;
const app = createServer();

app.listen(PORT, () => {
  console.log(`\n  饮食冲突协调引擎 MVP 已启动`);
  console.log(`  服务地址: http://localhost:${PORT}`);
  console.log(`  AI 模型: ${process.env.DEEPSEEK_MODEL || 'deepseek-chat'} (${process.env.DEEPSEEK_API_KEY ? '已配置' : '未配置'})`);
  console.log(`  API 端点:`);
  console.log(`    GET  /api/health              健康检查`);
  console.log(`    POST /api/ai/diet-plan         AI 个性化饮食推荐`);
  console.log(`    GET  /api/rules               规则列表`);
  console.log(`    POST /api/engine/run          运行引擎`);
  console.log(`    POST /api/recipes/generate     生成一周食谱`);
  console.log(`    GET  /api/foods                食物数据库信息`);
  console.log(`    GET  /api/foods/search?q=      搜索食物`);
  console.log(`    GET  /api/foods/:id            按ID获取食物`);
  console.log(`    POST /api/foods/calculate      营养计算`);
  console.log(`    GET  /api/foods/nutrient/:n     按营养素筛选`);
  console.log(`    GET  /api/foods/alternatives/:name  低钾替代\n`);
});
