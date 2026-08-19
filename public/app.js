// ===== 前端逻辑 =====

function calcBMI(w, h) { return w / Math.pow(h / 100, 2); }

function el(tag, opts = {}) {
  const e = document.createElement(tag);
  if (opts.className) e.className = opts.className;
  if (opts.text != null) e.textContent = opts.text;
  if (opts.html != null) e.innerHTML = opts.html;
  return e;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function getCheckboxValues(groupId) {
  const group = document.getElementById(groupId);
  if (!group) return [];
  return Array.from(group.querySelectorAll('.cb-item input:checked'))
    .map(cb => cb.value);
}

function bindCheckboxGroup(groupId) {
  const group = document.getElementById(groupId);
  if (!group) return;
  group.querySelectorAll('.cb-item').forEach(item => {
    const cb = item.querySelector('input[type="checkbox"]');
    function sync() { item.classList.toggle('active', cb.checked); }
    sync();
    item.addEventListener('click', e => {
      e.preventDefault();
      cb.checked = !cb.checked;
      sync();
    });
  });
}

function collectInput() {
  return {
    stroke: {
      phase: document.getElementById('stroke-phase').value,
      dysphagia: parseInt(document.getElementById('stroke-dysphagia').value),
    },
    diabetes: {
      type: parseInt(document.getElementById('dm-type').value),
      nephropathy: document.getElementById('dm-nephropathy').value,
    },
    heartFailure: {
      nyha: parseInt(document.getElementById('hf-nyha').value),
      congestion: document.getElementById('hf-congestion').value,
      cachexia: document.getElementById('hf-cachexia').value,
    },
    medications: {
      cardiac: getCheckboxValues('cardiac-meds'),
      anticoagulant: getCheckboxValues('anticoag-meds'),
      diabetes: getCheckboxValues('dm-meds'),
      lipid: getCheckboxValues('lipid-meds'),
    },
    vitals: {
      age: parseInt(document.getElementById('vitals-age').value),
      weight: parseFloat(document.getElementById('vitals-weight').value),
      height: parseFloat(document.getElementById('vitals-height').value),
      activity: document.getElementById('vitals-activity').value,
    },
  };
}

// ===== 认证模块 =====

let authToken = localStorage.getItem('diet_token');
let currentUser = localStorage.getItem('diet_user');

function getAuthHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (authToken) h['Authorization'] = `Bearer ${authToken}`;
  return h;
}

function updateAuthUI() {
  const userBadge = document.getElementById('user-status-badge');
  const btnAuth = document.getElementById('btn-auth');
  const btnHistory = document.getElementById('btn-history');
  if (authToken && currentUser) {
    userBadge.textContent = currentUser;
    userBadge.style.display = 'inline-block';
    btnAuth.textContent = '退出';
    btnHistory.style.display = 'inline-block';
  } else {
    userBadge.style.display = 'none';
    btnAuth.textContent = '登录';
    btnHistory.style.display = 'none';
  }
}

async function doLogin(username, password) {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '登录失败');
  authToken = data.token;
  currentUser = data.user.username;
  localStorage.setItem('diet_token', authToken);
  localStorage.setItem('diet_user', currentUser);
  updateAuthUI();
  loadHistory();
  restoreLastInput();
}

async function doRegister(username, password) {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '注册失败');
  authToken = data.token;
  currentUser = data.user.username;
  localStorage.setItem('diet_token', authToken);
  localStorage.setItem('diet_user', currentUser);
  updateAuthUI();
}

function logout() {
  authToken = null;
  currentUser = null;
  localStorage.removeItem('diet_token');
  localStorage.removeItem('diet_user');
  updateAuthUI();
  document.getElementById('history-sidebar').style.display = 'none';
}

// ===== 历史记录 =====

async function loadHistory() {
  if (!authToken) return;
  try {
    const res = await fetch('/api/history', { headers: getAuthHeaders() });
    if (!res.ok) return;
    const data = await res.json();
    renderHistoryList(data.history || []);
  } catch (e) { console.error('loadHistory', e); }
}

function renderHistoryList(history) {
  const list = document.getElementById('history-list');
  list.textContent = '';
  if (history.length === 0) {
    list.appendChild(el('div', { className: 'placeholder', text: '暂无历史记录' }));
    return;
  }
  history.forEach(h => {
    const item = el('div', { className: 'history-item' });
    const time = new Date(h.createdAt).toLocaleString('zh-CN');
    item.appendChild(el('div', { className: 'history-item-time', text: time }));
    const diseases = [];
    if (h.diseases) {
      if (h.diseases.stroke) diseases.push('脑梗');
      if (h.diseases.diabetes) diseases.push('糖尿病');
      if (h.diseases.heartFailure) diseases.push(`心衰${h.diseases.heartFailure}级`);
    }
    item.appendChild(el('div', { className: 'history-item-summary', text: diseases.join(' + ') || '方案' }));
    item.addEventListener('click', () => loadHistoryDetail(h.id));
    list.appendChild(item);
  });
}

async function loadHistoryDetail(id) {
  try {
    const res = await fetch(`/api/history/${id}`, { headers: getAuthHeaders() });
    if (!res.ok) return;
    const entry = await res.json();
    if (entry.input) restoreInput(entry.input);
    if (entry.engineResult) {
      currentEngineResult = entry.engineResult;
      renderBoundaries(entry.engineResult);
      renderWarnings(entry.engineResult);
      updateStatusBadge(entry.engineResult.conflictCount || 0);
    }
    if (entry.aiResult) {
      currentAIResult = entry.aiResult;
      renderAIPlan(entry.aiResult);
    }
    if (entry.recipePlan) {
      currentPlan = entry.recipePlan;
      renderRecipe(entry.recipePlan, entry.engineResult || currentEngineResult);
    }
    document.getElementById('history-sidebar').style.display = 'none';
  } catch (e) { console.error('loadHistoryDetail', e); }
}

async function saveCurrentToHistory() {
  if (!authToken || !currentInput) return;
  try {
    await fetch('/api/history/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        input: currentInput,
        engineResult: currentEngineResult,
        aiResult: currentAIResult,
        recipePlan: currentPlan,
      }),
    });
  } catch (e) { console.error('saveHistory', e); }
}

// ===== 输入恢复 =====

function restoreInput(input) {
  if (!input) return;
  if (input.stroke) {
    if (input.stroke.phase) document.getElementById('stroke-phase').value = input.stroke.phase;
    if (input.stroke.dysphagia != null) document.getElementById('stroke-dysphagia').value = input.stroke.dysphagia;
  }
  if (input.diabetes) {
    if (input.diabetes.type != null) document.getElementById('dm-type').value = input.diabetes.type;
    if (input.diabetes.nephropathy) document.getElementById('dm-nephropathy').value = input.diabetes.nephropathy;
  }
  if (input.heartFailure) {
    if (input.heartFailure.nyha != null) document.getElementById('hf-nyha').value = input.heartFailure.nyha;
    if (input.heartFailure.congestion) document.getElementById('hf-congestion').value = input.heartFailure.congestion;
    if (input.heartFailure.cachexia) document.getElementById('hf-cachexia').value = input.heartFailure.cachexia;
  }
  if (input.medications) {
    restoreCheckboxes('cardiac-meds', input.medications.cardiac);
    restoreCheckboxes('anticoag-meds', input.medications.anticoagulant);
    restoreCheckboxes('dm-meds', input.medications.diabetes);
    restoreCheckboxes('lipid-meds', input.medications.lipid);
  }
  if (input.vitals) {
    if (input.vitals.age != null) document.getElementById('vitals-age').value = input.vitals.age;
    if (input.vitals.weight != null) document.getElementById('vitals-weight').value = input.vitals.weight;
    if (input.vitals.height != null) document.getElementById('vitals-height').value = input.vitals.height;
    if (input.vitals.activity) document.getElementById('vitals-activity').value = input.vitals.activity;
    const w = parseFloat(document.getElementById('vitals-weight').value);
    const h = parseFloat(document.getElementById('vitals-height').value);
    if (w && h) document.getElementById('vitals-bmi').value = calcBMI(w, h).toFixed(1);
  }
  // 触发吞咽提示更新
  document.getElementById('stroke-dysphagia').dispatchEvent(new Event('change'));
}

