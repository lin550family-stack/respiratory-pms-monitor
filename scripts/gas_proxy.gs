/**
 * Global Respiratory Device PMS Monitor — Google Apps Script Relay API
 * 代理抓取 UK MHRA (Atom)、Taiwan TFDA (列表頁 1–3)、Canada Health Canada (RSS)
 * 供前端 GitHub Pages 靜態網站透過 GET ?start=YYYY-MM-DD&end=YYYY-MM-DD 即時檢索。
 */

var RESP_EN_RE = /\b(resuscitator|manual resuscitator|bvm|cpap|bipap|apap|vpap|ventilator|breathing circuit|breathing system|breathing tube|smoothbore|humidifier|hme|hmef|bacterial filter|viral filter|tracheostomy|endotracheal|airway|pop-off valve|nasal mask|full face mask|oxygen mask|anaesthesiology)\b/i;
var RESP_ZH_RE = /(甦醒球|甦醒器|呼吸器|呼吸面罩|陽壓呼吸|呼吸管路|蛇形管|積水杯|濕化器|加溫濕化|人工鼻|過濾器|氣切|氣管內管)/;

function doGet(e) {
  var params = (e && e.parameter) ? e.parameter : {};
  var today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  var thirtyDaysAgo = Utilities.formatDate(new Date(Date.now() - 30 * 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  var startDate = /^\d{4}-\d{2}-\d{2}$/.test(params.start || '') ? params.start : thirtyDaysAgo;
  var endDate = /^\d{4}-\d{2}-\d{2}$/.test(params.end || '') ? params.end : today;

  var alerts = [];
  var counts = { mhra: 0, tfda: 0, hc: 0 };
  var errors = {};

  try {
    var mhraItems = fetchUkMhra_(startDate, endDate);
    counts.mhra = mhraItems.length;
    alerts = alerts.concat(mhraItems);
  } catch (err) {
    errors.mhra = String(err);
  }

  try {
    var tfdaItems = fetchTaiwanTfda_(startDate, endDate);
    counts.tfda = tfdaItems.length;
    alerts = alerts.concat(tfdaItems);
  } catch (err) {
    errors.tfda = String(err);
  }

  try {
    var hcItems = fetchHealthCanada_(startDate, endDate);
    counts.hc = hcItems.length;
    alerts = alerts.concat(hcItems);
  } catch (err) {
    errors.hc = String(err);
  }

  var payload = {
    ok: true,
    generated_at: new Date().toISOString(),
    range: { start: startDate, end: endDate },
    counts: counts,
    errors: errors,
    alerts: alerts
  };

  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function httpGetText_(url) {
  var resp = UrlFetchApp.fetch(url, {
    method: 'get',
    muteHttpExceptions: true,
    followRedirects: true,
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; Respiratory-PMS-Monitor/1.0)'
    }
  });
  var code = resp.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('HTTP ' + code + ' from ' + url);
  }
  return resp.getContentText('UTF-8');
}

function inRange_(dateStr, startDate, endDate) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  if (startDate && dateStr < startDate) return false;
  if (endDate && dateStr > endDate) return false;
  return true;
}

function inferCategory_(text) {
  var t = String(text || '').toLowerCase();
  if (/resuscitator|bvm|pop-off|甦醒球|甦醒器/.test(t)) return 'BTM';
  if (/tracheostom|endotracheal|氣切|氣管內管|插管/.test(t)) return 'BTO/BTR';
  if (/\bhme\b|\bhmef\b|filter|人工鼻|過濾器/.test(t)) return 'CAH/BYG';
  if (/humidifier|濕化/.test(t)) return 'BTT';
  if (/breathing circuit|breathing system|smoothbore|tubing|呼吸管路|管路|積水杯/.test(t)) return 'CAI';
  return 'BZD';
}

