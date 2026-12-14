#!/usr/bin/env python3
"""Fetch live respiratory therapy medical device recalls & adverse events from public APIs/feeds
(US openFDA Recalls, UK MHRA Atom feed, Japan PMDA Class I/II/III Recalls, Taiwan TFDA list)
and merge them into the current ISO week's PMS dataset without overwriting curated alerts.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Asia/Taipei")
USER_AGENT = "Respiratory-PMS-Monitor/1.0 (+https://lin550family-stack.github.io/respiratory-pms-monitor/)"

CODE_TO_CATEGORY = {
    "BTM": "BTM",
    "BZD": "BZD",
    "CBK": "BZD",
    "CAI": "CAI",
    "BZO": "CAI",
    "BZE": "CAI",
    "BTT": "BTT",
    "CAH": "CAH/BYG",
    "BYG": "CAH/BYG",
    "BTO": "BTO/BTR",
    "BTR": "BTO/BTR",
}

RESPIRATORY_EN_RE = re.compile(
    r"\b(resuscitator|manual resuscitator|bvm|cpap|bipap|apap|vpap|ventilator|breathing circuit|"
    r"breathing system|breathing tube|smoothbore|humidifier|hme|hmef|bacterial filter|viral filter|"
    r"tracheostomy|endotracheal|airway|pop-off valve|nasal mask|full face mask|oxygen mask)\b",
    re.IGNORECASE,
)

RESPIRATORY_ZH_RE = re.compile(
    r"(甦醒球|甦醒器|呼吸器|呼吸面罩|陽壓呼吸|呼吸管路|蛇形管|積水杯|濕化器|加溫濕化|人工鼻|過濾器|氣切|氣管內管)"
)

RESPIRATORY_JA_RE = re.compile(
    r"(人工呼吸|呼吸器|呼吸回路|蘇生器|ネーザルマスク|フェイスマスク|酸素マスク|呼吸用マスク|マスク|"
    r"CPAP|BiPAP|APAP|VPAP|加温加湿|加湿器|加湿チャンバ|人工鼻|バクテリアフィルタ|呼吸フィルタ|HME|"
    r"気管切開|気管内チューブ|挿管チューブ|ウォータートラップ|アプノ|睡眠時無呼吸|換気)",
    re.IGNORECASE,
)


def http_get_text(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        charset = resp.headers.get_content_charset()
        if charset:
            return raw.decode(charset, errors="replace")
        # Detect HTML meta charset (PMDA kaisyuu pages may use Shift_JIS / cp932 or UTF-8)
        head_ascii = raw[:2048].decode("ascii", errors="ignore")
        m = re.search(r"charset=['\"]?([a-zA-Z0-9_-]+)", head_ascii, re.IGNORECASE)
        if m:
            enc = m.group(1).lower()
            if enc in ("shift_jis", "shift-jis", "sjis", "x-sjis"):
                enc = "cp932"
            return raw.decode(enc, errors="replace")
        for enc in ("utf-8", "cp932", "euc-jp"):
            try:
                return raw.decode(enc)
            except UnicodeDecodeError:
                continue
        return raw.decode("utf-8", errors="replace")


def normalize_fda_date(val: str) -> str:
    s = re.sub(r"\D", "", str(val or ""))
    if len(s) >= 8:
        return f"{s[:4]}-{s[4:6]}-{s[6:8]}"
    return datetime.now(TZ).strftime("%Y-%m-%d")


def normalize_slash_date(val: str) -> str:
    m = re.search(r"(\d{4})[/-](\d{1,2})[/-](\d{1,2})", str(val or ""))
    if m:
        return f"{int(m.group(1)):04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    return ""


def in_date_range(date_str: str, start_date: str | None, end_date: str | None) -> bool:
    if not date_str:
        return False
    if start_date and date_str < start_date:
        return False
    if end_date and date_str > end_date:
        return False
    return True


def infer_category(text: str, product_code: str = "") -> str:
    pc = product_code.upper().strip()
    if pc in CODE_TO_CATEGORY:
        return CODE_TO_CATEGORY[pc]
    t = text.lower()
    if any(k in t for k in ("resuscitator", "bvm", "甦醒球", "甦醒器", "蘇生器", "pop-off")):
        return "BTM"
    if any(k in t for k in ("tracheostom", "endotracheal", "氣切", "氣管內管", "插管", "気管切開", "気管内")):
        return "BTO/BTR"
    if any(k in t for k in ("hme", "hmef", "filter", "人工鼻", "過濾器", "フィルタ")):
        return "CAH/BYG"
    if any(k in t for k in ("humidifier", "濕化器", "濕化", "加湿")):
        return "BTT"
    if any(k in t for k in ("breathing circuit", "breathing system", "smoothbore", "tubing", "呼吸管路", "管路", "積水杯", "呼吸回路", "ウォータートラップ")):
        return "CAI"
    return "BZD"


class _SimpleTableParser(HTMLParser):
    """Extract table rows as lists of (cell_text, first_href) tuples."""

    def __init__(self) -> None:
        super().__init__()
        self.rows: list[list[tuple[str, str]]] = []
        self._in_tr = False
        self._in_cell = False
        self._cur_row: list[tuple[str, str]] = []
        self._cur_text: list[str] = []
        self._cur_href: str = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "tr":
            self._in_tr = True
            self._cur_row = []
        elif t in ("td", "th") and self._in_tr:
            self._in_cell = True
            self._cur_text = []
            self._cur_href = ""
        elif t == "a" and self._in_cell and not self._cur_href:
            for k, v in attrs:
                if k.lower() == "href" and v:
                    self._cur_href = v.strip()
                    break

    def handle_data(self, data: str) -> None:
        if self._in_cell:
            self._cur_text.append(data)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in ("td", "th") and self._in_cell:
            text = re.sub(r"\s+", " ", html.unescape("".join(self._cur_text))).strip()
            self._cur_row.append((text, self._cur_href))
            self._in_cell = False
        elif t == "tr" and self._in_tr:
            if self._cur_row:
                self.rows.append(self._cur_row)
            self._in_tr = False


def _japanese_fiscal_years(start_date: str, end_date: str) -> list[int]:
    """Return Japanese fiscal years (Apr 1 - Mar 31) overlapping [start_date, end_date]."""
    d_start = datetime.strptime(start_date, "%Y-%m-%d")
    d_end = datetime.strptime(end_date, "%Y-%m-%d")
    fy_start = d_start.year if d_start.month >= 4 else d_start.year - 1
    fy_end = d_end.year if d_end.month >= 4 else d_end.year - 1
    return sorted(range(fy_start, fy_end + 1), reverse=True)


def fetch_japan_pmda_recalls(start_date: str, end_date: str) -> list[dict[str, Any]]:
    """Scrape Japan PMDA Class I/II/III medical device recall index pages (kaisyuu/rcidxYY-{1,2,3}k.html)."""
    alerts: list[dict[str, Any]] = []
    class_meta = [
        (1, "Class I 自主回収", "high"),
        (2, "Class II 自主回収", "medium"),
        (3, "Class III 自主回収", "low"),
    ]
    fiscal_years = _japanese_fiscal_years(start_date, end_date)

    for fy in fiscal_years:
        yy = fy % 100
        for cls_num, cls_label, severity in class_meta:
            page_url = f"https://www.info.pmda.go.jp/kaisyuu/rcidx{yy:02d}-{cls_num}k.html"
            try:
                page_html = http_get_text(page_url, timeout=25)
            except Exception as exc:
                print(f"[warn] PMDA fetch failed ({page_url}): {exc}", file=sys.stderr)
                continue

            parser = _SimpleTableParser()
            parser.feed(page_html)

            for row in parser.rows:
                if len(row) < 6:
                    continue
                ref_num = row[0][0]
                if not re.match(r"^[123]-\d+$", ref_num):
                    continue
                date_str = normalize_slash_date(row[1][0])
                if not in_date_range(date_str, start_date, end_date):
                    continue

                device_kind = row[2][0]
                if device_kind and "医療機器" not in device_kind:
                    continue

                generic_name = row[3][0]
                brand_name, brand_href = row[4]
                manufacturer = row[5][0] or "詳見 PMDA 公告"
                remarks = row[6][0] if len(row) > 6 else ""

                combined = f"{generic_name} {brand_name}"
                if not RESPIRATORY_JA_RE.search(combined):
                    continue

                detail_url = urllib.parse.urljoin(page_url, brand_href) if brand_href else page_url
                cat = infer_category(combined)
                slug = re.sub(r"[^a-zA-Z0-9_-]", "-", ref_num).lower()
                remarks_note = f"（備註：{remarks}）" if remarks else ""

                alerts.append(
                    {
                        "id": f"jp-pmda-{date_str.replace('-', '')}-{slug}",
                        "authority": "Japan PMDA",
                        "database": "PMDA 自主回収情報",
                        "alert_date": date_str,
                        "ref_number": ref_num,
                        "device_category_code": cat,
                        "severity": severity,
                        "recall_class": cls_label,
                        "manufacturer": manufacturer,
                        "device_model": f"{brand_name}（{generic_name}）" if generic_name else brand_name,
                        "title_zh": f"日本 PMDA 公告 {manufacturer}「{brand_name}」{cls_label}（{ref_num}）",
                        "title_orig": f"{cls_label} {ref_num} {generic_name} / {brand_name} ({manufacturer})",
                        "summary_zh": (
                            f"日本 PMDA 於 {date_str} 公告 {manufacturer} 之「{brand_name}」（一般名：{generic_name}）"
                            f"啟動 {cls_label}{remarks_note}，請點擊官方連結檢視對象批號、回收理由與危及健康程度說明。"
                        ),
                        "root_cause_zh": "詳見日本 PMDA 官方回收概要頁面之「回収理由」欄位。",
                        "action_zh": "品保人員應檢視日本 PMDA 官方回收詳細頁面，確認受影響批號與失效模式並留存評估紀錄。",
                        "source_url": detail_url,
                    }
                )
    return alerts


def fetch_openfda_recalls(
    start_date: str | None = None,
    end_date: str | None = None,
    limit: int = 20,
) -> list[dict[str, Any]]:
    codes = "(BZD+BTM+CAI+BTT+CAH+BYG+BTO+BTR)"
    if start_date or end_date:
        s_compact = (start_date or "2000-01-01").replace("-", "")
        e_compact = (end_date or datetime.now(TZ).strftime("%Y-%m-%d")).replace("-", "")
        search_q = f"product_code:{codes}+AND+event_date_initiated:[{s_compact}+TO+{e_compact}]"
    else:
        search_q = f"product_code:{codes}"

    url = (
        "https://api.fda.gov/device/recall.json?"
        f"search={search_q}&sort=event_date_initiated:desc&limit={limit}"
    )
    alerts: list[dict[str, Any]] = []
    try:
        data = json.loads(http_get_text(url))
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            print(f"[info] openFDA recalls: no matches for {start_date}..{end_date}")
            return alerts
        print(f"[warn] openFDA recalls fetch failed: {exc}", file=sys.stderr)
        return alerts
    except Exception as exc:
        print(f"[warn] openFDA recalls fetch failed: {exc}", file=sys.stderr)
        return alerts

    for rec in data.get("results", []):
        res_num = str(rec.get("res_event_number") or rec.get("cfres_id") or "").strip()
        if not res_num:
            continue
        pcode = str(rec.get("product_code") or "").strip().upper()
        cat = infer_category(str(rec.get("product_description") or ""), pcode)
        recall_status = str(rec.get("recall_status") or "Recall")
        root_cause = str(rec.get("root_cause_description") or "詳見美國 FDA 原始召回紀錄。").strip()
        reason = str(rec.get("reason_for_recall") or "").strip()
        firm = str(rec.get("recalling_firm") or "Unknown Manufacturer").strip()
        prod_desc = str(rec.get("product_description") or "Respiratory Medical Device").strip()
        short_model = prod_desc[:110] + ("…" if len(prod_desc) > 110 else "")
        alert_date = normalize_fda_date(rec.get("event_date_initiated") or rec.get("report_date") or "")

        sev = "high" if any(k in (reason + " " + root_cause).lower() for k in ("death", "serious injury", "hypoxia", "stop", "loss of ventilation")) else "medium"
        cfres_id = str(rec.get("cfres_id") or "").strip()
        source_url = (
            f"https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfres/res.cfm?id={urllib.parse.quote(cfres_id)}"
            if cfres_id
            else f"https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfres/res.cfm?event_id={urllib.parse.quote(res_num)}"
        )

        alerts.append(
            {
                "id": f"openfda-recall-{re.sub(r'[^a-zA-Z0-9_-]', '', res_num).lower()}",
                "authority": "US FDA",
                "database": "openFDA Device Recalls",
                "alert_date": alert_date,
                "ref_number": f"FDA-RES-{res_num}",
                "device_category_code": cat,
                "severity": sev,
                "recall_class": f"FDA Recall ({recall_status}) · Code {pcode or cat}",
                "manufacturer": firm,
                "device_model": short_model,
                "title_zh": f"[openFDA 即時] {firm} 呼吸治療醫材召回通報（{pcode or cat} / #{res_num}）",
                "title_orig": short_model,
                "summary_zh": (reason[:320] + ("…" if len(reason) > 320 else "")) if reason else "請點擊官方原文公告檢視完整召回說明。",
                "root_cause_zh": root_cause[:220],
                "action_zh": "請透過官方連結核對受影響批號與 UDI，並評估對現行呼吸治療產品 FMEA 之影響。",
                "source_url": source_url,
            }
        )
    return alerts


def fetch_uk_mhra_atom(start_date: str | None = None, end_date: str | None = None) -> list[dict[str, Any]]:
    url = "https://www.gov.uk/drug-device-alerts.atom"
    alerts: list[dict[str, Any]] = []
    try:
        xml_text = http_get_text(url)
        root = ET.fromstring(xml_text)
    except Exception as exc:
        print(f"[warn] UK MHRA atom fetch failed: {exc}", file=sys.stderr)
        return alerts

    ns = {"a": "http://www.w3.org/2005/Atom"}
    for entry in root.findall("a:entry", ns)[:40]:
        title = (entry.findtext("a:title", default="", namespaces=ns) or "").strip()
        summary = (entry.findtext("a:summary", default="", namespaces=ns) or "").strip()
        updated = (entry.findtext("a:updated", default="", namespaces=ns) or "").strip()
        link_el = entry.find("a:link", ns)
        href = link_el.attrib.get("href", "") if link_el is not None else ""
        combined = f"{title} {summary}"
        if not RESPIRATORY_EN_RE.search(combined) and "field safety notices" not in title.lower():
            continue
        if not href:
            continue

        date_str = updated[:10] if len(updated) >= 10 else datetime.now(TZ).strftime("%Y-%m-%d")
        if not in_date_range(date_str, start_date, end_date):
            continue
        slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:48]
        cat = infer_category(combined)
        alerts.append(
            {
                "id": f"uk-mhra-atom-{date_str}-{slug}",
                "authority": "UK MHRA",
                "database": "MHRA Alerts Atom",
                "alert_date": date_str,
                "ref_number": f"MHRA-{date_str}",
                "device_category_code": cat,
                "severity": "medium",
                "recall_class": "MHRA Safety Alert / FSN",
                "manufacturer": "依 MHRA 公告清單",
                "device_model": title[:110],
                "title_zh": f"[MHRA 即時] {title}",
                "title_orig": title,
                "summary_zh": re.sub(r"<[^>]+>", "", html.unescape(summary))[:280] or "英國 MHRA 最新發布之醫材安全警訊／FSN 週報，請檢視清單中呼吸治療相關品項。",
                "root_cause_zh": "詳見英國 MHRA 官方警訊內容與隨附製造商 FSN。",
                "action_zh": "開啟官方連結確認是否涵蓋呼吸治療醫材品項並留存篩選紀錄。",
                "source_url": href,
            }
        )
    return alerts[:8]


def fetch_taiwan_tfda(start_date: str | None = None, end_date: str | None = None) -> list[dict[str, Any]]:
    url = "https://www.fda.gov.tw/tc/sitelist.aspx?sid=4275"
    alerts: list[dict[str, Any]] = []
    try:
        page = http_get_text(url)
    except Exception as exc:
        print(f"[warn] TFDA fetch failed: {exc}", file=sys.stderr)
        return alerts

    pattern = re.compile(
        r'href="(siteListContent\.aspx\?sid=4275&(?:amp;)?id=(\d+))"[^>]*>([^<]+)</a>.*?(\d{4}-\d{2}-\d{2})',
        re.IGNORECASE | re.DOTALL,
    )
    for rel_href, item_id, raw_title, date_str in pattern.findall(page):
        title = html.unescape(raw_title).strip()
        if not RESPIRATORY_ZH_RE.search(title):
            continue
        if not in_date_range(date_str, start_date, end_date):
            continue
        cat = infer_category(title)
        sev = "high" if "回收" in title else "medium"
        full_url = f"https://www.fda.gov.tw/tc/siteListContent.aspx?sid=4275&id={item_id}"
        alerts.append(
            {
                "id": f"tw-tfda-{item_id}",
                "authority": "Taiwan TFDA",
                "database": "TFDA 醫材安全及回收訊息",
                "alert_date": date_str,
                "ref_number": f"TFDA-ID-{item_id}",
                "device_category_code": cat,
                "severity": sev,
                "recall_class": "醫療器材回收訊息" if "回收" in title else "醫療器材安全訊息",
                "manufacturer": "詳見 TFDA 公告",
                "device_model": title,
                "title_zh": title,
                "title_orig": title,
                "summary_zh": f"台灣食藥署於 {date_str} 發布「{title}」，涉及呼吸治療相關醫療器材安全或回收作業，請點擊官方連結檢視許可證字號與矯正措施。",
                "root_cause_zh": "詳見台灣食藥署官方公告之矯正原因描述。",
                "action_zh": "依台灣醫療器材管理法及 ISO 13485 外部 PMS 程序留存檢視紀錄。",
                "source_url": full_url,
            }
        )
    return alerts[:10]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Fetch live respiratory device PMS alerts.")
    parser.add_argument("--start-date", default="", help="Start date YYYY-MM-DD (default: 30 days ago)")
    parser.add_argument("--end-date", default="", help="End date YYYY-MM-DD (default: today)")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    repo_root = Path(__file__).resolve().parent.parent
    now = datetime.now(TZ)
    iso_year, iso_week, _ = now.isocalendar()
    week_id = f"{iso_year}-W{iso_week:02d}"

    start_date = args.start_date.strip() or (now - timedelta(days=30)).strftime("%Y-%m-%d")
    end_date = args.end_date.strip() or now.strftime("%Y-%m-%d")
    if start_date > end_date:
        print(f"Invalid date range: {start_date} > {end_date}", file=sys.stderr)
        return 1

    latest_path = repo_root / "data" / "latest.json"
    existing_alerts: list[dict[str, Any]] = []
    if latest_path.is_file():
        try:
            prev = json.loads(latest_path.read_text(encoding="utf-8"))
            if isinstance(prev.get("alerts"), list):
                existing_alerts = prev["alerts"]
        except Exception:
            pass

    fetched: list[dict[str, Any]] = []
    fda_items = fetch_openfda_recalls(start_date=start_date, end_date=end_date, limit=25)
    pmda_items = fetch_japan_pmda_recalls(start_date=start_date, end_date=end_date)
    mhra_items = fetch_uk_mhra_atom(start_date=start_date, end_date=end_date)
    tfda_items = fetch_taiwan_tfda(start_date=start_date, end_date=end_date)

    print(
        f"Fetched ({start_date}..{end_date}): openFDA={len(fda_items)}, "
        f"PMDA={len(pmda_items)}, MHRA={len(mhra_items)}, TFDA={len(tfda_items)}"
    )
    fetched.extend(fda_items)
    fetched.extend(pmda_items)
    fetched.extend(mhra_items)
    fetched.extend(tfda_items)

    # Deduplicate while preserving existing curated alerts first
    merged: list[dict[str, Any]] = []
    seen_keys: set[str] = set()

    def add_if_new(item: dict[str, Any]) -> None:
        ref = item.get("ref_number", "").strip().lower()
        keys = {item.get("id", "").strip().lower()}
        if ref:
            keys.add(ref)
        else:
            src = item.get("source_url", "").strip().lower()
            if src:
                keys.add(src)
        keys.discard("")
        if any(k in seen_keys for k in keys):
            return
        seen_keys.update(keys)
        merged.append(item)

    for a in existing_alerts:
        add_if_new(a)
    new_count = 0
    for a in fetched:
        before = len(merged)
        add_if_new(a)
        if len(merged) > before:
            new_count += 1

    # Keep top 80 most recent alerts so wide backfills (e.g. PMDA historical range) are retained
    sev_rank = {"high": 0, "medium": 1, "low": 2}
    merged.sort(key=lambda x: (x.get("alert_date", ""), -sev_rank.get(x.get("severity", "medium"), 1)), reverse=True)
    merged = merged[:80]

    payload = {
        "version": 1,
        "week": week_id,
        "period_start": start_date,
        "period_end": end_date,
        "generated_at": now.isoformat(timespec="seconds"),
        "weekly_summary_zh": (
            f"本次雲端同步於 {now.strftime('%Y-%m-%d %H:%M')}（台北時間）完成（檢索區間：{start_date} ～ {end_date}），"
            f"自 US openFDA、Japan PMDA（Class I/II/III）、UK MHRA 與 Taiwan TFDA 共新增 {new_count} 筆呼吸治療醫材警訊，"
            f"目前共彙整 {len(merged)} 筆有效追蹤案件。"
        ),
        "alerts": merged,
    }

    tmp_path = Path("/tmp/manual_weekly_pms.json")
    tmp_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    subprocess.run(
        [sys.executable, str(repo_root / "scripts" / "update_weekly.py"), str(tmp_path)],
        check=True,
    )
    tmp_path.unlink(missing_ok=True)
    print(f"Live sync finished: +{new_count} new alerts, total {len(merged)} in {week_id}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