function restoreCheckboxes(groupId, values) {
  if (!values || !Array.isArray(values)) return;
  const group = document.getElementById(groupId);
  if (!group) return;
  group.querySelectorAll('.cb-item').forEach(item => {
    const cb = item.querySelector('input[type="checkbox"]');
    if (cb) {
      cb.checked = values.includes(cb.value);
      item.classList.toggle('active', cb.checked);
    }
  });
}

async function restoreLastInput() {
  if (!authToken) return;
  try {
    const res = await fetch('/api/history', { headers: getAuthHeaders() });
    if (!res.ok) return;
    const data = await res.json();
    if (data.history && data.history.length > 0) {
      const latest = data.history[0];
      const detail = await fetch(`/api/history/${latest.id}`, { headers: getAuthHeaders() });
      if (detail.ok) {
        const entry = await detail.json();
        if (entry.input) restoreInput(entry.input);
      }
    }
  } catch (e) { console.error('restoreLastInput', e); }
}

// ===== API 调用 =====

async function callAIDietPlan(input) {
  const res = await fetch('/api/ai/diet-plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'AI 推荐生成失败');
  }
  return res.json();
}

async function callEngine(input) {
  const res = await fetch('/api/engine/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || '引擎运行失败');
  }
  return res.json();
}

async function callRecipeGen(input) {
  const res = await fetch('/api/recipes/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || '食谱生成失败');
  }
  return res.json();
}

// ===== AI 推荐渲染 =====

