(function () {
  'use strict';

  const QA_STORAGE_KEY = 'rpms_qa_v1';
  const THEME_STORAGE_KEY = 'rpms_theme';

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

  let state = {
    index: null,
    currentWeek: null,
    data: null,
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
    if (!state.data || !Array.isArray(state.data.alerts)) return [];
    const { query, authority, category, severity, qa } = state.filters;
    const q = query.trim().toLowerCase();

    return state.data.alerts.filter((item) => {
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
    const alerts = state.data?.alerts || [];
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
    const alerts = state.data?.alerts || [];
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
    const alerts = state.data?.alerts || [];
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
    const total = state.data?.alerts?.length || 0;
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

      return `
        <article class="alert-card" data-alert-id="${escHtml(item.id)}">
          <div class="alert-meta">
            <span class="badge badge-authority">${escHtml(item.authority)} · ${escHtml(item.database)}</span>
            <span class="badge ${sev.cls}">${escHtml(sev.label)}</span>
            <span class="badge badge-code">${escHtml(cat.code)} · ${escHtml(cat.label)}</span>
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
