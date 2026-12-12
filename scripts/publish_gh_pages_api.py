#!/usr/bin/env python3
"""Publish data/ files to main and gh-pages via gh CLI API (or GITHUB_BROADCAST_TOKEN fallback)."""

from __future__ import annotations

import argparse
import base64
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

REPO = "lin550family-stack/respiratory-pms-monitor"
API_BASE = f"https://api.github.com/repos/{REPO}"


def gh_api_cli(method: str, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    cmd = ["gh", "api", "-X", method, f"repos/{REPO}{path}"]
    inp = json.dumps(payload, ensure_ascii=False) if payload is not None else None
    if inp is not None:
        cmd.extend(["--input", "-"])
    proc = subprocess.run(cmd, input=inp, text=True, capture_output=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"gh api {method} {path} failed: {proc.stderr.strip()}")
    return json.loads(proc.stdout) if proc.stdout.strip() else {}


def gh_api_token(method: str, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    token = os.environ.get("GITHUB_BROADCAST_TOKEN", "")
    if not token:
        raise RuntimeError("GITHUB_BROADCAST_TOKEN is not set")

    url = f"{API_BASE}{path}"
    curl_cfg_lines = [
        f'header = "Authorization: Bearer {token}"',
        'header = "Accept: application/vnd.github+json"',
        'header = "X-GitHub-Api-Version: 2022-11-28"',
        'header = "User-Agent: respiratory-pms-monitor-publisher"',
    ]
    cmd = ["curl", "-sS", "-w", "\n%{http_code}", "-X", method, "-K", "-", url]

    data_file_path: str | None = None
    try:
        if payload is not None:
            curl_cfg_lines.append('header = "Content-Type: application/json"')
            with tempfile.NamedTemporaryFile("w", encoding="utf-8", delete=False) as tf:
                json.dump(payload, tf, ensure_ascii=False)
                data_file_path = tf.name
            cmd = [
                "curl", "-sS", "-w", "\n%{http_code}",
                "-X", method, "-K", "-", "--data-binary", f"@{data_file_path}", url
            ]
        proc = subprocess.run(
            cmd,
            input="\n".join(curl_cfg_lines) + "\n",
            text=True,
            capture_output=True,
            check=False,
        )
    finally:
        if data_file_path:
            try:
                os.unlink(data_file_path)
            except OSError:
                pass

    if proc.returncode != 0:
        raise RuntimeError(f"curl failed ({proc.returncode}): {proc.stderr.strip()}")
    body_str, status_str = proc.stdout.rsplit("\n", 1)
    status = int(status_str.strip())
    data = json.loads(body_str) if body_str.strip() else {}
    if status < 200 or status >= 300:
        msg = data.get("message", body_str[:300]) if isinstance(data, dict) else body_str[:300]
        raise RuntimeError(f"GitHub API {method} {path} failed with HTTP {status}: {msg}")
    return data


def publish_branch(api_fn, branch: str, repo_root: Path, rel_paths: list[str], message: str) -> str:
    ref = api_fn("GET", f"/git/ref/heads/{branch}")
    parent_sha = ref["object"]["sha"]
    parent_commit = api_fn("GET", f"/git/commits/{parent_sha}")
    base_tree_sha = parent_commit["tree"]["sha"]

    tree_entries = []
    for rel in rel_paths:
        full_path = repo_root / rel
        if not full_path.is_file():
            raise FileNotFoundError(f"Missing file: {full_path}")
        encoded = base64.b64encode(full_path.read_bytes()).decode("ascii")
        blob = api_fn("POST", "/git/blobs", {"content": encoded, "encoding": "base64"})
        tree_entries.append({"path": rel, "mode": "100644", "type": "blob", "sha": blob["sha"]})

    new_tree = api_fn("POST", "/git/trees", {"base_tree": base_tree_sha, "tree": tree_entries})
    new_commit = api_fn(
        "POST",
        "/git/commits",
        {"message": message, "tree": new_tree["sha"], "parents": [parent_sha]},
    )
    api_fn("PATCH", f"/git/refs/heads/{branch}", {"sha": new_commit["sha"], "force": False})
    return new_commit["sha"]


def main() -> int:
    parser = argparse.ArgumentParser(description="Push files to gh-pages (and main) via GitHub Git Data API.")
    parser.add_argument("--message", "-m", required=True, help="Git commit message")
    parser.add_argument("--branches", default="gh-pages,main", help="Comma-separated branches to update")
    parser.add_argument("files", nargs="*", help="Relative file paths to publish (defaults to all data/*.json)")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    rel_paths = args.files or sorted(
        str(p.relative_to(repo_root)) for p in (repo_root / "data").glob("*.json")
    )
    if not rel_paths:
        print("No files to publish.", file=sys.stderr)
        return 1

    branches = [b.strip() for b in args.branches.split(",") if b.strip()]
    for branch in branches:
        try:
            sha = publish_branch(gh_api_cli, branch, repo_root, rel_paths, args.message)
        except Exception as cli_err:
            print(f"gh api failed on {branch} ({cli_err}); trying GITHUB_BROADCAST_TOKEN...", file=sys.stderr)
            sha = publish_branch(gh_api_token, branch, repo_root, rel_paths, args.message)
        print(f"{branch}: {sha}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
