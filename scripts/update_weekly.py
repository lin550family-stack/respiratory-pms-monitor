#!/usr/bin/env python3
"""Validate and publish weekly respiratory medical device PMS JSON data."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

WEEK_RE = re.compile(r"^\d{4}-W\d{2}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
VALID_CATEGORIES = {"BTM", "BZD", "CAI", "BTT", "CAH/BYG", "BTO/BTR"}
VALID_SEVERITIES = {"high", "medium", "low"}
MAX_ARCHIVE_WEEKS = 104


def require_str(obj: dict[str, Any], key: str, ctx: str, allow_empty: bool = False) -> str:
    val = obj.get(key)
    if val is None and allow_empty:
        return ""
    if not isinstance(val, str):
        raise ValueError(f"{ctx}.{key} must be a string")
    s = val.strip()
    if not s and not allow_empty:
        raise ValueError(f"{ctx}.{key} must be a non-empty string")
    return s


def validate_payload(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("Root JSON payload must be an object")

    if raw.get("version") != 1:
        raise ValueError(f"version must be 1 (got {raw.get('version')!r})")

    week = require_str(raw, "week", "root")
    if not WEEK_RE.match(week):
        raise ValueError(f"week must match YYYY-WXX (got {week!r})")

    period_start = require_str(raw, "period_start", "root")
    period_end = require_str(raw, "period_end", "root")
    if not DATE_RE.match(period_start) or not DATE_RE.match(period_end):
        raise ValueError("period_start and period_end must match YYYY-MM-DD")

    generated_at = require_str(raw, "generated_at", "root")
    weekly_summary_zh = require_str(raw, "weekly_summary_zh", "root")

    raw_alerts = raw.get("alerts")
    if not isinstance(raw_alerts, list) or len(raw_alerts) == 0:
        raise ValueError("alerts must be a non-empty list")

    alerts: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for idx, item in enumerate(raw_alerts, start=1):
        ctx = f"alerts[{idx}]"
        if not isinstance(item, dict):
            raise ValueError(f"{ctx} must be an object")
        aid = require_str(item, "id", ctx)
        if aid in seen_ids:
            raise ValueError(f"Duplicate alert id: {aid}")
        seen_ids.add(aid)

        cat = require_str(item, "device_category_code", ctx)
        if cat not in VALID_CATEGORIES:
            raise ValueError(f"{ctx}.device_category_code invalid: {cat!r}")

        sev = require_str(item, "severity", ctx)
        if sev not in VALID_SEVERITIES:
            raise ValueError(f"{ctx}.severity invalid: {sev!r}")

        source_url = require_str(item, "source_url", ctx)
        if not (source_url.startswith("https://") or source_url.startswith("http://")):
            raise ValueError(f"{ctx}.source_url must start with http(s)://")

        alerts.append(
            {
                "id": aid,
                "authority": require_str(item, "authority", ctx),
                "database": require_str(item, "database", ctx),
                "alert_date": require_str(item, "alert_date", ctx),
                "ref_number": require_str(item, "ref_number", ctx),
                "device_category_code": cat,
                "severity": sev,
                "recall_class": require_str(item, "recall_class", ctx, allow_empty=True),
                "manufacturer": require_str(item, "manufacturer", ctx),
                "device_model": require_str(item, "device_model", ctx),
                "title_zh": require_str(item, "title_zh", ctx),
                "title_orig": require_str(item, "title_orig", ctx, allow_empty=True),
                "summary_zh": require_str(item, "summary_zh", ctx),
                "root_cause_zh": require_str(item, "root_cause_zh", ctx),
                "action_zh": require_str(item, "action_zh", ctx, allow_empty=True),
                "source_url": source_url,
            }
        )

    # Sort newest alert_date first, then high severity first
    sev_rank = {"high": 0, "medium": 1, "low": 2}
    alerts.sort(key=lambda x: (x["alert_date"], -sev_rank[x["severity"]]), reverse=True)

    return {
        "version": 1,
        "week": week,
        "period_start": period_start,
        "period_end": period_end,
        "timezone": "Asia/Taipei",
        "generated_at": generated_at,
        "weekly_summary_zh": weekly_summary_zh,
        "alerts": alerts,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate and publish weekly PMS vigilance JSON.")
    parser.add_argument("input_json", help="Path to weekly JSON payload")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    data_dir = repo_root / "data"
    data_dir.mkdir(parents=True, exist_ok=True)

    raw = json.loads(Path(args.input_json).read_text(encoding="utf-8"))
    normalized = validate_payload(raw)
    week = normalized["week"]

    week_path = data_dir / f"{week}.json"
    latest_path = data_dir / "latest.json"
    index_path = data_dir / "index.json"

    serialized = json.dumps(normalized, ensure_ascii=False, indent=2) + "\n"
    week_path.write_text(serialized, encoding="utf-8")
    latest_path.write_text(serialized, encoding="utf-8")

    # Update index.json
    existing_weeks: list[dict[str, Any]] = []
    if index_path.is_file():
        try:
            idx_data = json.loads(index_path.read_text(encoding="utf-8"))
            if isinstance(idx_data.get("weeks"), list):
                existing_weeks = [w for w in idx_data["weeks"] if isinstance(w, dict) and w.get("week") != week]
        except Exception:
            existing_weeks = []

    alerts = normalized["alerts"]
    summary_entry = {
        "week": week,
        "period_start": normalized["period_start"],
        "period_end": normalized["period_end"],
        "generated_at": normalized["generated_at"],
        "total_alerts": len(alerts),
        "high_severity_count": sum(1 for a in alerts if a["severity"] == "high"),
        "authorities_count": len({a["authority"] for a in alerts}),
    }
    existing_weeks.append(summary_entry)
    existing_weeks.sort(key=lambda x: x["week"], reverse=True)
    existing_weeks = existing_weeks[:MAX_ARCHIVE_WEEKS]

    index_payload = {
        "version": 1,
        "latest_week": existing_weeks[0]["week"],
        "updated_at": normalized["generated_at"],
        "weeks": existing_weeks,
    }
    index_path.write_text(json.dumps(index_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"Published {week}: {len(alerts)} alerts ({summary_entry['high_severity_count']} high risk, {summary_entry['authorities_count']} authorities)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