function renderAIPlan(aiResult, fullResponse) {
  const container = document.getElementById('ai-content');
  container.textContent = '';

  if (!aiResult || !aiResult.plan) {
    container.appendChild(el('div', { className: 'placeholder', text: 'AI 推荐方案生成失败' }));
    return;
  }

  const plan = aiResult.plan;
  const opt = fullResponse?.optimization || aiResult.optimization || {};

  // 评级徽章 + 调优信息
  if (opt.grade) {
    const gradeBar = el('div', { className: `grade-bar grade-${opt.grade.toLowerCase()}` });
    const gradeLeft = el('div', { className: 'grade-left' });
    gradeLeft.appendChild(el('span', { className: 'grade-badge', text: opt.grade }));
    const gradeText = opt.grade_a_achieved
      ? '营养师评估A级达标 · 已通过全部安全约束'
      : `评级 ${opt.grade} · 部分指标未达标，建议人工复核`;
    gradeLeft.appendChild(el('span', { className: 'grade-text', text: gradeText }));
    gradeBar.appendChild(gradeLeft);

    const gradeRight = el('div', { className: 'grade-right' });
    if (opt.iterations) {
      gradeRight.appendChild(el('span', { className: 'grade-meta', text: `调优迭代 ${opt.iterations} 次` }));
    }
    if (opt.grade_details?.summary) {
      const s = opt.grade_details.summary;
      const passDays = (opt.grade_details.dayMetrics || []).filter(d =>
        d.energyOk && d.kOk && d.naOk && d.fluidOk && d.proteinOk
      ).length;
      gradeRight.appendChild(el('span', { className: 'grade-meta', text: `达标 ${passDays}/7 天` }));
    }
    gradeBar.appendChild(gradeRight);
    container.appendChild(gradeBar);
  }

  // 每日营养达标表格
  if (opt.grade_details?.dayMetrics?.length > 0) {
    container.appendChild(el('div', { className: 'ai-section-title', text: '每日营养达标分析' }));
    const tableWrap = el('div', { className: 'nutrition-table-wrap' });
    const table = el('table', { className: 'nutrition-table' });
    const thead = el('thead');
    thead.innerHTML = '<tr><th>天</th><th>能量(kcal)</th><th>蛋白质(g)</th><th>钾(mg)</th><th>钠(mg)</th><th>液体(ml)</th><th>结果</th></tr>';
    table.appendChild(thead);
    const tbody = el('tbody');
    const summary = opt.grade_details.summary || {};
    opt.grade_details.dayMetrics.forEach(d => {
      const tr = el('tr');
      const allPass = d.energyOk && d.kOk && d.naOk && d.fluidOk && d.proteinOk;
      tr.className = allPass ? 'pass' : 'fail';
      tr.innerHTML = `<td>Day ${d.day}</td><td>${d.energy}</td><td>${parseFloat(d.protein).toFixed(4)}</td><td>${parseFloat(d.potassium).toFixed(4)}</td><td>${parseFloat(d.sodium).toFixed(4)}</td><td>${d.fluid}</td><td class="${allPass ? 'pass-tag' : 'fail-tag'}">${allPass ? 'PASS' : 'FAIL'}</td>`;
      tbody.appendChild(tr);
    });
    if (summary.targetEnergy) {
      const tr = el('tr', { className: 'target-row' });
      tr.innerHTML = `<td>目标/限制</td><td>${summary.targetEnergy}</td><td>≥${summary.proteinTarget}</td><td>≤${summary.kLimit}</td><td>≤${summary.naLimit}</td><td>≤${summary.fluidLimit}</td><td>—</td>`;
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    container.appendChild(tableWrap);
  }

  // 调优日志
  if (opt.log?.length > 0) {
    container.appendChild(el('div', { className: 'ai-section-title', text: '自动调优日志' }));
    const logDiv = el('div', { className: 'optimization-log' });
    opt.log.forEach(dayLog => {
      const dayItem = el('div', { className: 'opt-log-day' });
      dayItem.appendChild(el('div', { className: 'opt-log-day-header', text: `Day ${dayLog.day}` }));
      dayLog.adjustments.forEach(adj => {
        dayItem.appendChild(el('div', { className: 'opt-log-item', text: adj }));
      });
      logDiv.appendChild(dayItem);
    });
    container.appendChild(logDiv);
  }

  // 头部
  const header = el('div', { className: 'ai-plan-header' });
  header.appendChild(el('h3', { text: 'AI 个性化一周饮食推荐方案' }));
  const metaParts = [];
  if (plan.daily_calories) metaParts.push(`每日热量目标 ${plan.daily_calories}`);
  if (aiResult.model) metaParts.push(`模型: ${aiResult.model}`);
  header.appendChild(el('div', { className: 'ai-meta', text: metaParts.join(' · ') }));
  container.appendChild(header);

  // 统计卡片
  if (plan.macronutrients || plan.daily_calories) {
    const stats = el('div', { className: 'ai-stats' });
    if (plan.daily_calories) {
      stats.appendChild(makeStatCard('每日总热量', plan.daily_calories, 'kcal/day'));
    }
    if (plan.macronutrients) {
      const m = plan.macronutrients;
      if (m.carbs) stats.appendChild(makeStatCard('碳水化合物', m.carbs, '%'));
      if (m.protein) stats.appendChild(makeStatCard('蛋白质', m.protein, '%'));
      if (m.fat) stats.appendChild(makeStatCard('脂肪', m.fat, '%'));
    }
    container.appendChild(stats);
  }

  // 疾病特定原则
  if (plan.disease_principles && plan.disease_principles.length > 0) {
    container.appendChild(el('div', { className: 'ai-section-title', text: '疾病针对性饮食原则' }));
    const principles = el('div', { className: 'ai-principles' });
    plan.disease_principles.forEach(p => {
      const item = el('div', { className: 'ai-principle' });
      item.appendChild(el('span', { className: 'disease', text: p.disease }));
      item.appendChild(el('span', { className: 'text', text: p.principle }));
      principles.appendChild(item);
    });
    container.appendChild(principles);
  }

  // 一周食谱
  const weekData = plan.weekly_plan || (plan.meals ? [plan.meals] : null);
  if (weekData && Array.isArray(weekData) && weekData.length > 0) {
    const isWeek = !!plan.weekly_plan;
    container.appendChild(el('div', { className: 'ai-section-title', text: isWeek ? 'AI 生成的一周食谱' : 'AI 每日餐次方案' }));

    weekData.forEach((dayPlan, idx) => {
      if (isWeek) {
        const dayCard = el('div', { className: 'ai-day-card' });
        dayCard.appendChild(el('div', { className: 'ai-day-header', text: `第 ${dayPlan.day || idx + 1} 天` }));
        const mealsDiv = el('div', { className: 'ai-meals' });
        const mealMap = [
          ['breakfast', '早餐'],
          ['morning_snack', '上午加餐'],
          ['lunch', '午餐'],
          ['afternoon_snack', '下午加餐'],
          ['dinner', '晚餐'],
        ];
        mealMap.forEach(([key, label]) => {
          const meal = dayPlan[key];
          if (meal) mealsDiv.appendChild(makeAIMealCard(meal, label));
        });
        dayCard.appendChild(mealsDiv);
        container.appendChild(dayCard);
      } else {
        const mealMap = [
          ['breakfast', '早餐'],
          ['lunch', '午餐'],
          ['dinner', '晚餐'],
          ['snack', '加餐'],
        ];
        mealMap.forEach(([key, label]) => {
          const meal = dayPlan[key];
          if (meal) container.appendChild(makeAIMealCard(meal, label));
        });
      }
    });
  }

  // 安全注意事项
  if (plan.safety_notes && plan.safety_notes.length > 0) {
    container.appendChild(el('div', { className: 'ai-section-title', text: '安全注意事项' }));
    const safetyDiv = el('div', { className: 'ai-safety-list' });
    plan.safety_notes.forEach(note => {
      const item = el('div', { className: 'ai-safety-item' });
      item.appendChild(el('span', { className: 'icon', text: '!' }));
      item.appendChild(el('span', { text: note }));
      safetyDiv.appendChild(item);
    });
    container.appendChild(safetyDiv);
  }

  // 一周建议
  if (plan.weekly_tips && plan.weekly_tips.length > 0) {
    container.appendChild(el('div', { className: 'ai-section-title', text: '一周饮食建议' }));
    const tipsDiv = el('div', { className: 'ai-tips' });
    plan.weekly_tips.forEach(tip => {
      tipsDiv.appendChild(el('div', { className: 'ai-tip', text: tip }));
    });
    container.appendChild(tipsDiv);
  }
}

function makeStatCard(label, value, unit) {
  const card = el('div', { className: 'ai-stat-card' });
  card.appendChild(el('div', { className: 'label', text: label }));
  const valDiv = el('div', { className: 'value' });
  valDiv.textContent = String(value);
  card.appendChild(valDiv);
  card.appendChild(el('div', { className: 'unit', text: unit }));
  return card;
}

function makeAIMealCard(meal, label) {
  const card = el('div', { className: 'ai-meal-card' });
  const header = el('div', { className: 'ai-meal-header' });
  const name = meal.name || label;
  header.appendChild(el('span', { className: 'ai-meal-name', text: `${label} · ${name}` }));
  if (meal.calories) {
    header.appendChild(el('span', { className: 'ai-meal-cal', text: meal.calories }));
  }
  card.appendChild(header);

  if (meal.items && meal.items.length > 0) {
    const itemsDiv = el('div', { className: 'ai-meal-items' });
    meal.items.forEach(item => {
      let text;
      if (typeof item === 'string') {
        text = item;
      } else if (item.food && item.amount) {
        text = `${item.food} ${item.amount}`;
      } else if (item.food) {
        text = item.food;
      } else {
        text = JSON.stringify(item);
      }
      itemsDiv.appendChild(el('span', { className: 'ai-meal-item', text }));
    });
    card.appendChild(itemsDiv);
  }

  if (meal.notes) {
    card.appendChild(el('div', { className: 'ai-meal-notes', text: meal.notes }));
  }

  return card;
}

// ===== 规则引擎结果渲染 =====

function renderBoundaries(result) {
  const grid = document.getElementById('boundary-grid');
  grid.textContent = '';

  result.boundaries.forEach(b => {
    const card = el('div', { className: `boundary-card ${b.conflict}` });
    card.appendChild(el('div', { className: 'bc-label', text: b.label }));
    card.appendChild(el('div', { className: 'bc-value', text: b.value }));
    card.appendChild(el('div', { className: 'bc-source', text: b.source }));
    const conflictText = b.conflict === 'high' ? '高冲突·已裁决' : b.conflict === 'mid' ? '中冲突·取最严' : '协同一致';
    card.appendChild(el('span', { className: 'bc-conflict ' + b.conflict, text: conflictText }));
    grid.appendChild(card);
  });
}

function renderWarnings(result) {
  const list = document.getElementById('warning-list');
  list.textContent = '';

  if (result.warnings.length === 0) {
    const ok = el('div', {
      text: '无冲突预警。当前饮食方案三病协同一致。',
    });
    ok.style.cssText = 'padding:0.6rem;background:var(--accent-light);border-radius:6px;font-size:0.82rem;color:var(--accent);';
    list.appendChild(ok);
    return;
  }

  result.warnings.forEach(w => {
    const item = el('div', { className: `warning-item ${w.level}` });
    const icon = w.level === 'high' ? '!' : '\u26a0';
    item.appendChild(el('span', { className: 'wi-icon', text: icon }));
    item.appendChild(el('span', { text: w.text }));
    list.appendChild(item);
  });
}

function updateStatusBadge(count) {
  const badge = document.getElementById('status-badge');
  if (count === 0) {
    badge.textContent = '三病协同一致';
    badge.className = 'status-badge low';
  } else {
    badge.textContent = `${count}项冲突已协调`;
    badge.className = count >= 3 ? 'status-badge high' : 'status-badge mid';
  }
}

// ===== 食谱渲染 =====

function renderRecipe(plan, engineResult) {
  const section = document.getElementById('recipe-section');
  section.textContent = '';

  if (plan.blocked) {
    const blockedDiv = el('div', { text: plan.reason });
    blockedDiv.style.cssText = 'padding:1rem;color:var(--danger);font-weight:600;';
    section.appendChild(blockedDiv);
    return;
  }

  const days = plan.days;

  const recipeHeader = el('div', { className: 'recipe-header' });
  recipeHeader.appendChild(el('h2', { className: 'panel-title', text: '一周食谱推荐' }));
  const dlBtn = el('button', { className: 'btn-download', text: '下载食谱方案' });
  dlBtn.id = 'btn-download';
  recipeHeader.appendChild(dlBtn);
  section.appendChild(recipeHeader);

  const tabsEl = el('div', { className: 'recipe-tabs' });
  const contentEl = el('div');
  const summaryEl = el('div', { className: 'recipe-summary' });
  section.appendChild(tabsEl);
  section.appendChild(contentEl);
  section.appendChild(summaryEl);

  days.forEach((d, i) => {
    const tab = el('div', { className: 'recipe-tab' + (i === 0 ? ' active' : ''), text: d.day });
    tab.addEventListener('click', () => showDay(i));
    tabsEl.appendChild(tab);
  });

  function showDay(idx) {
    tabsEl.querySelectorAll('.recipe-tab').forEach((t, i) => {
      t.classList.toggle('active', i === idx);
    });
    const day = days[idx];
    contentEl.textContent = '';

    day.meals.forEach(m => {
      const row = el('div', { className: 'recipe-meal' });

      const top = el('div', { className: 'meal-top' });
      top.appendChild(el('span', { className: 'meal-time', text: m.slot }));
      top.appendChild(el('span', { className: 'meal-name', text: m.name }));
      row.appendChild(top);

      if (Array.isArray(m.ingredients) && m.ingredients.length > 0) {
        const ingredsDiv = el('div', { className: 'meal-ingredients' });
        ingredsDiv.textContent = m.ingredients.map(i => `${i.name} ${i.grams}g`).join(' · ');
        row.appendChild(ingredsDiv);
      }

      if (m.nutrition) {
        const nutGrid = el('div', { className: 'meal-nutrition-grid' });
        const nutrients = [
          ['能量', m.nutrition.energy, 'kcal'],
          ['蛋白', parseFloat(m.nutrition.protein).toFixed(4), 'g'],
          ['钠', parseFloat(m.nutrition.sodium).toFixed(4), 'mg'],
          ['钾', parseFloat(m.nutrition.potassium).toFixed(4), 'mg'],
          ['液体', m.nutrition.fluid, 'ml'],
        ];
        nutrients.forEach(([label, val, unit]) => {
          const span = el('span', { className: 'nutrient' });
          span.textContent = `${label} `;
          span.appendChild(el('b', { text: String(val) }));
          span.appendChild(document.createTextNode(unit));
          nutGrid.appendChild(span);
        });
        row.appendChild(nutGrid);
      }

      if (m.substitutions && m.substitutions.length > 0) {
        const subDiv = el('div', { className: 'meal-substitutions' });
        m.substitutions.forEach(s => {
          subDiv.appendChild(el('div', {
            className: 'substitution-item',
            text: `\u2192 ${s.from} \u2192 ${s.to} (${s.reason})`,
          }));
        });
        row.appendChild(subDiv);
      }

      contentEl.appendChild(row);
    });

    const checksDiv = el('div', { className: 'day-checks' });
    day.checks.forEach(c => {
      const cls = c.pass ? 'pass' : 'fail';
      const icon = c.pass ? '\u2713' : '\u26a0';
      checksDiv.appendChild(el('span', { className: 'meal-check ' + cls, text: `${c.label}: ${c.value} ${icon}` }));
    });
    contentEl.appendChild(checksDiv);

    const t = day.nutrition;
    const totalsDiv = el('div', { className: 'day-totals' });
    totalsDiv.appendChild(el('span', { text: '日合计：' }));
    const totals = [
      ['能量', t.energy, 'kcal'],
      ['蛋白', parseFloat(t.protein).toFixed(4), 'g'],
      ['钠', parseFloat(t.sodium).toFixed(4), 'mg'],
      ['钾', parseFloat(t.potassium).toFixed(4), 'mg'],
      ['液体', t.fluid, 'ml'],
    ];
    totals.forEach(([label, val, unit]) => {
      const span = el('span', { className: 'nt' });
      span.textContent = `${label} `;
      span.appendChild(el('b', { text: String(val) }));
      span.appendChild(document.createTextNode(unit));
      totalsDiv.appendChild(span);
    });
    contentEl.appendChild(totalsDiv);
  }

  showDay(0);

  const s = plan.weeklySummary;
  summaryEl.textContent = '';
  const summaryRow = el('div', { className: 'summary-row' });
  const summaryItems = [
    [`${s.allPassDays}`, '/7天营养校验通过'],
    ['日均能量', ` ${s.avgEnergy} kcal`],
    ['日均钠', ` ${s.avgSodium} mg`],
    ['日均液体', ` ${s.avgFluid} ml`],
    ['食谱池', ` ${s.recipePoolSize} 份`],
  ];
  summaryItems.forEach((item, i) => {
    const span = el('span', { className: 'summary-item' });
    if (i === 0) {
      span.appendChild(el('b', { text: item[0] }));
      span.appendChild(document.createTextNode(item[1]));
    } else {
      span.appendChild(document.createTextNode(item[0]));
      span.appendChild(el('b', { text: item[1] }));
    }
    summaryRow.appendChild(span);
  });
  summaryEl.appendChild(summaryRow);

  // 绑定下载按钮
  dlBtn.addEventListener('click', () => {
    if (!currentInput || !currentEngineResult || !currentPlan) {
      alert('请先生成饮食推荐方案');
      return;
    }
    downloadMealPlan(currentInput, currentEngineResult, currentPlan, currentAIResult);
  });
}

// ===== 下载功能 =====

function collectInputSummary(input) {
  const bmi = calcBMI(input.vitals.weight, input.vitals.height).toFixed(1);
  const diseases = [];
  diseases.push('脑梗' + (input.stroke.phase === 'recovery' ? '恢复期' : '后遗症期'));
  diseases.push(input.diabetes.type + '型糖尿病' + (input.diabetes.nephropathy !== 'no' ? '(肾病)' : ''));
  diseases.push('心衰' + ['I','II','III','IV'][input.heartFailure.nyha - 1] + '级');
  const meds = [];
  if (input.medications.cardiac.length) meds.push(input.medications.cardiac.join('/'));
  if (input.medications.anticoagulant.length) meds.push(input.medications.anticoagulant.join('/'));
  if (input.medications.diabetes.length) meds.push(input.medications.diabetes.join('/'));
  if (input.medications.lipid && input.medications.lipid.length) meds.push(input.medications.lipid.join('/'));
  return {
    diseases: diseases.join(' + '),
    meds: meds.join(' + '),
    age: input.vitals.age + '岁',
    bmi: 'BMI ' + bmi,
    weight: input.vitals.weight + 'kg',
    height: input.vitals.height + 'cm',
    activity: { bed: '卧床', limited: '可下床', moderate: '中度活动' }[input.vitals.activity],
  };
}

function generateDownloadHTML(input, engineResult, plan, aiResult) {
  const summary = collectInputSummary(input);
  const bmi = calcBMI(input.vitals.weight, input.vitals.height).toFixed(1);
  const now = new Date();
  const dateStr = `${now.getFullYear()}年${now.getMonth()+1}月${now.getDate()}日`;

  const boundariesHTML = engineResult.boundaries.map(b => {
    const cls = b.conflict || 'low';
    const tagText = b.conflict === 'high' ? '高冲突·已裁决' : b.conflict === 'mid' ? '中冲突·取最严' : '协同一致';
    return `<div class="bc ${cls}">
      <div class="bc-rule">${escapeHtml(b.rule)}</div>
      <div class="bc-label">${escapeHtml(b.label)} <span class="tag ${cls}">${escapeHtml(tagText)}</span></div>
      <div class="bc-value">${escapeHtml(b.value)}</div>
      <div class="bc-source">${escapeHtml(b.source)}</div>
    </div>`;
  }).join('');

  const warningsHTML = engineResult.warnings.length === 0
    ? '<p class="ok">无冲突预警。当前饮食方案三病协同一致。</p>'
    : engineResult.warnings.map(w => `<div class="warn ${w.level}"><strong>${w.level === 'high' ? '!' : '\u26a0'}</strong> ${escapeHtml(w.text)}</div>`).join('');

  let daysHTML = '';
  if (plan.blocked) {
    daysHTML = `<div class="blocked">${escapeHtml(plan.reason)}</div>`;
  } else {
    daysHTML = plan.days.map(day => {
      const mealsHTML = day.meals.map(m => {
        const ingreds = Array.isArray(m.ingredients) && m.ingredients.length > 0
          ? '<div class="mi">' + escapeHtml(m.ingredients.map(i => `${i.name} ${i.grams}g`).join(' · ')) + '</div>'
          : '';
        const nut = m.nutrition
          ? `<div class="mn">${escapeHtml(m.nutrition.energy)}kcal | 蛋白${parseFloat(m.nutrition.protein).toFixed(4)}g | 钠${parseFloat(m.nutrition.sodium).toFixed(4)}mg | 钾${parseFloat(m.nutrition.potassium).toFixed(4)}mg | 液体${escapeHtml(m.nutrition.fluid)}ml</div>`
          : '';
        return `<div class="meal"><div class="mt">${escapeHtml(m.slot)}</div><div class="mn-name">${escapeHtml(m.name)}</div>${ingreds}${nut}</div>`;
      }).join('');

      const checksHTML = day.checks.map(c => {
        const cls = c.pass ? 'pass' : 'fail';
        const icon = c.pass ? '\u2713' : '\u26a0';
        return `<span class="check ${cls}">${escapeHtml(c.label)}: ${escapeHtml(c.value)} ${icon}</span>`;
      }).join('');

      const t = day.nutrition;
      return `<div class="day">
        <h3>${escapeHtml(day.day)}</h3>
        ${mealsHTML}
        <div class="checks">${checksHTML}</div>
        <div class="totals">日合计：能量${escapeHtml(t.energy)}kcal | 蛋白${parseFloat(t.protein).toFixed(4)}g | 钠${parseFloat(t.sodium).toFixed(4)}mg | 钾${parseFloat(t.potassium).toFixed(4)}mg | 液体${escapeHtml(t.fluid)}ml</div>
      </div>`;
    }).join('');
  }

  const s = plan.weeklySummary || {};
  const summaryHTML = plan.blocked ? '' : `
    <div class="wk-summary">
      <h3>一周概要</h3>
      <p>营养校验通过：${escapeHtml(s.allPassDays)}/7天 | 日均能量${escapeHtml(s.avgEnergy)}kcal | 日均钠${escapeHtml(s.avgSodium)}mg | 日均液体${escapeHtml(s.avgFluid)}ml | 食谱池${escapeHtml(s.recipePoolSize)}份</p>
    </div>`;

  // AI 推荐方案 HTML
  let aiHTML = '';
  if (aiResult && aiResult.plan) {
    const ai = aiResult.plan;
    const meta = [
      ai.daily_calories ? `每日热量 ${ai.daily_calories}` : '',
      aiResult.model ? `模型: ${aiResult.model}` : '',
    ].filter(Boolean).join(' · ');

    let principlesHTML = '';
    if (ai.disease_principles && ai.disease_principles.length) {
      principlesHTML = ai.disease_principles.map(p =>
        `<div class="ai-principle"><span class="disease">${escapeHtml(p.disease)}</span><span class="text">${escapeHtml(p.principle)}</span></div>`
      ).join('');
    }

    let weekHTML = '';
    const weekData = ai.weekly_plan || (ai.meals ? [ai.meals] : []);
    if (Array.isArray(weekData) && weekData.length > 0) {
      weekHTML = weekData.map((dayPlan, idx) => {
        const dayNum = dayPlan.day || idx + 1;
        const mealMap = ai.weekly_plan
          ? [['breakfast','早餐'],['morning_snack','上午加餐'],['lunch','午餐'],['afternoon_snack','下午加餐'],['dinner','晚餐']]
          : [['breakfast','早餐'],['lunch','午餐'],['dinner','晚餐'],['snack','加餐']];
        const mealsHTML = mealMap.map(([key, label]) => {
          const meal = dayPlan[key];
          if (!meal) return '';
          const items = (meal.items || []).map(item => {
            const text = typeof item === 'string' ? item : (item.food && item.amount ? `${item.food} ${item.amount}` : item.food || '');
            return `<span class="ai-item">${escapeHtml(text)}</span>`;
          }).join('');
          return `<div class="ai-meal"><span class="ai-meal-label">${escapeHtml(label)} · ${escapeHtml(meal.name || '')}</span>${meal.calories ? `<span class="ai-cal">${escapeHtml(meal.calories)}</span>` : ''}<div class="ai-items">${items}</div>${meal.notes ? `<div class="ai-notes">${escapeHtml(meal.notes)}</div>` : ''}</div>`;
        }).join('');
        return `<div class="ai-day"><h4>第 ${dayNum} 天</h4>${mealsHTML}</div>`;
      }).join('');
    }

    let safetyHTML = '';
    if (ai.safety_notes && ai.safety_notes.length) {
      safetyHTML = ai.safety_notes.map(n => `<li>${escapeHtml(n)}</li>`).join('');
      safetyHTML = `<ul class="ai-safety">${safetyHTML}</ul>`;
    }

    let tipsHTML = '';
    if (ai.weekly_tips && ai.weekly_tips.length) {
      tipsHTML = ai.weekly_tips.map(t => `<li>${escapeHtml(t)}</li>`).join('');
      tipsHTML = `<ul class="ai-tips">${tipsHTML}</ul>`;
    }

    aiHTML = `
    <section class="ai-section">
      <h2>AI 个性化一周饮食推荐</h2>
      ${meta ? `<p class="ai-meta">${escapeHtml(meta)}</p>` : ''}
      ${principlesHTML ? `<div class="ai-principles"><h3>疾病针对性饮食原则</h3>${principlesHTML}</div>` : ''}
      ${weekHTML ? `<div class="ai-week"><h3>AI 生成的一周食谱</h3>${weekHTML}</div>` : ''}
      ${safetyHTML ? `<div><h3>安全注意事项</h3>${safetyHTML}</div>` : ''}
      ${tipsHTML ? `<div><h3>一周饮食建议</h3>${tipsHTML}</div>` : ''}
    </section>`;
  }

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>一周饮食食谱推荐方案 - ${escapeHtml(dateStr)}</title>
<style>
:root { --accent: #1b7a3d; --accent2: #c97a2e; --ink: #1a2b1e; --muted: #6b7a6e; --rule: #dde5db; --bg: #f5f8f4; --bg2: #fff; --bg3: #eef4ed; --danger: #c0392b; --warn: #d4a017; }
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif; background: var(--bg); color: var(--ink); line-height: 1.7; font-size: 14px; }
.container { max-width: 900px; margin: 0 auto; padding: 1.5rem; }
.hero { background: linear-gradient(135deg, var(--accent), #2d9e54); color: #fff; padding: 2rem; text-align: center; border-radius: 12px 12px 0 0; }
.hero h1 { font-size: 1.5rem; margin-bottom: 0.3rem; }
.hero p { font-size: 0.88rem; opacity: 0.9; }
.hero .date { font-size: 0.78rem; opacity: 0.8; margin-top: 0.4rem; }
section { background: var(--bg2); padding: 1.5rem; margin-bottom: 1rem; border-radius: 8px; box-shadow: 0 2px 8px rgba(26,43,30,0.04); }
h2 { font-size: 1.15rem; margin-bottom: 0.8rem; padding-bottom: 0.4rem; border-bottom: 2px solid var(--accent); display: inline-block; }
h3 { font-size: 1rem; margin-bottom: 0.5rem; color: var(--accent); }
.patient { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.6rem; margin-top: 0.5rem; }
.pi { background: var(--bg3); padding: 0.6rem 0.9rem; border-radius: 6px; }
.pi .l { font-size: 0.72rem; color: var(--muted); text-transform: uppercase; }
.pi .v { font-size: 0.95rem; font-weight: 700; margin-top: 0.1rem; }
.bc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 0.6rem; }
.bc { background: var(--bg3); padding: 0.7rem 0.9rem; border-radius: 6px; border-left: 3px solid var(--accent); }
.bc.high { border-left-color: var(--danger); }
.bc.mid { border-left-color: var(--warn); }
.bc-rule { font-size: 0.68rem; color: var(--muted); font-weight: 600; }
.bc-label { font-size: 0.85rem; font-weight: 600; margin: 0.1rem 0; }
.bc-value { font-size: 1rem; font-weight: 700; }
.bc-source { font-size: 0.7rem; color: var(--muted); margin-top: 0.1rem; }
.tag { font-size: 0.65rem; padding: 1px 5px; border-radius: 3px; font-weight: 600; }
.tag.high { background: rgba(192,57,43,0.1); color: var(--danger); }
.tag.mid { background: rgba(212,160,23,0.1); color: var(--warn); }
.tag.low { background: rgba(27,122,61,0.08); color: var(--accent); }
.warn { background: rgba(192,57,43,0.08); border-left: 3px solid var(--danger); padding: 0.5rem 0.8rem; border-radius: 6px; margin-bottom: 0.4rem; font-size: 0.82rem; }
.warn.mid { background: rgba(212,160,23,0.1); border-left-color: var(--warn); }
.ok { padding: 0.5rem; background: rgba(27,122,61,0.08); border-radius: 6px; color: var(--accent); font-size: 0.82rem; }
.day { background: var(--bg3); padding: 0.8rem 1rem; border-radius: 8px; margin-bottom: 0.8rem; }
.day h3 { border-bottom: 1px solid var(--rule); padding-bottom: 0.3rem; margin-bottom: 0.5rem; }
.meal { display: grid; grid-template-columns: 80px 1fr; gap: 0.4rem; padding: 0.4rem 0; border-bottom: 1px solid var(--rule); font-size: 0.82rem; }
.mt { font-weight: 700; color: var(--accent); }
.mn-name { font-weight: 600; }
.mi { font-size: 0.75rem; color: var(--muted); grid-column: 2; }
.mn { font-size: 0.72rem; color: var(--muted); grid-column: 2; }
.checks { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.4rem; font-size: 0.72rem; }
.check.pass { color: var(--accent); }
.check.fail { color: var(--danger); }
.totals { margin-top: 0.4rem; font-size: 0.78rem; font-weight: 600; color: var(--accent); }
.wk-summary { background: var(--bg3); padding: 0.7rem 1rem; border-radius: 6px; font-size: 0.82rem; }
.blocked { padding: 1rem; color: var(--danger); font-weight: 600; }
.disclaimer { background: rgba(212,160,23,0.1); padding: 0.6rem 0.9rem; border-radius: 6px; font-size: 0.75rem; line-height: 1.6; }
.ai-section { border: 1px solid var(--accent2); border-radius: 8px; padding: 1.2rem; margin-bottom: 1rem; background: #fffbf5; }
.ai-section h2 { border-bottom-color: var(--accent2); color: var(--accent2); }
.ai-meta { font-size: 0.8rem; color: var(--muted); margin-bottom: 0.6rem; }
.ai-principle { display: flex; gap: 0.4rem; margin-bottom: 0.3rem; font-size: 0.82rem; }
.ai-principle .disease { font-weight: 700; color: var(--accent2); min-width: 80px; }
.ai-day { background: #fff; padding: 0.6rem 0.9rem; border-radius: 6px; margin-bottom: 0.5rem; }
.ai-day h4 { font-size: 0.88rem; color: var(--accent2); margin-bottom: 0.3rem; }
.ai-meal { padding: 0.3rem 0; border-bottom: 1px solid var(--rule); font-size: 0.8rem; }
.ai-meal-label { font-weight: 600; }
.ai-cal { float: right; color: var(--muted); font-size: 0.75rem; }
.ai-items { margin-top: 0.2rem; }
.ai-item { display: inline-block; background: var(--bg3); padding: 1px 6px; border-radius: 3px; margin: 1px 2px; font-size: 0.75rem; }
.ai-notes { font-size: 0.72rem; color: var(--muted); margin-top: 0.1rem; }
.ai-safety, .ai-tips { padding-left: 1.2rem; font-size: 0.8rem; line-height: 1.7; }
footer { text-align: center; padding: 1.5rem; font-size: 0.75rem; color: var(--muted); }
@media print { section { break-inside: avoid; } }
</style>
</head>
<body>
<div class="hero">
  <h1>一周饮食食谱推荐方案</h1>
  <p>${escapeHtml(summary.diseases)} · ${escapeHtml(summary.meds)}</p>
  <p>${escapeHtml(summary.age)} · ${escapeHtml(summary.weight)} / ${escapeHtml(summary.height)} (${escapeHtml(summary.bmi)}) · ${escapeHtml(summary.activity)}</p>
  <div class="date">生成日期：${escapeHtml(dateStr)}</div>
</div>
<div class="container">
  <section>
    <h2>安全饮食边界</h2>
    <div class="bc-grid">${boundariesHTML}</div>
    <div style="margin-top:0.8rem">${warningsHTML}</div>
  </section>
  <section>
    <h2>一周食谱推荐（规则引擎）</h2>
    ${summaryHTML}
    ${daysHTML}
  </section>
  ${aiHTML}
  <div class="disclaimer">
    <strong>免责声明：</strong>本方案基于国家卫健委食养指南和《中国食物成分表标准版(第6版)》1724种食物真实数据计算，AI 推荐由 DeepSeek 大模型生成。不构成医疗方案，请在医生或临床营养师指导下参考使用。
  </div>
</div>
<footer>智能饮食推荐引擎 v0.2 · 数据来源：《中国食物成分表标准版(第6版)》</footer>
</body>
</html>`;
}

function downloadMealPlan(input, engineResult, plan, aiResult) {
  const html = generateDownloadHTML(input, engineResult, plan, aiResult);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const now = new Date();
  const dateStr = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}`;
  a.href = url;
  a.download = `一周食谱推荐_${dateStr}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ===== 食物搜索结果渲染 =====

function renderFoodResults(foods) {
  const container = document.getElementById('food-results');
  container.textContent = '';

  if (!foods || foods.length === 0) {
    container.appendChild(el('div', { className: 'food-empty', text: '未找到匹配的食物' }));
    return;
  }

  foods.forEach(f => {
    const card = el('div', { className: 'food-card' });
    card.dataset.id = f.id;
    card.appendChild(el('div', { className: 'food-name', text: f.name }));

    const nutDiv = el('div', { className: 'food-nutrition' });
    const nutrients = [
      [f.energy, 'kcal'],
      ['蛋白', f.protein, 'g'],
      ['脂肪', f.fat, 'g'],
      ['碳水', f.carbohydrate, 'g'],
      ['钾', f.potassium, 'mg'],
      ['钠', f.sodium, 'mg'],
      ['钙', f.calcium, 'mg'],
      ['铁', f.iron, 'mg'],
    ];
    nutrients.forEach(item => {
      if (item.length === 2) {
        nutDiv.appendChild(el('span', { text: `${item[0]}${item[1]}` }));
      } else {
        nutDiv.appendChild(el('span', { text: `${item[0]}${item[1]}${item[2]}` }));
      }
    });
    card.appendChild(nutDiv);
    container.appendChild(card);
  });
}

// ===== 营养师评估渲染 =====

const ASSESSMENT_HELP = {
  age: '年龄：影响能量系数（≥75岁×0.85，≥65岁×0.90）和蛋白质推荐量。老年人需注意肌少症风险。',
  bmi: 'BMI = 体重(kg) / 身高(m)²。<18.5偏瘦，18.5-23.9正常，24-27.9超重，≥28肥胖。',
  weight: '体重是计算能量和蛋白质需求的基础。心衰患者需关注体重变化，6月内下降>7.5%提示恶病质。',
  activity: '活动能力影响能量消耗。卧床患者能量系数最低，中度活动需适当增加热量。',
  diseases: '三病合并时，饮食约束叠加取最严值。脑梗需关注吞咽功能，糖尿病需控糖控碳，心衰需限钠限液。',
  riskScore: '营养风险评分（0-2低风险，3-5中风险，≥6高风险）。基于年龄、BMI、吞咽障碍、肾病、用药等综合评估。',
  riskLevel: '风险等级：低=常规饮食指导即可；中=需个性化营养方案；高=建议临床营养师介入。',
  energy: '每日总能量 = 标准体重 × 活动系数 × 年龄系数。心衰需控制总热量防体重增加。',
  protein: '蛋白质推荐：≥65岁1.2-1.5g/kg（无肾病）；早期肾病1.0g/kg；显性肾病0.8g/kg。优选优质蛋白。',
  sodium: '钠限制：心衰<2000mg/日（NYHA III-IV），糖尿病合并高血压<1500mg/日。',
  potassium: '钾摄入：使用ACEI/ARB/螺内酯时需监测血钾。肾病患者需限制钾摄入<2000mg/日。',
  fluid: '液体限制：心衰NYHA III-IV<1500ml/日。含汤、粥、水果中的水分也需计入。',
  boundaries: '安全饮食边界由冲突协调引擎生成，三病约束取最严值。高冲突项已自动裁决。',
  interactions: '用药-饮食交互风险：华法林需稳定维K摄入；他汀+贝特避免葡萄柚；地高辛需监测血钾。',
  recipe: '食谱达标分析：7天食谱营养校验通过率。校验包括能量、蛋白质、钠、钾、液体5项。',
  aiSummary: 'AI推荐摘要：DeepSeek大模型基于安全边界生成的个性化方案，含热量目标和三大营养素比例。',
  recommendations: '评估建议：基于国家卫健委食养指南、2026脑梗膳食指南、2023糖尿病指南、2024心衰指南生成。',
  disclaimer: '免责声明：本报告由规则引擎自动生成，仅供参考，不构成医疗诊断。',
};

function makeHelpBtn(key) {
  const btn = el('span', { className: 'help-btn', text: '?' });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    document.querySelectorAll('.help-tooltip.show').forEach(t => t.classList.remove('show'));
    const tooltip = el('div', { className: 'help-tooltip', text: ASSESSMENT_HELP[key] || '暂无说明' });
    btn.parentElement.style.position = 'relative';
    btn.parentElement.appendChild(tooltip);
    requestAnimationFrame(() => tooltip.classList.add('show'));
    const closeHandler = (ev) => {
      if (!tooltip.contains(ev.target) && ev.target !== btn) {
        tooltip.classList.remove('show');
        setTimeout(() => tooltip.remove(), 200);
        document.removeEventListener('click', closeHandler);
      }
    };
    setTimeout(() => document.addEventListener('click', closeHandler), 0);
  });
  return btn;
}

async function callAssessment(input, engineResult, aiResult, recipePlan) {
  const res = await fetch('/api/assessment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input, engineResult, aiResult, recipePlan }),
  });
  if (!res.ok) throw new Error('评估生成失败');
  return res.json();
}

function renderAssessment(report) {
  const section = document.getElementById('assessment-section');
  section.textContent = '';
  if (!report) {
    section.appendChild(el('div', { className: 'placeholder', text: '评估报告生成失败' }));
    return;
  }

  // 患者概况
  const p = report.patientProfile || {};
  const profileCard = el('div', { className: 'assessment-card' });
  const pTitle = el('div', { className: 'assessment-card-title', text: '患者概况' });
  pTitle.appendChild(makeHelpBtn('diseases'));
  profileCard.appendChild(pTitle);
  const profileRows = [
    ['年龄', `${p.age || '—'} 岁`, 'age'],
    ['BMI', p.bmi || '—', 'bmi'],
    ['体重', `${p.weight || '—'} kg`, 'weight'],
    ['身高', `${p.height || '—'} cm`, ''],
    ['活动能力', { bed: '卧床', limited: '可下床', moderate: '中度活动' }[p.activity] || '—', 'activity'],
    ['疾病组合', (p.diseases || []).join(' + ') || '—', 'diseases'],
  ];
  profileRows.forEach(([label, value, helpKey]) => {
    const row = el('div', { className: 'assessment-row' });
    const lab = el('span', { className: 'assessment-label', text: label });
    if (helpKey) lab.appendChild(makeHelpBtn(helpKey));
    row.appendChild(lab);
    row.appendChild(el('span', { className: 'assessment-value', text: String(value) }));
    profileCard.appendChild(row);
  });
  section.appendChild(profileCard);

  // 营养风险评分
  const r = report.riskAssessment || {};
  const riskCard = el('div', { className: 'assessment-card' });
  const rTitle = el('div', { className: 'assessment-card-title', text: '营养风险评分' });
  rTitle.appendChild(makeHelpBtn('riskScore'));
  riskCard.appendChild(rTitle);
  const riskClass = r.level === '高' ? 'high' : r.level === '中' ? 'mid' : 'low';
  const riskRow = el('div', { className: 'assessment-row' });
  riskRow.appendChild(el('span', { className: 'assessment-label', text: '风险等级' }));
  riskRow.appendChild(el('span', { className: `assessment-value ${riskClass}`, text: `${r.level}风险 (${r.score}分)` }));
  riskCard.appendChild(riskRow);
  if (r.items && r.items.length > 0) {
    const itemsRow = el('div', { className: 'assessment-row' });
    itemsRow.appendChild(el('span', { className: 'assessment-label', text: '风险因素' }));
    itemsRow.appendChild(el('span', { className: 'assessment-value', text: r.items.join('、') }));
    riskCard.appendChild(itemsRow);
  }
  section.appendChild(riskCard);

  // 营养目标
  const t = report.nutritionTargets || {};
  const targetCard = el('div', { className: 'assessment-card' });
  const tTitle = el('div', { className: 'assessment-card-title', text: '营养目标' });
  targetCard.appendChild(tTitle);
  const targetRows = [
    ['能量', t.energy, 'energy'],
    ['蛋白质', t.protein, 'protein'],
    ['钠', t.sodium, 'sodium'],
    ['钾', t.potassium, 'potassium'],
    ['液体', t.fluid, 'fluid'],
  ];
  targetRows.forEach(([label, value, helpKey]) => {
    const row = el('div', { className: 'assessment-row' });
    const lab = el('span', { className: 'assessment-label', text: label });
    lab.appendChild(makeHelpBtn(helpKey));
    row.appendChild(lab);
    row.appendChild(el('span', { className: 'assessment-value', text: value || '—' }));
    targetCard.appendChild(row);
  });
  section.appendChild(targetCard);

  // 安全饮食边界
  if (report.safetyBoundaries && report.safetyBoundaries.length > 0) {
    const bCard = el('div', { className: 'assessment-card' });
    const bTitle = el('div', { className: 'assessment-card-title', text: '安全饮食边界' });
    bTitle.appendChild(makeHelpBtn('boundaries'));
    bCard.appendChild(bTitle);
    report.safetyBoundaries.forEach(b => {
      const row = el('div', { className: 'assessment-row' });
      row.appendChild(el('span', { className: 'assessment-label', text: b.label || '—' }));
      const valSpan = el('span', { className: `assessment-value ${b.conflict === 'high' ? 'high' : b.conflict === 'mid' ? 'mid' : 'low'}`, text: b.value || '—' });
      row.appendChild(valSpan);
      bCard.appendChild(row);
    });
    section.appendChild(bCard);
  }

  // 用药-饮食交互风险
  if (report.drugFoodInteractions && report.drugFoodInteractions.length > 0) {
    const iCard = el('div', { className: 'assessment-card' });
    const iTitle = el('div', { className: 'assessment-card-title', text: '用药-饮食交互风险' });
    iTitle.appendChild(makeHelpBtn('interactions'));
    iCard.appendChild(iTitle);
    report.drugFoodInteractions.forEach(i => {
      const row = el('div', { className: 'assessment-row' });
      row.appendChild(el('span', { className: 'assessment-label', text: i.level === 'high' ? '高风险' : '中风险' }));
      row.appendChild(el('span', { className: `assessment-value ${i.level === 'high' ? 'high' : 'mid'}`, text: i.text }));
      iCard.appendChild(row);
    });
    section.appendChild(iCard);
  }

  // 食谱达标分析
  if (report.recipeAnalysis) {
    const ra = report.recipeAnalysis;
    const raCard = el('div', { className: 'assessment-card' });
    const raTitle = el('div', { className: 'assessment-card-title', text: '食谱达标分析' });
    raTitle.appendChild(makeHelpBtn('recipe'));
    raCard.appendChild(raTitle);
    const raRows = [
      ['校验通过', `${ra.allPassDays}/7天`, ''],
      ['日均能量', `${ra.avgEnergy} kcal`, ''],
      ['日均钠', `${ra.avgSodium} mg`, ''],
      ['日均液体', `${ra.avgFluid} ml`, ''],
      ['食谱池', `${ra.recipePoolSize} 份`, ''],
    ];
    raRows.forEach(([label, value]) => {
      const row = el('div', { className: 'assessment-row' });
      row.appendChild(el('span', { className: 'assessment-label', text: label }));
      row.appendChild(el('span', { className: 'assessment-value', text: value }));
      raCard.appendChild(row);
    });
    section.appendChild(raCard);
  }

  // AI推荐摘要
  if (report.aiSummary) {
    const ai = report.aiSummary;
    const aiCard = el('div', { className: 'assessment-card' });
    const aiTitle = el('div', { className: 'assessment-card-title', text: 'AI推荐摘要' });
    aiTitle.appendChild(makeHelpBtn('aiSummary'));
    aiCard.appendChild(aiTitle);
    const aiRows = [
      ['每日热量', ai.dailyCalories ? `${ai.dailyCalories} kcal` : '—'],
      ['三大营养素', ai.macronutrients ? JSON.stringify(ai.macronutrients) : '—'],
      ['疾病原则数', ai.diseasePrinciplesCount || 0],
      ['安全提示数', ai.safetyNotesCount || 0],
    ];
    aiRows.forEach(([label, value]) => {
      const row = el('div', { className: 'assessment-row' });
      row.appendChild(el('span', { className: 'assessment-label', text: label }));
      row.appendChild(el('span', { className: 'assessment-value', text: String(value) }));
      aiCard.appendChild(row);
    });
    section.appendChild(aiCard);
  }

  // 评估建议
  if (report.recommendations && report.recommendations.length > 0) {
    const recCard = el('div', { className: 'assessment-card' });
    const recTitle = el('div', { className: 'assessment-card-title', text: '评估建议' });
    recTitle.appendChild(makeHelpBtn('recommendations'));
    recCard.appendChild(recTitle);
    report.recommendations.forEach(rec => {
      recCard.appendChild(el('div', { className: 'assessment-row', html: `<span class="assessment-value low" style="font-size:0.82rem">${escapeHtml(rec)}</span>` }));
    });
    section.appendChild(recCard);
  }

  // 免责声明
  const discCard = el('div', { className: 'assessment-card' });
  discCard.appendChild(el('div', { className: 'assessment-card-title', text: '免责声明' }));
  const discRow = el('div', { className: 'assessment-row' });
  discRow.appendChild(el('span', { className: 'assessment-label' }));
  const discLabel = el('span', { className: 'assessment-label' });
  discLabel.appendChild(makeHelpBtn('disclaimer'));
  discRow.appendChild(discLabel);
  discRow.appendChild(el('span', { className: 'assessment-value', text: report.disclaimer || '' }));
  discCard.appendChild(discRow);
  section.appendChild(discCard);
}

// ===== 事件绑定 =====

let currentInput = null;
let currentEngineResult = null;
let currentPlan = null;
let currentAIResult = null;

function init() {
  const weightEl = document.getElementById('vitals-weight');
  const heightEl = document.getElementById('vitals-height');
  const bmiEl = document.getElementById('vitals-bmi');

  function updateBMI() {
    const w = parseFloat(weightEl.value);
    const h = parseFloat(heightEl.value);
    bmiEl.value = calcBMI(w, h).toFixed(1);
  }
  weightEl.addEventListener('input', updateBMI);
  heightEl.addEventListener('input', updateBMI);

  const dysphagiaEl = document.getElementById('stroke-dysphagia');
  const dysphagiaHint = document.getElementById('dysphagia-hint');
  function updateDysphagiaHint() {
    const val = parseInt(dysphagiaEl.value);
    if (val >= 3) {
      dysphagiaHint.textContent = '等级\u22653，食谱生成将暂停，建议就医评估';
    } else {
      dysphagiaHint.textContent = '';
    }
  }
  dysphagiaEl.addEventListener('change', updateDysphagiaHint);

  ['cardiac-meds', 'anticoag-meds', 'dm-meds', 'lipid-meds'].forEach(bindCheckboxGroup);

  // Tab 切换
  document.querySelectorAll('.result-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      document.querySelectorAll('.result-tab').forEach(t => t.classList.toggle('active', t === tab));
      document.querySelectorAll('.tab-content').forEach(c => {
        c.classList.toggle('active', c.id === `tab-${target}`);
      });
    });
  });

  // 检查 AI 状态
  fetch('/api/health').then(r => r.json()).then(data => {
    const badge = document.getElementById('ai-status-badge');
    if (data.ai_enabled) {
      badge.textContent = `AI 已启用 · ${data.ai_model || 'deepseek-chat'}`;
      badge.classList.add('enabled');
    } else {
      badge.textContent = 'AI 未启用';
    }
  }).catch(() => {});

  // 生成方案按钮
  document.getElementById('btn-run-engine').addEventListener('click', async () => {
    const btn = document.getElementById('btn-run-engine');
    btn.textContent = '生成中...';
    btn.disabled = true;

    // 切换到 AI Tab
    document.querySelector('.result-tab[data-tab="ai"]').click();

    // 显示加载状态
    document.getElementById('ai-loading').style.display = 'block';
    document.getElementById('ai-content').textContent = '';

    try {
      const input = collectInput();
      currentInput = input;

      // 并行调用：AI 推荐 + 规则引擎 + 食谱生成
      const aiPromise = callAIDietPlan(input);
      const enginePromise = callEngine(input);

      // 先等规则引擎结果（AI 推荐内部也会用到）
      const engineResult = await enginePromise;
      currentEngineResult = engineResult;

      renderBoundaries(engineResult);
      renderWarnings(engineResult);
      updateStatusBadge(engineResult.conflictCount);

      // AI 推荐
      try {
        const aiResult = await aiPromise;
        currentAIResult = aiResult.ai || null;
        if (aiResult.blocked) {
          document.getElementById('ai-content').appendChild(el('div', {
            className: 'placeholder',
            text: aiResult.reason,
          }));
        } else {
          renderAIPlan(aiResult.ai, aiResult);
        }
      } catch (aiErr) {
        currentAIResult = null;
        document.getElementById('ai-content').appendChild(el('div', {
          className: 'placeholder',
          text: `AI 推荐生成失败: ${aiErr.message}`,
        }));
      }

      // 食谱生成
      if (engineResult.recipeBlocked) {
        document.getElementById('recipe-section').textContent = '';
        document.getElementById('recipe-section').appendChild(el('div', {
          className: 'placeholder',
          text: '吞咽障碍等级≥3，食谱生成已暂停',
        }));
      } else {
        try {
          const { plan } = await callRecipeGen(input);
          currentPlan = plan;
          renderRecipe(plan, engineResult);
        } catch (recipeErr) {
          document.getElementById('recipe-section').textContent = '';
          document.getElementById('recipe-section').appendChild(el('div', {
            className: 'placeholder',
            text: `食谱生成失败: ${recipeErr.message}`,
          }));
        }
      }

      // 营养师评估报告
      try {
        const assessmentReport = await callAssessment(input, engineResult, currentAIResult, currentPlan);
        renderAssessment(assessmentReport);
      } catch (assessErr) {
        document.getElementById('assessment-section').textContent = '';
        document.getElementById('assessment-section').appendChild(el('div', {
          className: 'placeholder',
          text: `评估报告生成失败: ${assessErr.message}`,
        }));
      }

      // 保存到历史记录（已登录时）
      if (authToken) saveCurrentToHistory();
    } catch (err) {
      alert('生成失败: ' + err.message);
    } finally {
      document.getElementById('ai-loading').style.display = 'none';
      btn.textContent = '生成饮食推荐方案';
      btn.disabled = false;
    }
  });

  // 食物搜索
  const foodSearchInput = document.getElementById('food-search-input');
  const foodSearchBtn = document.getElementById('btn-food-search');

  async function searchFoods() {
    const q = foodSearchInput.value.trim();
    if (!q) return;
    foodSearchBtn.textContent = '搜索中...';
    foodSearchBtn.disabled = true;

    try {
      const res = await fetch(`/api/foods/search?q=${encodeURIComponent(q)}&limit=20`);
      if (!res.ok) throw new Error('搜索失败');
      const data = await res.json();
      renderFoodResults(data.foods);
    } catch (err) {
      const errDiv = el('div', { className: 'food-error', text: err.message });
      const container = document.getElementById('food-results');
      container.textContent = '';
      container.appendChild(errDiv);
    } finally {
      foodSearchBtn.textContent = '搜索';
      foodSearchBtn.disabled = false;
    }
  }

  foodSearchBtn.addEventListener('click', searchFoods);
  foodSearchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') searchFoods();
  });

  // ===== 认证 UI 事件 =====
  updateAuthUI();

  // 登录/退出按钮
  document.getElementById('btn-auth').addEventListener('click', () => {
    if (authToken) {
      logout();
    } else {
      document.getElementById('auth-modal').style.display = 'flex';
    }
  });

  // 关闭弹窗
  document.getElementById('auth-close').addEventListener('click', () => {
    document.getElementById('auth-modal').style.display = 'none';
  });

  // 点击遮罩关闭
  document.getElementById('auth-modal').addEventListener('click', (e) => {
    if (e.target.id === 'auth-modal') {
      e.target.style.display = 'none';
    }
  });

  // Tab 切换
  document.querySelectorAll('.auth-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.authTab;
      document.querySelectorAll('.auth-tab').forEach(t => t.classList.toggle('active', t === tab));
      document.getElementById('auth-form-login').style.display = target === 'login' ? 'block' : 'none';
      document.getElementById('auth-form-register').style.display = target === 'register' ? 'block' : 'none';
    });
  });

  // 登录
  document.getElementById('btn-login').addEventListener('click', async () => {
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    const errEl = document.getElementById('login-error');
    errEl.textContent = '';
    if (!username || !password) { errEl.textContent = '请输入用户名和密码'; return; }
    try {
      await doLogin(username, password);
      document.getElementById('auth-modal').style.display = 'none';
    } catch (e) { errEl.textContent = e.message; }
  });

  // 注册
  document.getElementById('btn-register').addEventListener('click', async () => {
    const username = document.getElementById('reg-username').value.trim();
    const password = document.getElementById('reg-password').value;
    const errEl = document.getElementById('reg-error');
    errEl.textContent = '';
    if (!username || username.length < 2) { errEl.textContent = '用户名至少2个字符'; return; }
    if (!password || password.length < 6) { errEl.textContent = '密码至少6位'; return; }
    try {
      await doRegister(username, password);
      document.getElementById('auth-modal').style.display = 'none';
      loadHistory();
    } catch (e) { errEl.textContent = e.message; }
  });

  // 历史记录按钮
  document.getElementById('btn-history').addEventListener('click', () => {
    const sidebar = document.getElementById('history-sidebar');
    sidebar.style.display = sidebar.style.display === 'none' ? 'block' : 'none';
    if (sidebar.style.display === 'block') loadHistory();
  });

  // 关闭历史侧边栏
  document.getElementById('history-close').addEventListener('click', () => {
    document.getElementById('history-sidebar').style.display = 'none';
  });

  // 已登录用户自动加载历史和恢复输入
  if (authToken) {
    loadHistory();
    restoreLastInput();
  }
}

document.addEventListener('DOMContentLoaded', init);
