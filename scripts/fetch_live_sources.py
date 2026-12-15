#!/usr/bin/env python3
"""Fetch live respiratory therapy medical device recalls & adverse events from public APIs/feeds
(US openFDA Recalls, UK MHRA Atom feed, Canada Health Canada RSS, Taiwan TFDA list)
and merge them into the current ISO week's PMS dataset without overwriting curated alerts.
"""

from __future__ import annotations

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
from email.utils import parsedate_to_datetime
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


def http_get_text(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        charset = resp.headers.get_content_charset() or "utf-8"
        return raw.decode(charset, errors="replace")


def normalize_fda_date(val: str) -> str:
    s = re.sub(r"\D", "", str(val or ""))
    if len(s) >= 8:
        return f"{s[:4]}-{s[4:6]}-{s[6:8]}"
    return datetime.now(TZ).strftime("%Y-%m-%d")


def infer_category(text: str, product_code: str = "") -> str:
    pc = product_code.upper().strip()
    if pc in CODE_TO_CATEGORY:
        return CODE_TO_CATEGORY[pc]
    t = text.lower()
    if any(k in t for k in ("resuscitator", "bvm", "甦醒球", "甦醒器", "pop-off")):
        return "BTM"
    if any(k in t for k in ("tracheostom", "endotracheal", "氣切", "氣管內管", "插管")):
        return "BTO/BTR"
    if any(k in t for k in ("hme", "hmef", "filter", "人工鼻", "過濾器")):
        return "CAH/BYG"
    if any(k in t for k in ("humidifier", "濕化器", "濕化")):
        return "BTT"
    if any(k in t for k in ("breathing circuit", "breathing system", "smoothbore", "tubing", "呼吸管路", "管路", "積水杯")):
        return "CAI"
    return "BZD"


def fetch_openfda_recalls(limit: int = 20) -> list[dict[str, Any]]:
    url = (
        "https://api.fda.gov/device/recall.json?"
        "search=product_code:(BZD+BTM+CAI+BTT+CAH+BYG+BTO+BTR)"
        f"&sort=event_date_initiated:desc&limit={limit}"
    )
    alerts: list[dict[str, Any]] = []
    try:
        data = json.loads(http_get_text(url))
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

        # openFDA device/recall does not always include class I/II/III directly; infer conservatively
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


def fetch_uk_mhra_atom() -> list[dict[str, Any]]:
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
    return alerts[:6]


def fetch_taiwan_tfda() -> list[dict[str, Any]]:
    url = "https://www.fda.gov.tw/tc/sitelist.aspx?sid=4275"
    alerts: list[dict[str, Any]] = []
    try:
        page = http_get_text(url)
    except Exception as exc:
        print(f"[warn] TFDA fetch failed: {exc}", file=sys.stderr)
        return alerts

    # Parse table rows containing siteListContent.aspx?sid=4275&id=...
    pattern = re.compile(
        r'href="(siteListContent\.aspx\?sid=4275&(?:amp;)?id=(\d+))"[^>]*>([^<]+)</a>.*?(\d{4}-\d{2}-\d{2})',
        re.IGNORECASE | re.DOTALL,
    )
    for rel_href, item_id, raw_title, date_str in pattern.findall(page):
        title = html.unescape(raw_title).strip()
        if not RESPIRATORY_ZH_RE.search(title):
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
    return alerts[:8]


def fetch_health_canada() -> list[dict[str, Any]]:
    feed_urls = [
        "https://recalls-rappels.canada.ca/en/feed/medical-devices-alerts-recalls",
        "https://recalls-rappels.canada.ca/en/feed/health-products-alerts-recalls",
    ]
    xml_text = ""
    for url in feed_urls:
        try:
            xml_text = http_get_text(url)
            if xml_text.strip():
                break
        except Exception as exc:
            print(f"[warn] Health Canada feed {url} failed: {exc}", file=sys.stderr)

    if not xml_text.strip():
        return []

    alerts: list[dict[str, Any]] = []
    try:
        root = ET.fromstring(xml_text)
    except Exception as exc:
        print(f"[warn] Health Canada XML parse failed: {exc}", file=sys.stderr)
        return alerts

    items = root.findall(".//item")
    for item in items[:50]:
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        desc = (item.findtext("description") or "").strip()
        pub_raw = (item.findtext("pubDate") or "").strip()
        combined = f"{title} {desc}"

        if not RESPIRATORY_EN_RE.search(combined) and "anaesthesiology" not in combined.lower():
            continue
        if not link:
            continue

        date_str = datetime.now(TZ).strftime("%Y-%m-%d")
        if pub_raw:
            try:
                dt = parsedate_to_datetime(pub_raw)
                date_str = dt.astimezone(TZ).strftime("%Y-%m-%d")
            except Exception:
                m_date = re.search(r"(\d{4}-\d{2}-\d{2})", pub_raw)
                if m_date:
                    date_str = m_date.group(1)

        clean_desc = re.sub(r"<[^>]+>", " ", html.unescape(desc))
        clean_desc = re.sub(r"\s+", " ", clean_desc).strip()
        ra_match = re.search(r"\b(RA-\d+)\b", combined, re.IGNORECASE)
        ref_num = ra_match.group(1).upper() if ra_match else f"HC-{date_str}"
        slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:48]
        cat = infer_category(combined)
        sev = "high" if any(k in combined.lower() for k in ("type i", "death", "serious injury", "stop", "hypoxia")) else "medium"

        alerts.append(
            {
                "id": f"ca-hc-rss-{date_str}-{slug}",
                "authority": "Health Canada",
                "database": "Health Canada Medical Devices RSS",
                "alert_date": date_str,
                "ref_number": ref_num,
                "device_category_code": cat,
                "severity": sev,
                "recall_class": "Health Canada Recall / Safety Alert",
                "manufacturer": "詳見 Health Canada 公告",
                "device_model": title[:110],
                "title_zh": f"[Health Canada 即時] {title}",
                "title_orig": title,
                "summary_zh": (clean_desc[:300] + ("…" if len(clean_desc) > 300 else "")) if clean_desc else "加拿大衛生部醫療器材召回與安全警訊，請點擊官方連結檢視受影響型號與處置建議。",
                "root_cause_zh": "詳見加拿大 Health Canada 官方公告之原因與風險說明。",
                "action_zh": "依 MDSAP / CMDR 外部上市後監控要求檢視並留存評估紀錄。",
                "source_url": link,
            }
        )
    return alerts[:8]


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    now = datetime.now(TZ)
    iso_year, iso_week, _ = now.isocalendar()
    week_id = f"{iso_year}-W{iso_week:02d}"
    period_start = (now - timedelta(days=14)).strftime("%Y-%m-%d")
    period_end = now.strftime("%Y-%m-%d")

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
    fetched.extend(fetch_openfda_recalls(limit=15))
    fetched.extend(fetch_uk_mhra_atom())
    fetched.extend(fetch_taiwan_tfda())
    fetched.extend(fetch_health_canada())

    # Deduplicate while preserving existing curated alerts first
    merged: list[dict[str, Any]] = []
    seen_keys: set[str] = set()

    def add_if_new(item: dict[str, Any]) -> None:
        keys = {
            item.get("id", "").strip().lower(),
            item.get("source_url", "").strip().lower(),
            item.get("ref_number", "").strip().lower(),
        }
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

    # Keep top 40 most recent alerts for the weekly snapshot
    sev_rank = {"high": 0, "medium": 1, "low": 2}
    merged.sort(key=lambda x: (x.get("alert_date", ""), -sev_rank.get(x.get("severity", "medium"), 1)), reverse=True)
    merged = merged[:40]

    payload = {
        "version": 1,
        "week": week_id,
        "period_start": period_start,
        "period_end": period_end,
        "generated_at": now.isoformat(timespec="seconds"),
        "weekly_summary_zh": (
            f"本次手動／排程即時同步於 {now.strftime('%Y-%m-%d %H:%M')}（台北時間）完成，"
            f"自全球公開官方 API 與公告源新增 {new_count} 筆呼吸治療醫材警訊，目前共彙整 {len(merged)} 筆有效追蹤案件。"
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