function stripHtml_(s) {
  return String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function fetchUkMhra_(startDate, endDate) {
  var xmlText = httpGetText_('https://www.gov.uk/drug-device-alerts.atom');
  var doc = XmlService.parse(xmlText);
  var root = doc.getRootElement();
  var ns = root.getNamespace();
  var entries = root.getChildren('entry', ns);
  var items = [];

  for (var i = 0; i < Math.min(entries.length, 60); i++) {
    var entry = entries[i];
    var title = (entry.getChildText('title', ns) || '').trim();
    var summary = (entry.getChildText('summary', ns) || '').trim();
    var updated = (entry.getChildText('updated', ns) || '').trim();
    var linkEl = entry.getChild('link', ns);
    var href = linkEl && linkEl.getAttribute('href') ? linkEl.getAttribute('href').getValue() : '';
    var combined = title + ' ' + summary;

    if (!href) continue;
    if (!RESP_EN_RE.test(combined) && title.toLowerCase().indexOf('field safety notices') === -1) continue;

    var dateStr = updated.slice(0, 10);
    if (!inRange_(dateStr, startDate, endDate)) continue;

    var slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
    var cleanSum = stripHtml_(summary);
    items.push({
      id: 'live-uk-mhra-' + dateStr + '-' + slug,
      authority: 'UK MHRA',
      database: 'MHRA Alerts Atom (即時)',
      alert_date: dateStr,
      ref_number: 'MHRA-' + dateStr,
      device_category_code: inferCategory_(combined),
      severity: 'medium',
      recall_class: 'MHRA Safety Alert / FSN',
      manufacturer: '依 MHRA 公告清單',
      device_model: title.slice(0, 110),
      title_zh: '[MHRA 即時] ' + title,
      title_orig: title,
      summary_zh: cleanSum ? cleanSum.slice(0, 280) : '英國 MHRA 發布之醫材安全警訊／FSN 週報，請檢視清單中呼吸治療相關品項。',
      root_cause_zh: '詳見英國 MHRA 官方警訊內容與隨附製造商 FSN。',
      action_zh: '開啟官方連結確認是否涵蓋呼吸治療醫材品項並留存篩選紀錄。',
      source_url: href,
      _origin: 'live'
    });
  }
  return items.slice(0, 15);
}

function fetchTaiwanTfda_(startDate, endDate) {
  var items = [];
  var seen = {};
  var re = /href="(siteListContent\.aspx\?sid=4275&(?:amp;)?id=(\d+))"[^>]*>([^<]+)<\/a>[\s\S]*?(\d{4}-\d{2}-\d{2})/gi;

  // 檢索食藥署前 3 頁以涵蓋較長日期區間
  for (var page = 1; page <= 3; page++) {
    var url = page === 1
      ? 'https://www.fda.gov.tw/tc/sitelist.aspx?sid=4275'
      : 'https://www.fda.gov.tw/tc/sitelist.aspx?sid=4275&pn=' + page;
    var htmlText = httpGetText_(url);
    re.lastIndex = 0;
    var m;
    while ((m = re.exec(htmlText)) !== null) {
      var itemId = m[2];
      if (seen[itemId]) continue;
      seen[itemId] = true;
      var title = stripHtml_(m[3]);
      var dateStr = m[4];
      if (!RESP_ZH_RE.test(title)) continue;
      if (!inRange_(dateStr, startDate, endDate)) continue;
      var isRecall = title.indexOf('回收') !== -1;
      items.push({
        id: 'live-tw-tfda-' + itemId,
        authority: 'Taiwan TFDA',
        database: 'TFDA 醫材安全及回收 (即時)',
        alert_date: dateStr,
        ref_number: 'TFDA-ID-' + itemId,
        device_category_code: inferCategory_(title),
        severity: isRecall ? 'high' : 'medium',
        recall_class: isRecall ? '醫療器材回收訊息' : '醫療器材安全訊息',
        manufacturer: '詳見 TFDA 公告',
        device_model: title,
        title_zh: title,
        title_orig: title,
        summary_zh: '台灣食藥署於 ' + dateStr + ' 發布「' + title + '」，涉及呼吸治療相關醫療器材安全或回收作業，請點擊官方連結檢視許可證字號與矯正措施。',
        root_cause_zh: '詳見台灣食藥署官方公告之矯正原因描述。',
        action_zh: '依台灣醫療器材管理法及 ISO 13485 外部 PMS 程序留存檢視紀錄。',
        source_url: 'https://www.fda.gov.tw/tc/siteListContent.aspx?sid=4275&id=' + itemId,
        _origin: 'live'
      });
    }
  }
  return items.slice(0, 15);
}

function fetchHealthCanada_(startDate, endDate) {
  var feedUrls = [
    'https://recalls-rappels.canada.ca/en/feed/medical-devices-alerts-recalls',
    'https://recalls-rappels.canada.ca/en/feed/health-products-alerts-recalls'
  ];
  var xmlText = '';
  for (var f = 0; f < feedUrls.length; f++) {
    try {
      xmlText = httpGetText_(feedUrls[f]);
      if (xmlText && xmlText.indexOf('<item') !== -1) break;
    } catch (_) {}
  }
  if (!xmlText) throw new Error('Unable to fetch Health Canada RSS');

  var doc = XmlService.parse(xmlText);
  var channel = doc.getRootElement().getChild('channel');
  var rssItems = channel ? channel.getChildren('item') : [];
  var items = [];

  for (var i = 0; i < Math.min(rssItems.length, 60); i++) {
    var node = rssItems[i];
    var title = (node.getChildText('title') || '').trim();
    var link = (node.getChildText('link') || '').trim();
    var desc = (node.getChildText('description') || '').trim();
    var pubRaw = (node.getChildText('pubDate') || '').trim();
    var combined = title + ' ' + desc;

    if (!link || !RESP_EN_RE.test(combined)) continue;

    var dateStr = '';
    if (pubRaw) {
      var parsed = new Date(pubRaw);
      if (!isNaN(parsed.getTime())) {
        dateStr = Utilities.formatDate(parsed, 'Asia/Taipei', 'yyyy-MM-dd');
      } else {
        var isoM = pubRaw.match(/(\d{4}-\d{2}-\d{2})/);
        if (isoM) dateStr = isoM[1];
      }
    }
    if (!inRange_(dateStr, startDate, endDate)) continue;

    var cleanDesc = stripHtml_(desc);
    var raMatch = combined.match(/\b(RA-\d+)\b/i);
    var refNum = raMatch ? raMatch[1].toUpperCase() : ('HC-' + dateStr);
    var slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
    var isHigh = /type i|death|serious injury|stop|hypoxia/i.test(combined);

    items.push({
      id: 'live-ca-hc-' + dateStr + '-' + slug,
      authority: 'Health Canada',
      database: 'Health Canada RSS (即時)',
      alert_date: dateStr,
      ref_number: refNum,
      device_category_code: inferCategory_(combined),
      severity: isHigh ? 'high' : 'medium',
      recall_class: 'Health Canada Recall / Safety Alert',
      manufacturer: '詳見 Health Canada 公告',
      device_model: title.slice(0, 110),
      title_zh: '[Health Canada 即時] ' + title,
      title_orig: title,
      summary_zh: cleanDesc ? cleanDesc.slice(0, 300) : '加拿大衛生部醫療器材召回與安全警訊，請點擊官方連結檢視受影響型號與處置建議。',
      root_cause_zh: '詳見加拿大 Health Canada 官方公告之原因與風險說明。',
      action_zh: '依 MDSAP / CMDR 外部上市後監控要求檢視並留存評估紀錄。',
      source_url: link,
      _origin: 'live'
    });
  }
  return items.slice(0, 15);
}
