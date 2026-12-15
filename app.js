(function () {
  'use strict';

  const QA_STORAGE_KEY = 'rpms_qa_v1';
  const LIVE_STORAGE_KEY = 'rpms_live_alerts_v1';
  const MANUAL_STORAGE_KEY = 'rpms_manual_alerts_v1';
  const THEME_STORAGE_KEY = 'rpms_theme';

  const CODE_TO_CATEGORY = {
    BTM: 'BTM',
    BZD: 'BZD',
    CBK: 'BZD',
    CAI: 'CAI',
    BZO: 'CAI',
    BZE: 'CAI',
    BTT: 'BTT',
    CAH: 'CAH/BYG',
    BYG: 'CAH/BYG',
    BTO: 'BTO/BTR',
    BTR: 'BTO/BTR'
  };

  const CATEGORY_META = {
    'BTM': { code: 'BTM', label: '手動急救甦醒球', en: 'Manual Resuscitator' },
    'BZD': { code: 'BZD', label: 'CPAP / BiPAP 面罩與呼吸器', en: 'CPAP / BiPAP & Ventilators' },
    'CAI': { code: 'CAI', label: '呼吸管路系統', en: 'Breathing Circuits' },
    'BTT': { code: 'BTT', label: '呼吸氣體濕化器', en: 'Respiratory Humidifiers' },
    'CAH/BYG': { code: 'CAH/BYG', label: '細菌/病毒過濾器與人工鼻', en: 'Filters & HMEF' },
    'BTO/BTR': { code: 'BTO/BTR', label: '氣切與插管耗材', en: 'Airway Management' }
  };

  const SEVERITY_META = {
    high: { label: '高風險 / Class I', cls: 'badge-high' },
    medium: { label: '中風險 / Class II · FSN', cls: 'badge-medium' },
    low: { label: '低風險 / Class III · Info', cls: 'badge-low' }
  };

  const OFFICIAL_PORTALS = [
    { authority: '美國 US FDA', scope: 'MDSAP / 21 CFR 803', name: 'FDA MAUDE 不良事件資料庫', sop: '依 Product Code (BZD, BTM, CAI, BTT, CAH, BTO, BTR) 查詢過去 7 天不良事件通報。', url: 'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfmaude/search.cfm' },
    { authority: '美國 US FDA', scope: 'MDSAP / 21 CFR 806', name: 'FDA Medical Device Recalls', sop: '依 Date Record Classified 倒序檢視當週 Class I/II/III 醫材召回。', url: 'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfres/res.cfm' },
    { authority: '美國 US FDA', scope: 'US FDA Safety', name: 'FDA Recalls & Early Alerts', sop: '掃描頁面頂端最新重大召回與分級前早期安全警訊 (Early Alerts)。', url: 'https://www.fda.gov/medical-devices/medical-device-safety/medical-device-recalls-and-early-alerts' },
    { authority: '美國 US FDA (API)', scope: 'MDSAP / Open JSON', name: 'openFDA Device API', sop: '自動化呼叫 /device/event.json 與 /device/recall.json 擷取結構化通報。', url: 'https://open.fda.gov/apis/device/recall/' },
    { authority: '歐盟 - 德國 BfArM', scope: 'EU MDR Art. 87', name: '德國 BfArM 製造商現場安全通知 (FSN)', sop: '篩選產品群組 Anästhesie und medizinische Gasversorgung 檢視近 7 天 FSN。', url: 'https://www.bfarm.de/DE/Medizinprodukte/Aufgaben/Risikobewertung-und-Forschung/Massnahmen-von-Herstellern/_node.html' },
    { authority: '歐盟 - 法國 ANSM', scope: 'EU MDR Art. 87', name: '法國 ANSM 醫療產品安全資訊與召回', sop: '篩選 Dispositifs médicaux，檢視 Rappel de produit 與 Information de sécurité。', url: 'https://ansm.sante.fr/informations-de-securite/' },
    { authority: '歐盟 - 愛爾蘭 HPRA', scope: 'EU MDR Art. 87', name: '愛爾蘭 HPRA Safety Notices', sop: '勾選 Medical devices 並依 Last updated date 排序，檢視當週與每月 FSN 彙整。', url: 'https://www.hpra.ie/safety-information/safety-notices' },
    { authority: '英國 UK MHRA', scope: 'UK MDR 2002', name: '英國 MHRA 藥物與醫材警訊及召回', sop: '篩選 Field safety notice / Device safety information 與 Anaesthetics and intensive care。', url: 'https://www.gov.uk/drug-device-alerts' },
    { authority: '日本 Japan PMDA', scope: 'MDSAP / PMD Act', name: 'PMDA 醫療器材自主回收情報', sop: '檢視 Class I/II/III 新增回收案件，以「蘇生器、人工呼吸器、呼吸回路、マスク」篩選。', url: 'https://www.info.pmda.go.jp/kaisyuu/menu_kiki.html' },
    { authority: '日本 Japan PMDA', scope: 'MDSAP / PMD Act', name: 'PMDA 醫療安全情報', sop: '確認呼吸器管路脫落、錯接或瓣膜異常等臨床操作風險圖解式警訊。', url: 'https://www.pmda.go.jp/safety/info-services/medical-safety-info/0001.html' },
    { authority: '台灣 Taiwan TFDA', scope: '醫療器材管理法', name: '食藥署醫療器材安全及回收訊息', sop: '檢視最新國內外安全訊息，以「甦醒球、呼吸、面罩、管路、濕化器、氣切」檢索。', url: 'https://www.fda.gov.tw/tc/sitelist.aspx?sid=4275' },
    { authority: '澳洲 Australia TGA', scope: 'MDSAP / TGA Act', name: '澳洲 TGA — DAEN 不良事件資料庫', sop: '設定過去 7–14 天區間，以 resuscitator, mask, breathing circuit, humidifier 查詢。', url: 'https://apps.tga.gov.au/prod/DEVICES/daen-entry.aspx' },
    { authority: '澳洲 Australia TGA', scope: 'MDSAP / TGA Act', name: '澳洲 TGA — SARA / DRAC 召回資料庫', sop: '限定產品類別為 Medical devices，檢視 Recall / Hazard Alert / Product Defect Correction。', url: 'https://apps.tga.gov.au/PROD/SARA/arn-entry.aspx' },
    { authority: '加拿大 Health Canada', scope: 'MDSAP / CMDR', name: 'Health Canada 召回與安全警訊資料庫', sop: '勾選 Medical devices 並依 Newest 排序，檢視當週 Recall 與 Advisory。', url: 'https://recalls-rappels.canada.ca/en' },
    { authority: '巴西 Brazil ANVISA', scope: 'MDSAP / RDC 67/2009', name: '巴西 ANVISA 衛生警訊與器材警戒', sop: '選擇 Tecnovigilância（醫療器材警戒），檢視最新安全警訊 (Alertas)。', url: 'https://www.gov.br/anvisa/pt-br/alertas' }
  ];

  const KEYWORD_MATRIX = [
    { cat: '手動急救甦醒球 (Manual Resuscitator)', code: 'BTM', en: 'resuscitator, manual resuscitator, pop-off valve, pressure relief valve, BVM', ja: '蘇生器, 手動式肺人工蘇生器, 圧力制限弁, ポップオフバルブ', zh: '甦醒球, 手動甦醒器, 急救甦醒球, 洩壓閥' },
    { cat: 'CPAP / BiPAP 面罩與呼吸器', code: 'BZD', en: 'CPAP mask, VPAP, BiPAP, APAP, ventilator, nasal mask, full face mask, silicone cushion', ja: 'CPAPマスク, 人工呼吸器, 鼻マスク, フルフェイスマスク', zh: 'CPAP 面罩, 呼吸器, 陽壓呼吸面罩, 額墊' },
    { cat: '呼吸管路系統 (Breathing Circuits)', code: 'CAI', en: 'breathing circuit, ventilator circuit, smoothbore tubing, corrugated tubing, wye connector, water trap', ja: '呼吸回路, 人工呼吸器用呼吸回路, ウォータートラップ', zh: '呼吸管路, 蛇形管, 積水杯, Y型接頭' },
    { cat: '呼吸氣體濕化器 (Respiratory Humidifiers)', code: 'BTT', en: 'respiratory humidifier, humidifier chamber, heated humidifier', ja: '加温加湿器, 加湿チャンバ', zh: '濕化器, 加溫濕化器, 濕化水盒' },
    { cat: '細菌/病毒過濾器與人工鼻 (Filters & HMEF)', code: 'CAH / BYG', en: 'bacterial filter, viral filter, breathing filter, HME, HMEF', ja: '人工鼻, 呼吸回路用フィルタ, バクテリアフィルタ', zh: '過濾器, 細菌病毒過濾器, 人工鼻' },
    { cat: '氣切與插管耗材 (Airway Management)', code: 'BTO / BTR', en: 'tracheostomy tube, endotracheal tube, airway connector, 15mm connector', ja: '気管切開チューブ, 気管内チューブ, コネクタ', zh: '氣切管, 氣管內管, 接頭' }
  ];

  function loadJsonArray(key) {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  let state = {
    index: null,
    currentWeek: null,
    data: null,
    liveAlerts: loadJsonArray(LIVE_STORAGE_KEY),
    manualAlerts: loadJsonArray(MANUAL_STORAGE_KEY),
    qaMap: loadQaMap(),
    filters: {
      query: '',
      authority: '',
      category: '',
      severity: '',
      qa: ''
    },
    openDrawers: new Set()
  };

  function getAllAlerts() {
    const base = Array.isArray(state.data?.alerts) ? state.data.alerts : [];
    // Only overlay live/manual alerts when viewing the latest week
    const isLatest = !state.index?.latest_week || state.currentWeek === state.index.latest_week;
    if (!isLatest) return base;

    const merged = [];
    const seen = new Set();
    const pushUnique = (item) => {
      const keys = [item.id, item.ref_number, item.source_url]
        .filter(Boolean)
        .map((s) => String(s).trim().toLowerCase());
      if (keys.some((k) => seen.has(k))) return;
      keys.forEach((k) => seen.add(k));
      merged.push(item);
    };

    state.manualAlerts.forEach(pushUnique);
    state.liveAlerts.forEach(pushUnique);
    base.forEach(pushUnique);

    const sevRank = { high: 0, medium: 1, low: 2 };
    merged.sort((a, b) => {
      const da = String(a.alert_date || '');
      const db = String(b.alert_date || '');
      if (da !== db) return db.localeCompare(da);
      return (sevRank[a.severity] ?? 1) - (sevRank[b.severity] ?? 1);
    });
    return merged;
  }

  function escHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function loadQaMap() {
    try {
      const raw = localStorage.getItem(QA_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveQaMap() {
    try {
      localStorage.setItem(QA_STORAGE_KEY, JSON.stringify(state.qaMap));
    } catch (_) {}
  }

  function getQaRecord(id) {
    return state.qaMap[id] || {
      applicable: '',
      fmea_required: '',
      status: 'unreviewed',
      notes: '',
      updated_at: ''
    };
  }

  function formatTaipeiTime(isoStr) {
    if (!isoStr) return '—';
    try {
      const d = new Date(isoStr);
      if (Number.isNaN(d.getTime())) return isoStr;
      return new Intl.DateTimeFormat('zh-TW', {
        timeZone: 'Asia/Taipei',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(d);
    } catch (_) {
      return isoStr;
    }
  }

  function getFilteredAlerts() {
    const all = getAllAlerts();
    if (!all.length) return [];
    const { query, authority, category, severity, qa } = state.filters;
    const q = query.trim().toLowerCase();

    return all.filter((item) => {
      if (authority && item.authority !== authority) return false;
      if (category && item.device_category_code !== category) return false;
      if (severity && item.severity !== severity) return false;

      if (qa) {
        const rec = getQaRecord(item.id);
        if (qa === 'unreviewed' && rec.status !== 'unreviewed') return false;
        if (qa === 'applicable' && !(rec.applicable === 'direct' || rec.applicable === 'similar')) return false;
        if (qa === 'fmea' && rec.fmea_required !== 'yes') return false;
        if (qa === 'closed' && !(rec.status === 'closed_fmea' || rec.status === 'closed_no_impact')) return false;
      }

      if (q) {
        const hay = [
          item.title_zh,
          item.title_orig,
          item.manufacturer,
          item.device_model,
          item.ref_number,
          item.authority,
          item.database,
          item.device_category_code,
          item.summary_zh,
          item.root_cause_zh,
          item.action_zh
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderKPIs() {
    const alerts = getAllAlerts();
    const total = alerts.length;
    const highCount = alerts.filter((a) => a.severity === 'high').length;
    const authorities = new Set(alerts.map((a) => a.authority)).size;

    let reviewed = 0;
    let fmeaReq = 0;
    alerts.forEach((a) => {
      const rec = getQaRecord(a.id);
      if (rec.status && rec.status !== 'unreviewed') reviewed += 1;
      if (rec.fmea_required === 'yes') fmeaReq += 1;
    });

    document.getElementById('kpi-total').textContent = String(total);
    document.getElementById('kpi-period').textContent = `監控期間：${state.data?.period_start || '—'} ～ ${state.data?.period_end || '—'}`;
    document.getElementById('kpi-high').textContent = String(highCount);
    document.getElementById('kpi-authorities').textContent = String(authorities);
    document.getElementById('kpi-qa').textContent = `${reviewed} / ${fmeaReq}`;
    document.getElementById('meta-updated').textContent = `資料更新：${formatTaipeiTime(state.data?.generated_at)}`;

    const summaryBox = document.getElementById('weekly-summary-box');
    const summaryText = document.getElementById('weekly-summary-text');
    if (state.data?.weekly_summary_zh) {
      summaryText.textContent = state.data.weekly_summary_zh;
      summaryBox.hidden = false;
    } else {
      summaryBox.hidden = true;
    }
  }

  function renderCharts() {
    const alerts = getAllAlerts();
    const total = Math.max(alerts.length, 1);

    // Categories
    const catCounts = {};
    Object.keys(CATEGORY_META).forEach((k) => { catCounts[k] = 0; });
    alerts.forEach((a) => {
      const c = a.device_category_code || 'BZD';
      catCounts[c] = (catCounts[c] || 0) + 1;
    });

    const catEntries = Object.entries(catCounts).sort((a, b) => b[1] - a[1]);
    const catEl = document.getElementById('chart-categories');
    catEl.innerHTML = catEntries.map(([code, count]) => {
      const meta = CATEGORY_META[code] || { code, label: code };
      const pct = Math.round((count / total) * 100);
      const selected = state.filters.category === code ? 'is-selected' : '';
      return `
        <button type="button" class="bar-row ${selected}" data-filter-cat="${escHtml(code)}" title="篩選 ${escHtml(meta.label)}">
          <span class="bar-label"><span class="mono">${escHtml(code)}</span> ${escHtml(meta.label)}</span>
          <span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span>
          <span class="bar-count">${count}</span>
        </button>
      `;
    }).join('');

    catEl.querySelectorAll('[data-filter-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-filter-cat');
        state.filters.category = state.filters.category === val ? '' : val;
        document.getElementById('filter-category').value = state.filters.category;
        renderFeed();
      });
    });

    // Authorities
    const authCounts = {};
    alerts.forEach((a) => {
      authCounts[a.authority] = (authCounts[a.authority] || 0) + 1;
    });
    const authEntries = Object.entries(authCounts).sort((a, b) => b[1] - a[1]);
    const authEl = document.getElementById('chart-authorities');
    authEl.innerHTML = authEntries.map(([auth, count]) => {
      const pct = Math.round((count / total) * 100);
      const selected = state.filters.authority === auth ? 'is-selected' : '';
      return `
        <button type="button" class="bar-row ${selected}" data-filter-auth="${escHtml(auth)}" title="篩選 ${escHtml(auth)}">
          <span class="bar-label">${escHtml(auth)}</span>
          <span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span>
          <span class="bar-count">${count}</span>
        </button>
      `;
    }).join('');

    authEl.querySelectorAll('[data-filter-auth]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-filter-auth');
        state.filters.authority = state.filters.authority === val ? '' : val;
        document.getElementById('filter-authority').value = state.filters.authority;
        renderFeed();
      });
    });
  }

  function populateFilterDropdowns() {
    const alerts = getAllAlerts();
    const authSelect = document.getElementById('filter-authority');
    const prevAuth = state.filters.authority;
    const auths = Array.from(new Set(alerts.map((a) => a.authority))).sort();
    authSelect.innerHTML = '<option value="">所有監管機構</option>' +
      auths.map((a) => `<option value="${escHtml(a)}">${escHtml(a)}</option>`).join('');
    authSelect.value = auths.includes(prevAuth) ? prevAuth : '';

    const catSelect = document.getElementById('filter-category');
    const prevCat = state.filters.category;
    catSelect.innerHTML = '<option value="">所有呼吸器材類別</option>' +
      Object.values(CATEGORY_META).map((c) => `<option value="${escHtml(c.code)}">${escHtml(c.code)} — ${escHtml(c.label)}</option>`).join('');
    catSelect.value = prevCat;
  }

  function qaStatusLabel(status) {
    switch (status) {
      case 'evaluating': return '評估中';
      case 'closed_fmea': return '已結案（已更新 FMEA）';
      case 'closed_no_impact': return '已結案（無影響）';
      default: return '尚未評估';
    }
  }

  function renderAlertsList() {
    const filtered = getFilteredAlerts();
    const total = getAllAlerts().length;
    document.getElementById('results-count').textContent = `顯示 ${filtered.length} / ${total} 筆警訊`;

    const container = document.getElementById('alerts-list');
    if (!filtered.length) {
      container.innerHTML = '<div class="empty-state">目前篩選條件下無相符的呼吸治療醫材警訊，請嘗試放寬關鍵字或重設篩選。</div>';
      return;
    }

    container.innerHTML = filtered.map((item) => {
      const sev = SEVERITY_META[item.severity] || SEVERITY_META.medium;
      const cat = CATEGORY_META[item.device_category_code] || { code: item.device_category_code, label: item.device_category_label || '' };
      const qa = getQaRecord(item.id);
      const isOpen = state.openDrawers.has(item.id);
      const qaBadge = qa.status !== 'unreviewed'
        ? `<span class="badge badge-qa">QA：${escHtml(qaStatusLabel(qa.status))}${qa.fmea_required === 'yes' ? ' · 需更新 FMEA' : ''}</span>`
        : '';
      const originBadge = item._origin === 'live'
        ? '<span class="badge badge-live">即時線上抓取</span>'
        : item._origin === 'manual'
          ? '<span class="badge badge-manual">手動登錄</span>'
          : '';

      return `
        <article class="alert-card" data-alert-id="${escHtml(item.id)}">
          <div class="alert-meta">
            <span class="badge badge-authority">${escHtml(item.authority)} · ${escHtml(item.database)}</span>
            <span class="badge ${sev.cls}">${escHtml(sev.label)}</span>
            <span class="badge badge-code">${escHtml(cat.code)} · ${escHtml(cat.label)}</span>
            ${originBadge}
            ${qaBadge}
            <span class="alert-date-ref">${escHtml(item.alert_date)} · ${escHtml(item.ref_number)}</span>
          </div>

          <h3 class="alert-title">${escHtml(item.title_zh)}</h3>
          ${item.title_orig ? `<p class="alert-title-orig">${escHtml(item.title_orig)}</p>` : ''}

          <div class="alert-specs">
            <span><strong>製造商：</strong>${escHtml(item.manufacturer)}</span>
            <span><strong>產品型號：</strong>${escHtml(item.device_model)}</span>
            ${item.recall_class ? `<span><strong>通報類型：</strong>${escHtml(item.recall_class)}</span>` : ''}
          </div>

          <div class="alert-body">
            <p><span class="field-tag">缺陷與風險摘要</span>${escHtml(item.summary_zh)}</p>
            <p><span class="field-tag">已知根本原因</span>${escHtml(item.root_cause_zh)}</p>
            ${item.action_zh ? `<p><span class="field-tag">官方建議措施</span>${escHtml(item.action_zh)}</p>` : ''}
          </div>

          <div class="alert-footer">
            <a class="source-link" href="${escHtml(item.source_url)}" target="_blank" rel="noopener noreferrer">開啟官方原文公告 ↗</a>
            <button type="button" class="btn btn-sm ${isOpen ? 'btn-primary' : 'btn-ghost'}" data-toggle-qa="${escHtml(item.id)}">
              ${isOpen ? '收合品保評估' : 'ISO 13485 品保評估'}
            </button>
          </div>

          <div class="qa-drawer" ${isOpen ? '' : 'hidden'}>
            <div class="qa-grid">
              <div class="qa-field">
                <label for="qa-app-${escHtml(item.id)}">與內部產品相關性 (Applicable?)</label>
                <select id="qa-app-${escHtml(item.id)}" data-qa-field="applicable" data-id="${escHtml(item.id)}">
                  <option value="" ${qa.applicable === '' ? 'selected' : ''}>— 請選擇 —</option>
                  <option value="direct" ${qa.applicable === 'direct' ? 'selected' : ''}>Yes - Direct（直接相關）</option>
                  <option value="similar" ${qa.applicable === 'similar' ? 'selected' : ''}>Yes - Similar Design（類似設計）</option>
                  <option value="none" ${qa.applicable === 'none' ? 'selected' : ''}>No - Out of Scope（不適用）</option>
                </select>
              </div>
              <div class="qa-field">
                <label for="qa-fmea-${escHtml(item.id)}">需更新 FMEA / 啟動 CAPA?</label>
                <select id="qa-fmea-${escHtml(item.id)}" data-qa-field="fmea_required" data-id="${escHtml(item.id)}">
                  <option value="" ${qa.fmea_required === '' ? 'selected' : ''}>— 待確認 —</option>
                  <option value="yes" ${qa.fmea_required === 'yes' ? 'selected' : ''}>Yes（需要）</option>
                  <option value="no" ${qa.fmea_required === 'no' ? 'selected' : ''}>No（不需要）</option>
                </select>
              </div>
              <div class="qa-field">
                <label for="qa-status-${escHtml(item.id)}">處理狀態 (Status)</label>
                <select id="qa-status-${escHtml(item.id)}" data-qa-field="status" data-id="${escHtml(item.id)}">
                  <option value="unreviewed" ${qa.status === 'unreviewed' ? 'selected' : ''}>尚未評估</option>
                  <option value="evaluating" ${qa.status === 'evaluating' ? 'selected' : ''}>Open - Under Evaluation（評估中）</option>
                  <option value="closed_fmea" ${qa.status === 'closed_fmea' ? 'selected' : ''}>Closed - FMEA Updated（已更新 FMEA 結案）</option>
                  <option value="closed_no_impact" ${qa.status === 'closed_no_impact' ? 'selected' : ''}>Closed - No Impact（無影響結案）</option>
                </select>
              </div>
            </div>
            <div class="qa-field">
              <label for="qa-notes-${escHtml(item.id)}">後續處置說明、影響型號與關聯 CAPA / ECR 單號</label>
              <textarea id="qa-notes-${escHtml(item.id)}" data-qa-field="notes" data-id="${escHtml(item.id)}" placeholder="例：已比對現行設計與製程管制，列入 FMEA 審查項目或開立橫向展開紀錄...">${escHtml(qa.notes)}</textarea>
            </div>
            <div class="qa-actions">
              <span>所有修改即時儲存於本機瀏覽器，並自動納入「匯出 CSV 稽核報表」。</span>
              ${qa.updated_at ? `<span class="mono">最後更新：${escHtml(formatTaipeiTime(qa.updated_at))}</span>` : ''}
            </div>
          </div>
        </article>
      `;
    }).join('');

    // Wire toggle buttons
    container.querySelectorAll('[data-toggle-qa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-toggle-qa');
        if (state.openDrawers.has(id)) state.openDrawers.delete(id);
        else state.openDrawers.add(id);
        renderAlertsList();
      });
    });

    // Wire QA field changes
    container.querySelectorAll('[data-qa-field]').forEach((el) => {
      const eventName = el.tagName === 'TEXTAREA' ? 'input' : 'change';
      el.addEventListener(eventName, () => {
        const id = el.getAttribute('data-id');
        const field = el.getAttribute('data-qa-field');
        const rec = getQaRecord(id);
        rec[field] = el.value;
        rec.updated_at = new Date().toISOString();
        if (field === 'applicable' && el.value && rec.status === 'unreviewed') {
          rec.status = el.value === 'none' ? 'closed_no_impact' : 'evaluating';
        }
        state.qaMap[id] = rec;
        saveQaMap();
        renderKPIs();
        if (el.tagName !== 'TEXTAREA') {
          renderAlertsList();
        }
      });
    });
  }

  function renderFeed() {
    renderKPIs();
    renderCharts();
    renderAlertsList();
  }

  function renderPortalsAndKeywords() {
    const portalsBody = document.getElementById('portals-tbody');
    portalsBody.innerHTML = OFFICIAL_PORTALS.map((p) => `
      <tr>
        <td><strong>${escHtml(p.authority)}</strong></td>
        <td class="mono">${escHtml(p.scope)}</td>
        <td>${escHtml(p.name)}</td>
        <td>${escHtml(p.sop)}</td>
        <td><a href="${escHtml(p.url)}" target="_blank" rel="noopener noreferrer">前往網站 ↗</a></td>
      </tr>
    `).join('');

    const kwBody = document.getElementById('keywords-tbody');
    kwBody.innerHTML = KEYWORD_MATRIX.map((k) => `
      <tr>
        <td><strong>${escHtml(k.cat)}</strong></td>
        <td class="mono">${escHtml(k.code)}</td>
        <td>${escHtml(k.en)}</td>
        <td>${escHtml(k.ja)}</td>
        <td>${escHtml(k.zh)}</td>
      </tr>
    `).join('');
  }

  function renderArchive() {
    const tbody = document.getElementById('archive-tbody');
    const weeks = state.index?.weeks || [];
    if (!weeks.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">尚無歷史存檔</td></tr>';
      return;
    }
    tbody.innerHTML = weeks.map((w) => `
      <tr>
        <td class="mono"><strong>${escHtml(w.week)}</strong></td>
        <td class="mono">${escHtml(w.period_start)} ～ ${escHtml(w.period_end)}</td>
        <td class="mono">${w.total_alerts}</td>
        <td class="mono">${w.high_severity_count}</td>
        <td class="mono">${w.authorities_count}</td>
        <td class="mono">${escHtml(formatTaipeiTime(w.generated_at))}</td>
        <td><button type="button" class="btn btn-sm ${w.week === state.currentWeek ? 'btn-primary' : 'btn-ghost'}" data-load-week="${escHtml(w.week)}">${w.week === state.currentWeek ? '目前檢視' : '切換檢視'}</button></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('[data-load-week]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const week = btn.getAttribute('data-load-week');
        loadWeek(week).then(() => switchTab('feed'));
      });
    });
  }

  function exportCsv() {
    if (!state.data || !Array.isArray(state.data.alerts)) return;
    const rows = getFilteredAlerts();
    const headers = [
      '監控週次 (Monitoring Week)',
      '主管機關 (Authority)',
      '資料來源 (Database)',
      '公告日期 (Alert Date)',
      '公告/召回編號 (Ref No.)',
      '器材代碼 (Product Code)',
      '器材類別 (Device Category)',
      '風險等級 (Severity)',
      '通報類型 (Recall/Notice Type)',
      '製造商 (Manufacturer)',
      '產品型號 (Device Model)',
      '中文標題 (Title ZH)',
      '原文標題 (Original Title)',
      '缺陷與風險摘要 (Defect Summary)',
      '已知根本原因 (Root Cause)',
      '官方建議措施 (Recommended Action)',
      '官方連結 (Official URL)',
      '與產品相關性 (Applicable?)',
      '需更新 FMEA (FMEA Update?)',
      '處理狀態 (QA Status)',
      '品保處置備註與單號 (QA Notes / CAPA Ref)'
    ];

    const escapeCsv = (val) => {
      const s = String(val ?? '').replace(/\r?\n/g, ' ');
      if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };

    const lines = [headers.map(escapeCsv).join(',')];
    rows.forEach((item) => {
      const qa = getQaRecord(item.id);
      const cat = CATEGORY_META[item.device_category_code] || { label: item.device_category_label || '' };
      const line = [
        state.data.week,
        item.authority,
        item.database,
        item.alert_date,
        item.ref_number,
        item.device_category_code,
        cat.label,
        (SEVERITY_META[item.severity] || {}).label || item.severity,
        item.recall_class || '',
        item.manufacturer,
        item.device_model,
        item.title_zh,
        item.title_orig || '',
        item.summary_zh,
        item.root_cause_zh,
        item.action_zh || '',
        item.source_url,
        qa.applicable || '未評估',
        qa.fmea_required || '待確認',
        qaStatusLabel(qa.status),
        qa.notes || ''
      ];
      lines.push(line.map(escapeCsv).join(','));
    });

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respiratory_pms_${state.data.week || 'latest'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function switchTab(tabName) {
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      const active = btn.getAttribute('data-tab') === tabName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.hidden = panel.id !== `tab-${tabName}`;
    });
  }

  async function loadWeek(weekId) {
    const url = weekId ? `./data/${encodeURIComponent(weekId)}.json?v=${Date.now()}` : `./data/latest.json?v=${Date.now()}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.data = data;
    state.currentWeek = data.week;
    state.openDrawers.clear();

    const weekSelect = document.getElementById('week-select');
    if (weekSelect && state.currentWeek) {
      weekSelect.value = state.currentWeek;
    }

    populateFilterDropdowns();
    renderFeed();
    renderArchive();
  }

  function initTheme() {
    const btn = document.getElementById('btn-theme-toggle');
    const syncLabel = () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      btn.textContent = isDark ? '淺色模式' : '深色模式';
    };
    syncLabel();
    btn.addEventListener('click', () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const next = isDark ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch (_) {}
      syncLabel();
    });
  }

  function bindEvents() {
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    document.getElementById('week-select').addEventListener('change', (e) => {
      if (e.target.value) loadWeek(e.target.value).catch(console.error);
    });

    document.getElementById('search-input').addEventListener('input', (e) => {
      state.filters.query = e.target.value;
      renderAlertsList();
    });

    document.getElementById('filter-authority').addEventListener('change', (e) => {
      state.filters.authority = e.target.value;
      renderFeed();
    });

    document.getElementById('filter-category').addEventListener('change', (e) => {
      state.filters.category = e.target.value;
      renderFeed();
    });

    document.getElementById('filter-severity').addEventListener('change', (e) => {
      state.filters.severity = e.target.value;
      renderAlertsList();
    });

    document.getElementById('filter-qa').addEventListener('change', (e) => {
      state.filters.qa = e.target.value;
      renderAlertsList();
    });

    document.getElementById('btn-reset-filters').addEventListener('click', () => {
      state.filters = { query: '', authority: '', category: '', severity: '', qa: '' };
      document.getElementById('search-input').value = '';
      document.getElementById('filter-authority').value = '';
      document.getElementById('filter-category').value = '';
      document.getElementById('filter-severity').value = '';
      document.getElementById('filter-qa').value = '';
      renderFeed();
    });

    document.getElementById('btn-export-csv').addEventListener('click', exportCsv);

    // Manual Update Modal
    const modal = document.getElementById('manual-modal');
    const getTodayLocal = () => {
      const d = new Date();
      const off = d.getTimezoneOffset() * 60000;
      return new Date(d.getTime() - off).toISOString().slice(0, 10);
    };

    const getDaysAgoLocal = (days) => {
      const d = new Date(Date.now() - days * 86400000);
      const off = d.getTimezoneOffset() * 60000;
      return new Date(d.getTime() - off).toISOString().slice(0, 10);
    };

    const openModal = () => {
      const dateInput = document.getElementById('m-date');
      if (dateInput && !dateInput.value) {
        dateInput.value = getTodayLocal();
      }
      const startInput = document.getElementById('live-start-date');
      const endInput = document.getElementById('live-end-date');
      if (startInput && !startInput.value) {
        startInput.value = getDaysAgoLocal(30);
      }
      if (endInput && !endInput.value) {
        endInput.value = getTodayLocal();
      }
      modal.hidden = false;
    };
    const closeModal = () => {
      modal.hidden = true;
    };

    document.getElementById('btn-manual-update').addEventListener('click', openModal);
    document.getElementById('btn-close-modal').addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.hidden) closeModal();
    });

    document.getElementById('btn-live-openfda').addEventListener('click', fetchLiveAllSources);
    document.getElementById('btn-reload-server').addEventListener('click', reloadServerData);
    document.getElementById('btn-clear-live').addEventListener('click', () => {
      state.liveAlerts = [];
      saveJson(LIVE_STORAGE_KEY, []);
      populateFilterDropdowns();
      renderFeed();
      setSyncStatus('已清除瀏覽器端即時抓取的暫存警訊。', 'ok');
    });

    document.getElementById('btn-clear-manual').addEventListener('click', () => {
      state.manualAlerts = [];
      saveJson(MANUAL_STORAGE_KEY, []);
      populateFilterDropdowns();
      renderFeed();
      setSyncStatus('已清除本機手動登錄的警訊紀錄。', 'ok');
    });

    document.getElementById('manual-alert-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const authority = document.getElementById('m-authority').value;
      const category = document.getElementById('m-category').value;
      const alertDate = document.getElementById('m-date').value;
      const severity = document.getElementById('m-severity').value;
      const refNum = document.getElementById('m-ref').value.trim();
      const mfrModel = document.getElementById('m-mfr').value.trim();
      const titleZh = document.getElementById('m-title').value.trim();
      const summaryZh = document.getElementById('m-summary').value.trim();
      const sourceUrl = document.getElementById('m-url').value.trim();

      const parts = mfrModel.split('/').map((s) => s.trim());
      const newAlert = {
        id: `manual-${Date.now()}`,
        authority,
        database: '品保手動登錄',
        alert_date: alertDate,
        ref_number: refNum,
        device_category_code: category,
        severity,
        recall_class: 'Manual QA Entry',
        manufacturer: parts[0] || mfrModel,
        device_model: parts.slice(1).join(' / ') || mfrModel,
        title_zh: titleZh,
        title_orig: '',
        summary_zh: summaryZh,
        root_cause_zh: '詳見品保人員登錄之摘要與官方原文公告。',
        action_zh: '請於下方展開 ISO 13485 品保評估紀錄填寫後續處置並匯出 CSV 留存。',
        source_url: sourceUrl,
        _origin: 'manual'
      };

      state.manualAlerts = [newAlert, ...state.manualAlerts];
      saveJson(MANUAL_STORAGE_KEY, state.manualAlerts);
      e.target.reset();
      document.getElementById('m-date').value = new Date().toISOString().slice(0, 10);
      populateFilterDropdowns();
      renderFeed();
      setSyncStatus(`已新增手動警訊「${titleZh}」並同步至目前清單。`, 'ok');
    });
  }

  function setSyncStatus(msg, type) {
    const el = document.getElementById('live-sync-status');
    if (!el) return;
    el.hidden = false;
    el.className = 'sync-status' + (type === 'ok' ? ' sync-status--ok' : type === 'err' ? ' sync-status--err' : '');
    el.textContent = msg;
  }

  function normalizeFdaDateStr(val) {
    const digits = String(val || '').replace(/\D/g, '');
    if (digits.length >= 8) {
      return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
    }
    return new Date().toISOString().slice(0, 10);
  }

  const RESP_EN_RE = /\b(resuscitator|manual resuscitator|bvm|cpap|bipap|apap|vpap|ventilator|breathing circuit|breathing system|breathing tube|smoothbore|humidifier|hme|hmef|bacterial filter|viral filter|tracheostomy|endotracheal|airway|pop-off valve|nasal mask|full face mask|oxygen mask|anaesthesiology)\b/i;
  const RESP_ZH_RE = /(甦醒球|甦醒器|呼吸器|呼吸面罩|陽壓呼吸|呼吸管路|蛇形管|積水杯|濕化器|加溫濕化|人工鼻|過濾器|氣切|氣管內管)/;

  function inferCategoryBrowser(text, pcode) {
    const code = String(pcode || '').toUpperCase().trim();
    if (CODE_TO_CATEGORY[code]) return CODE_TO_CATEGORY[code];
    const t = String(text || '').toLowerCase();
    if (/resuscitator|bvm|pop-off|甦醒球|甦醒器/.test(t)) return 'BTM';
    if (/tracheostom|endotracheal|氣切|氣管內管|插管/.test(t)) return 'BTO/BTR';
    if (/\bhme\b|\bhmef\b|filter|人工鼻|過濾器/.test(t)) return 'CAH/BYG';
    if (/humidifier|濕化/.test(t)) return 'BTT';
    if (/breathing circuit|breathing system|smoothbore|tubing|呼吸管路|管路|積水杯/.test(t)) return 'CAI';
    return 'BZD';
  }

  function inDateRange(dateStr, startDate, endDate) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
    if (startDate && dateStr < startDate) return false;
    if (endDate && dateStr > endDate) return false;
    return true;
  }

  async function fetchWithTimeout(url, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchTextWithCorsFallback(targetUrl) {
    const candidates = [
      targetUrl,
      `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
      `https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`
    ];
    let lastErr = null;
    for (const url of candidates) {
      try {
        const res = await fetchWithTimeout(url, 12000);
        if (res.ok) {
          const text = await res.text();
          if (text && text.trim()) return text;
        }
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('無法連線至目標來源');
  }

  async function fetchLiveOpenFdaRange(startDate, endDate) {
    const codes = '(BZD+BTM+CAI+BTT+CAH+BYG+BTO+BTR)';
    const s = startDate.replace(/-/g, '');
    const e = endDate.replace(/-/g, '');
    const recallUrl = `https://api.fda.gov/device/recall.json?search=product_code:${codes}+AND+event_date_initiated:[${s}+TO+${e}]&sort=event_date_initiated:desc&limit=25`;
    const eventUrl = `https://api.fda.gov/device/event.json?search=device.device_report_product_code:${codes}+AND+date_received:[${s}+TO+${e}]&sort=date_received:desc&limit=15`;

    const [recallRes, eventRes] = await Promise.allSettled([
      fetchWithTimeout(recallUrl, 12000),
      fetchWithTimeout(eventUrl, 12000)
    ]);
    const items = [];

    if (recallRes.status === 'fulfilled' && recallRes.value.ok) {
      const data = await recallRes.value.json();
      (data.results || []).forEach((rec) => {
        const resNum = String(rec.res_event_number || rec.cfres_id || '').trim();
        if (!resNum) return;
        const alertDate = normalizeFdaDateStr(rec.event_date_initiated || rec.report_date);
        if (!inDateRange(alertDate, startDate, endDate)) return;
        const pcode = String(rec.product_code || '').toUpperCase().trim();
        const cat = inferCategoryBrowser(rec.product_description, pcode);
        const reason = String(rec.reason_for_recall || '').trim();
        const rootCause = String(rec.root_cause_description || '詳見美國 FDA 原始召回紀錄。').trim();
        const firm = String(rec.recalling_firm || 'Unknown Manufacturer').trim();
        const prod = String(rec.product_description || 'Respiratory Medical Device').trim();
        const shortProd = prod.length > 110 ? prod.slice(0, 110) + '…' : prod;
        const isHigh = /death|serious injury|hypoxia|loss of ventilation|stop/i.test(reason + ' ' + rootCause);
        const srcUrl = rec.cfres_id
          ? `https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfres/res.cfm?id=${encodeURIComponent(rec.cfres_id)}`
          : `https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfres/res.cfm?event_id=${encodeURIComponent(resNum)}`;

        items.push({
          id: `live-fda-recall-${resNum.toLowerCase()}`,
          authority: 'US FDA',
          database: 'openFDA Recalls (即時)',
          alert_date: alertDate,
          ref_number: `FDA-RES-${resNum}`,
          device_category_code: cat,
          severity: isHigh ? 'high' : 'medium',
          recall_class: `FDA Recall (${rec.recall_status || 'Active'}) · Code ${pcode || cat}`,
          manufacturer: firm,
          device_model: shortProd,
          title_zh: `${firm} 呼吸治療醫材 FDA 召回通報（${pcode || cat} / #${resNum}）`,
          title_orig: shortProd,
          summary_zh: reason ? (reason.length > 320 ? reason.slice(0, 320) + '…' : reason) : '請開啟官方連結查閱完整召回說明。',
          root_cause_zh: rootCause.slice(0, 220),
          action_zh: '請檢視 FDA 官方召回頁面核對批號並評估是否影響現行 FMEA。',
          source_url: srcUrl,
          _origin: 'live'
        });
      });
    }

    if (eventRes.status === 'fulfilled' && eventRes.value.ok) {
      const data = await eventRes.value.json();
      (data.results || []).forEach((ev) => {
        const mdrId = String(ev.mdr_report_key || ev.report_number || '').trim();
        if (!mdrId) return;
        const alertDate = normalizeFdaDateStr(ev.date_received || ev.date_of_event);
        if (!inDateRange(alertDate, startDate, endDate)) return;
        const dev = Array.isArray(ev.device) && ev.device[0] ? ev.device[0] : {};
        const pcode = String(dev.device_report_product_code || '').toUpperCase().trim();
        const cat = inferCategoryBrowser(dev.brand_name || dev.generic_name, pcode);
        const brand = String(dev.brand_name || dev.generic_name || 'Respiratory Device').trim();
        const mfr = String(dev.manufacturer_d_name || 'Unknown Manufacturer').trim();
        const evType = String(ev.event_type || 'Malfunction');
        const mdrText = Array.isArray(ev.mdr_text) && ev.mdr_text[0] ? String(ev.mdr_text[0].text || '').trim() : '';
        const isHigh = /death|injury/i.test(evType);

        items.push({
          id: `live-fda-maude-${mdrId}`,
          authority: 'US FDA',
          database: 'openFDA MAUDE (即時)',
          alert_date: alertDate,
          ref_number: `MDR-${ev.report_number || mdrId}`,
          device_category_code: cat,
          severity: isHigh ? 'high' : 'low',
          recall_class: `MAUDE ${evType} · Code ${pcode || cat}`,
          manufacturer: mfr,
          device_model: brand,
          title_zh: `${mfr} ${brand} — FDA MAUDE 不良事件通報（${evType}）`,
          title_orig: `${brand} (${ev.report_number || mdrId})`,
          summary_zh: mdrText ? (mdrText.length > 320 ? mdrText.slice(0, 320) + '…' : mdrText) : `FDA MAUDE 通報類型：${evType}，詳見官方通報紀錄。`,
          root_cause_zh: 'MAUDE 上市後通報原始敘述，待製造商調查更新。',
          action_zh: '供品保趨勢監控與同類失效模式篩選參考。',
          source_url: `https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfmaude/detail.cfm?mdrfoi__id=${encodeURIComponent(mdrId)}`,
          _origin: 'live'
        });
      });
    }
    return items;
  }

  async function fetchLiveUkMhraRange(startDate, endDate) {
    const xmlText = await fetchTextWithCorsFallback('https://www.gov.uk/drug-device-alerts.atom');
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    const entries = Array.from(doc.querySelectorAll('entry'));
    const items = [];

    for (const entry of entries.slice(0, 50)) {
      const title = (entry.querySelector('title')?.textContent || '').trim();
      const summary = (entry.querySelector('summary')?.textContent || '').trim();
      const updated = (entry.querySelector('updated')?.textContent || '').trim();
      const linkEl = entry.querySelector('link');
      const href = linkEl ? (linkEl.getAttribute('href') || '') : '';
      const combined = `${title} ${summary}`;
      if (!href) continue;
      if (!RESP_EN_RE.test(combined) && !title.toLowerCase().includes('field safety notices')) continue;

      const dateStr = updated.slice(0, 10);
      if (!inDateRange(dateStr, startDate, endDate)) continue;
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
      const cleanSum = summary.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

      items.push({
        id: `live-uk-mhra-${dateStr}-${slug}`,
        authority: 'UK MHRA',
        database: 'MHRA Alerts Atom (即時)',
        alert_date: dateStr,
        ref_number: `MHRA-${dateStr}`,
        device_category_code: inferCategoryBrowser(combined),
        severity: 'medium',
        recall_class: 'MHRA Safety Alert / FSN',
        manufacturer: '依 MHRA 公告清單',
        device_model: title.slice(0, 110),
        title_zh: `[MHRA 即時] ${title}`,
        title_orig: title,
        summary_zh: cleanSum ? cleanSum.slice(0, 280) : '英國 MHRA 發布之醫材安全警訊／FSN 週報，請檢視清單中呼吸治療相關品項。',
        root_cause_zh: '詳見英國 MHRA 官方警訊內容與隨附製造商 FSN。',
        action_zh: '開啟官方連結確認是否涵蓋呼吸治療醫材品項並留存篩選紀錄。',
        source_url: href,
        _origin: 'live'
      });
    }
    return items.slice(0, 10);
  }

  async function fetchLiveTaiwanTfdaRange(startDate, endDate) {
    const htmlText = await fetchTextWithCorsFallback('https://www.fda.gov.tw/tc/sitelist.aspx?sid=4275');
    const re = /href="(siteListContent\.aspx\?sid=4275&(?:amp;)?id=(\d+))"[^>]*>([^<]+)<\/a>[\s\S]*?(\d{4}-\d{2}-\d{2})/gi;
    const items = [];
    let m;
    while ((m = re.exec(htmlText)) !== null) {
      const itemId = m[2];
      const title = m[3].replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
      const dateStr = m[4];
      if (!RESP_ZH_RE.test(title)) continue;
      if (!inDateRange(dateStr, startDate, endDate)) continue;
      const isRecall = title.includes('回收');
      items.push({
        id: `live-tw-tfda-${itemId}`,
        authority: 'Taiwan TFDA',
        database: 'TFDA 醫材安全及回收 (即時)',
        alert_date: dateStr,
        ref_number: `TFDA-ID-${itemId}`,
        device_category_code: inferCategoryBrowser(title),
        severity: isRecall ? 'high' : 'medium',
        recall_class: isRecall ? '醫療器材回收訊息' : '醫療器材安全訊息',
        manufacturer: '詳見 TFDA 公告',
        device_model: title,
        title_zh: title,
        title_orig: title,
        summary_zh: `台灣食藥署於 ${dateStr} 發布「${title}」，涉及呼吸治療相關醫療器材安全或回收作業，請點擊官方連結檢視許可證字號與矯正措施。`,
        root_cause_zh: '詳見台灣食藥署官方公告之矯正原因描述。',
        action_zh: '依台灣醫療器材管理法及 ISO 13485 外部 PMS 程序留存檢視紀錄。',
        source_url: `https://www.fda.gov.tw/tc/siteListContent.aspx?sid=4275&id=${itemId}`,
        _origin: 'live'
      });
    }
    return items.slice(0, 10);
  }

  async function fetchLiveHealthCanadaRange(startDate, endDate) {
    const urls = [
      'https://recalls-rappels.canada.ca/en/feed/medical-devices-alerts-recalls',
      'https://recalls-rappels.canada.ca/en/feed/health-products-alerts-recalls'
    ];
    let xmlText = '';
    for (const u of urls) {
      try {
        xmlText = await fetchTextWithCorsFallback(u);
        if (xmlText && xmlText.includes('<item')) break;
      } catch (_) {}
    }
    if (!xmlText) throw new Error('無法取得 Health Canada RSS');

    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    const rssItems = Array.from(doc.querySelectorAll('item'));
    const items = [];

    for (const node of rssItems.slice(0, 60)) {
      const title = (node.querySelector('title')?.textContent || '').trim();
      const link = (node.querySelector('link')?.textContent || '').trim();
      const desc = (node.querySelector('description')?.textContent || '').trim();
      const pubRaw = (node.querySelector('pubDate')?.textContent || '').trim();
      const combined = `${title} ${desc}`;
      if (!link || !RESP_EN_RE.test(combined)) continue;

      let dateStr = '';
      if (pubRaw) {
        const parsed = new Date(pubRaw);
        if (!Number.isNaN(parsed.getTime())) {
          const off = parsed.getTimezoneOffset() * 60000;
          dateStr = new Date(parsed.getTime() - off).toISOString().slice(0, 10);
        } else {
          const isoM = pubRaw.match(/(\d{4}-\d{2}-\d{2})/);
          if (isoM) dateStr = isoM[1];
        }
      }
      if (!inDateRange(dateStr, startDate, endDate)) continue;

      const cleanDesc = desc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const raMatch = combined.match(/\b(RA-\d+)\b/i);
      const refNum = raMatch ? raMatch[1].toUpperCase() : `HC-${dateStr}`;
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
      const isHigh = /type i|death|serious injury|stop|hypoxia/i.test(combined);

      items.push({
        id: `live-ca-hc-${dateStr}-${slug}`,
        authority: 'Health Canada',
        database: 'Health Canada RSS (即時)',
        alert_date: dateStr,
        ref_number: refNum,
        device_category_code: inferCategoryBrowser(combined),
        severity: isHigh ? 'high' : 'medium',
        recall_class: 'Health Canada Recall / Safety Alert',
        manufacturer: '詳見 Health Canada 公告',
        device_model: title.slice(0, 110),
        title_zh: `[Health Canada 即時] ${title}`,
        title_orig: title,
        summary_zh: cleanDesc ? cleanDesc.slice(0, 300) : '加拿大衛生部醫療器材召回與安全警訊，請點擊官方連結檢視受影響型號與處置建議。',
        root_cause_zh: '詳見加拿大 Health Canada 官方公告之原因與風險說明。',
        action_zh: '依 MDSAP / CMDR 外部上市後監控要求檢視並留存評估紀錄。',
        source_url: link,
        _origin: 'live'
      });
    }
    return items.slice(0, 10);
  }

  const GAS_RELAY_URL = 'https://script.google.com/macros/s/AKfycbzrp44QUJpP3zwIhlLujltA4sHZp-bkA6toTGC1kzfjLDFoXJvA9E3vft5wUoMZbpaTzg/exec';

  async function fetchGasRelayRange(startDate, endDate) {
    const url = `${GAS_RELAY_URL}?start=${encodeURIComponent(startDate)}&end=${encodeURIComponent(endDate)}`;
    const res = await fetchWithTimeout(url, 25000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || !data.ok) throw new Error('中繼 API 回傳格式異常');
    return data;
  }

  async function fetchLiveAllSources() {
    const startDate = document.getElementById('live-start-date')?.value || '';
    const endDate = document.getElementById('live-end-date')?.value || '';
    if (!startDate || !endDate) {
      setSyncStatus('請先選擇「檢索開始日期」與「檢索結束日期」。', 'err');
      return;
    }
    if (startDate > endDate) {
      setSyncStatus('「檢索開始日期」不可晚於「檢索結束日期」。', 'err');
      return;
    }

    const btn = document.getElementById('btn-live-openfda');
    btn.disabled = true;
    btn.textContent = '正在連線 4 大官方來源抓取中...';
    setSyncStatus(`正在搜尋 ${startDate} ～ ${endDate} 期間之 US FDA、UK MHRA、Taiwan TFDA、Health Canada 呼吸治療醫材警訊...`, '');

    try {
      const [fdaRes, gasRes] = await Promise.allSettled([
        fetchLiveOpenFdaRange(startDate, endDate),
        fetchGasRelayRange(startDate, endDate)
      ]);

      const fetched = [];
      const summaryParts = [];
      const failedSources = [];

      if (fdaRes.status === 'fulfilled') {
        const arr = fdaRes.value || [];
        fetched.push(...arr);
        summaryParts.push(`US FDA (openFDA): ${arr.length} 筆`);
      } else {
        failedSources.push('US FDA (openFDA)');
        summaryParts.push('US FDA (openFDA): 連線受限');
      }

      if (gasRes.status === 'fulfilled') {
        const data = gasRes.value;
        const counts = data.counts || {};
        const errs = data.errors || {};
        if (Array.isArray(data.alerts)) {
          fetched.push(...data.alerts);
        }

        if (errs.mhra) {
          failedSources.push('UK MHRA');
          summaryParts.push('UK MHRA: 連線受限');
        } else {
          summaryParts.push(`UK MHRA: ${counts.mhra ?? 0} 筆`);
        }

        if (errs.tfda) {
          failedSources.push('Taiwan TFDA');
          summaryParts.push('Taiwan TFDA: 連線受限');
        } else {
          summaryParts.push(`Taiwan TFDA: ${counts.tfda ?? 0} 筆`);
        }

        if (errs.hc) {
          failedSources.push('Health Canada');
          summaryParts.push('Health Canada: 連線受限');
        } else {
          summaryParts.push(`Health Canada: ${counts.hc ?? 0} 筆`);
        }
      } else {
        failedSources.push('UK MHRA', 'Taiwan TFDA', 'Health Canada');
        summaryParts.push('UK MHRA / TFDA / Health Canada: 中繼服務連線失敗');
      }

      state.liveAlerts = fetched;
      saveJson(LIVE_STORAGE_KEY, fetched);
      populateFilterDropdowns();
      renderFeed();

      const msg = `檢索區間 ${startDate} ～ ${endDate} 完成（${summaryParts.join('｜')}），共載入 ${fetched.length} 筆即時案件並合併至清單。` +
        (failedSources.length ? `（註：${failedSources.join('、')} 暫時無法連線，仍可透過「官方資料庫與關鍵字手冊」直接開啟查詢。）` : '');
      setSyncStatus(msg, failedSources.length === 0 || fetched.length > 0 ? 'ok' : 'err');
    } catch (err) {
      console.error(err);
      setSyncStatus(`即時抓取發生錯誤：${err.message || err}`, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = '立即線上抓取 4 大官方來源';
    }
  }

  async function reloadServerData() {
    setSyncStatus('正在向伺服器重新載入最新週報與存檔索引...', '');
    try {
      const idxRes = await fetch(`./data/index.json?v=${Date.now()}`, { cache: 'no-store' });
      if (idxRes.ok) {
        state.index = await idxRes.json();
        const weekSelect = document.getElementById('week-select');
        const weeks = state.index.weeks || [];
        weekSelect.innerHTML = weeks.map((w) =>
          `<option value="${escHtml(w.week)}">${escHtml(w.week)}（${escHtml(w.period_start)} ～ ${escHtml(w.period_end)}）</option>`
        ).join('');
        await loadWeek(state.index.latest_week || (weeks[0] && weeks[0].week) || '');
      } else {
        await loadWeek('');
      }
      setSyncStatus(`已重新載入最新伺服器資料（週次 ${state.currentWeek || 'latest'}，更新時間 ${formatTaipeiTime(state.data?.generated_at)}）。`, 'ok');
    } catch (err) {
      setSyncStatus(`重新載入失敗：${err.message || err}`, 'err');
    }
  }

  async function init() {
    initTheme();
    bindEvents();
    renderPortalsAndKeywords();

    try {
      const idxRes = await fetch(`./data/index.json?v=${Date.now()}`);
      if (idxRes.ok) {
        state.index = await idxRes.json();
        const weekSelect = document.getElementById('week-select');
        const weeks = state.index.weeks || [];
        weekSelect.innerHTML = weeks.map((w) =>
          `<option value="${escHtml(w.week)}">${escHtml(w.week)}（${escHtml(w.period_start)} ～ ${escHtml(w.period_end)}）</option>`
        ).join('');
        await loadWeek(state.index.latest_week || (weeks[0] && weeks[0].week) || '');
      } else {
        await loadWeek('');
      }
    } catch (err) {
      console.error(err);
      document.getElementById('alerts-list').innerHTML =
        '<div class="empty-state">無法載入監控資料，請稍後重新整理頁面。</div>';
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
