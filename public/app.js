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

function renderAIPlan(aiResult) {
  const container = document.getElementById('ai-content');
  container.textContent = '';

  if (!aiResult || !aiResult.plan) {
    container.appendChild(el('div', { className: 'placeholder', text: 'AI 推荐方案生成失败' }));
    return;
  }

  const plan = aiResult.plan;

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
          ['蛋白', m.nutrition.protein, 'g'],
          ['钠', m.nutrition.sodium, 'mg'],
          ['钾', m.nutrition.potassium, 'mg'],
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
      ['蛋白', t.protein, 'g'],
      ['钠', t.sodium, 'mg'],
      ['钾', t.potassium, 'mg'],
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
          ? `<div class="mn">${escapeHtml(m.nutrition.energy)}kcal | 蛋白${escapeHtml(m.nutrition.protein)}g | 钠${escapeHtml(m.nutrition.sodium)}mg | 钾${escapeHtml(m.nutrition.potassium)}mg | 液体${escapeHtml(m.nutrition.fluid)}ml</div>`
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
        <div class="totals">日合计：能量${escapeHtml(t.energy)}kcal | 蛋白${escapeHtml(t.protein)}g | 钠${escapeHtml(t.sodium)}mg | 钾${escapeHtml(t.potassium)}mg | 液体${escapeHtml(t.fluid)}ml</div>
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
          renderAIPlan(aiResult.ai);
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
}

document.addEventListener('DOMContentLoaded', init);
