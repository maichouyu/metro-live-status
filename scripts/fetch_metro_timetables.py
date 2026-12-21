#!/usr/bin/env python3
"""
從 TDX 自動抓取台灣捷運與輕軌資料（仿 45 天加班車腳本架構）：
- 支援 3 組 TDX 金鑰自動備援與輪替
- 60 秒內最多 5 次請求的精準限速器
- HTTP ETag / Last-Modified (304) 快取防呆
- 一次抓齊：站序/站名 (StationOfLine)、站間秒數 (S2STravelTime)、時刻表 (StationTimeTable)
- 預設涵蓋：台北捷運 (TRTC)、新北捷運環狀線/三鶯線 (NTMC)、淡海輕軌 (NTDLRT)、
           安坑輕軌 (NTALRT)、台中捷運 (TMRT)、高雄捷運 (KRTC)、高雄輕軌 (KLRT)
- Telegram 推播為選填（未設定 TG secrets 亦不影響執行）
"""

from __future__ import annotations

import collections
import hashlib
import html
import json
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

# 強制 Log 即時印出，不等待 Buffer
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(line_buffering=True)

# ==========================================
# 從 GitHub Secrets 讀取設定（支援 3 組 TDX 金鑰與選填多 TG Chat ID）
# ==========================================
KEY_PAIRS: list[dict[str, str]] = []

# 第一組金鑰（主 Key）
client_id_1 = os.environ.get("TDX_CLIENT_ID")
client_secret_1 = os.environ.get("TDX_CLIENT_SECRET")
if client_id_1 and client_secret_1:
    KEY_PAIRS.append({
        "id": client_id_1.strip(),
        "secret": client_secret_1.strip(),
        "name": "主 Key (Key 1)",
    })

# 第二組金鑰（備援 Key 2）
client_id_2 = os.environ.get("TDX_CLIENT_ID_2")
client_secret_2 = os.environ.get("TDX_CLIENT_SECRET_2")
if client_id_2 and client_secret_2:
    KEY_PAIRS.append({
        "id": client_id_2.strip(),
        "secret": client_secret_2.strip(),
        "name": "備用 Key (Key 2)",
    })

# 第三組金鑰（備援 Key 3）
client_id_3 = os.environ.get("TDX_CLIENT_ID_3")
client_secret_3 = os.environ.get("TDX_CLIENT_SECRET_3")
if client_id_3 and client_secret_3:
    KEY_PAIRS.append({
        "id": client_id_3.strip(),
        "secret": client_secret_3.strip(),
        "name": "備用 Key (Key 3)",
    })

TG_BOT_TOKEN = (os.environ.get("TG_BOT_TOKEN") or "").strip() or None
tg_ids: list[str] = []
if os.environ.get("TG_CHAT_ID"):
    tg_ids.append(os.environ["TG_CHAT_ID"].strip())
if os.environ.get("TG_CHAT_ID_2"):
    tg_ids.append(os.environ["TG_CHAT_ID_2"].strip())
TG_CHAT_IDS = [c.strip() for c in ",".join(tg_ids).split(",") if c.strip()]

# 目標業者清單（可透過環境變數 TDX_OPERATORS 覆蓋，逗號分隔）
DEFAULT_OPERATORS = ["TRTC", "NTMC", "NTDLRT", "NTALRT", "TMRT", "KRTC", "KLRT"]
_env_ops = os.environ.get("TDX_OPERATORS", "").strip()
TARGET_OPERATORS = (
    [op.strip().upper() for op in _env_ops.split(",") if op.strip()]
    if _env_ops
    else DEFAULT_OPERATORS
)

# 選填：僅保留指定路線，例如 "NTMC:Y,TRTC:BL|G|O|R"（留空代表全部保留）
_env_lines = os.environ.get("INCLUDE_LINES", "").strip()
INCLUDE_LINES: dict[str, set[str]] = {}
if _env_lines:
    for item in _env_lines.split(","):
        if ":" in item:
            op, lns = item.split(":", 1)
            INCLUDE_LINES[op.strip().upper()] = {
                x.strip().upper() for x in lns.split("|") if x.strip()
            }

# 是否一併抓取站序 (StationOfLine) 與站間行車時間 (S2STravelTime)
FETCH_STATIONS = os.environ.get("FETCH_STATIONS", "1").strip() != "0"
FETCH_TRAVEL_TIMES = os.environ.get("FETCH_TRAVEL_TIMES", "1").strip() != "0"

# TDX 不提供（回傳 HTTP 400）的特定業者端點，直接略過避免重試與浪費限速額度
SKIP_TIMETABLE_OPS: set[str] = {"TMRT", "NTDLRT"}
SKIP_S2S_OPS: set[str] = {"NTDLRT", "NTALRT"}

# 可選：核心業者清單（失敗且無快取時會讓 Job 失敗）；預設全部列入，但 404 不視為硬錯誤
OPERATOR_LABELS = {
    "TRTC": "台北捷運",
    "NTMC": "新北捷運（環狀線／三鶯線）",
    "NTDLRT": "淡海輕軌",
    "NTALRT": "安坑輕軌",
    "TMRT": "台中捷運",
    "KRTC": "高雄捷運",
    "KLRT": "高雄輕軌",
    "TYMC": "桃園機場捷運",
}

TIMETABLES_DIR = Path("timetables")
MANIFEST_PATH = Path("manifest.json")
TRAVEL_TIMES_PATH = Path("travel-times.json")
STATIONS_PATH = Path("stations.json")
CACHE_FILE = Path("http_cache.json")

DAY_FIELDS = (
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
    "NationalHolidays",
)

# ==========================================
# 金鑰與限速狀態管理
# ==========================================
current_key_index = 0
current_token: str | None = None
DEAD_KEYS: set[int] = set()
AUTH_FAILS: dict[int, int] = {}   # 各金鑰「連續」驗證失敗次數；連續 2 次才標記為失效
MAX_ATTEMPTS = 5                  # 單一端點最多嘗試次數
FAILED_ENDPOINTS: list[str] = []  # 重試用完、又沒有本地舊檔可用的必要端點
WARNINGS: list[str] = []

REQUEST_TIMESTAMPS: collections.deque[float] = collections.deque(maxlen=5)


def sha256_prefix(data: bytes, length: int = 12) -> str:
    return hashlib.sha256(data).hexdigest()[:length]


def wait_for_rate_limit() -> None:
    """精準控制器：確保 60 秒內最多只發送 5 次 Request"""
    now = time.time()
    if len(REQUEST_TIMESTAMPS) == 5:
        elapsed = now - REQUEST_TIMESTAMPS[0]
        if elapsed < 60:
            sleep_time = (60 - elapsed) + 0.5
            print(f"[Rate Limit] 60 秒內已達 5 次限制，動態冷卻 {sleep_time:.1f} 秒...")
            time.sleep(sleep_time)
    REQUEST_TIMESTAMPS.append(time.time())


def load_json(path: Path, default: dict) -> dict:
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception as e:
            print(f"[!] 讀取 {path} 失敗: {e}")
    return default


def write_json_compact(path: Path, payload: dict) -> bytes:
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    path.write_bytes(raw)
    return raw


def write_json_pretty(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def get_tdx_token(client_id: str, client_secret: str) -> str | None:
    """向 TDX OIDC 端點取得 Access Token"""
    auth_url = "https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token"
    headers = {"content-type": "application/x-www-form-urlencoded"}
    data = {
        "grant_type": "client_credentials",
        "client_id": client_id,
        "client_secret": client_secret,
    }
    try:
        resp = requests.post(auth_url, headers=headers, data=data, timeout=15)
        if resp.status_code == 200:
            return resp.json().get("access_token")
        print(f"[!] 【HTTP {resp.status_code}】金鑰驗證失敗: {resp.text[:300]}")
        return None
    except Exception as e:
        print(f"[!] 取得 Token 時發生連線錯誤: {e}")
        return None


def get_valid_token() -> str:
    global current_key_index, current_token
    alive_indices = [i for i in range(len(KEY_PAIRS)) if i not in DEAD_KEYS]
    if not alive_indices:
        print("[Fatal Error] ❌ 所有 TDX 金鑰皆已被標記為無效！")
        sys.exit(1)

    for idx in alive_indices:
        key_info = KEY_PAIRS[idx]
        print(f"[Key System] 嘗試驗證【{key_info['name']}】...")
        token = get_tdx_token(key_info["id"], key_info["secret"])
        if token:
            current_key_index = idx
            current_token = token
            AUTH_FAILS[idx] = 0
            print(f"[Key System] 🎉 【{key_info['name']}】驗證成功並啟用！")
            return token
        print(f"[Key System] ❌ 【{key_info['name']}】驗證失敗！")
        DEAD_KEYS.add(idx)

    print("[Fatal Error] ❌ 無可用金鑰！")
    sys.exit(1)


def tdx_get_json(
    cache_key: str,
    api_url: str,
    http_cache: dict,
    files_intact: bool,
    desc: str,
) -> tuple[str, object | None, dict]:
    """
    通用 TDX GET 請求（含限速、304 快取、401/403 換 Key、429 退避與重試）。
    回傳 (status, data, headers_meta)
    status: "200" | "304" | "404" | "failed"
    """
    global current_token, current_key_index
    cached = http_cache.get(cache_key, {})
    attempt = 0

    while attempt < MAX_ATTEMPTS:
        try:
            attempt += 1
            wait_for_rate_limit()

            headers = {
                "authorization": f"Bearer {current_token}",
                "accept": "application/json",
            }
            # 只有本地舊檔存在且上次確實有資料時，才送條件式標頭（防 304 空快取陷阱）
            if files_intact and cached.get("record_count", 0) > 0:
                if cached.get("etag"):
                    headers["If-None-Match"] = cached["etag"]
                if cached.get("last_modified"):
                    headers["If-Modified-Since"] = cached["last_modified"]

            resp = requests.get(api_url, headers=headers, timeout=30)

            if resp.status_code == 304:
                AUTH_FAILS[current_key_index] = 0
                print(f"[304 Cache Hit] {desc} 資料未更新，沿用本地快取")
                return "304", None, {}

            if resp.status_code == 200:
                AUTH_FAILS[current_key_index] = 0
                data = resp.json()
                meta = {
                    "etag": resp.headers.get("ETag"),
                    "last_modified": resp.headers.get("Last-Modified"),
                    "bytes": len(resp.content),
                }
                return "200", data, meta

            if resp.status_code in (400, 404):
                print(f"[!] {desc} 回傳 HTTP {resp.status_code}（端點不支援或尚未開放，不再重試）")
                return str(resp.status_code), None, {}

            if resp.status_code in (401, 403):
                AUTH_FAILS[current_key_index] = AUTH_FAILS.get(current_key_index, 0) + 1
                if AUTH_FAILS[current_key_index] >= 2:
                    print(f"[X] {desc} 同一把 Key 連續驗證失敗，標記失效並換 Key...")
                    DEAD_KEYS.add(current_key_index)
                    current_token = get_valid_token()
                else:
                    print(f"[X] {desc} 驗證失敗（第 1 次），同一把 Key 重新取 Token...")
                    key_info = KEY_PAIRS[current_key_index]
                    new_tok = get_tdx_token(key_info["id"], key_info["secret"])
                    if new_tok:
                        current_token = new_tok
                    else:
                        DEAD_KEYS.add(current_key_index)
                        current_token = get_valid_token()
                time.sleep(0.5)

            elif resp.status_code == 429:
                print(f"[-] {desc} 觸發 429 限速，等待 60 秒...")
                time.sleep(60)

            else:
                print(f"[X] {desc} HTTP {resp.status_code}，8 秒後重試...")
                time.sleep(8.0)

        except Exception as e:
            print(f"[!] {desc} 發生例外: {e}，8 秒後重試...")
            time.sleep(8.0)

    return "failed", None, {}


def extract_items(payload: object, dict_keys: tuple[str, ...]) -> list[dict]:
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for k in dict_keys:
            val = payload.get(k)
            if isinstance(val, list):
                return val
    return []


def extract_line_id(item: dict) -> str:
    line_id = (item.get("LineID") or item.get("LineNo") or "").strip().upper()
    if not line_id:
        route_id = (item.get("RouteID") or "").strip()
        line_id = route_id.split("-", 1)[0].upper() if route_id else ""
    return line_id


def line_allowed(operator: str, line_id: str) -> bool:
    allowed = INCLUDE_LINES.get(operator)
    return (not allowed) or (line_id in allowed)


def normalize_hhmm(raw_time: str) -> tuple[str, int]:
    """統一成營運日 HH:MM（00:00~03:59 -> 24:00~27:59），回傳 (hhmm, sort_min)"""
    parts = raw_time.strip().split(":")
    h, m = int(parts[0]), int(parts[1])
    if h < 4:
        h += 24
    return f"{h:02d}:{m:02d}", h * 60 + m


def build_day_key(service_day: dict | None) -> str:
    if not service_day:
        return "11111111:每日"
    bits = "".join("1" if service_day.get(f, False) else "0" for f in DAY_FIELDS)
    tag = (service_day.get("ServiceTag") or "").strip()
    if not tag:
        tag = "每日" if bits == "11111111" else ("未排班" if bits == "00000000" else "未分類")
    return f"{bits}:{tag}"


def convert_timetable_payload(operator: str, raw_items: list[dict]) -> tuple[dict[str, dict], dict[str, dict], list[str]]:
    """
    將 TDX StationTimeTable 清單轉換成與 KRTC_R.json 相同的結構，
    同時順便萃取出站名對照表供 stations.json 備援。
    """
    grouped: dict[str, dict] = {}
    meta: dict[str, dict] = {}
    station_names: dict[str, dict[str, dict[str, str]]] = {}
    non_zero_types: dict[str, int] = collections.Counter()
    notes: list[str] = []

    for item in raw_items:
        line_id = extract_line_id(item)
        if not line_id or not line_allowed(operator, line_id):
            continue

        station_id = (item.get("StationID") or "").strip()
        # TDX 歷史欄位拼字為 DestinationStaionID（缺 t），兩者皆相容
        dest_id = (item.get("DestinationStaionID") or item.get("DestinationStationID") or "").strip()
        if not station_id or not dest_id:
            continue

        # 記錄站名備援
        st_name = item.get("StationName") or {}
        if st_name.get("Zh_tw") or st_name.get("En"):
            station_names.setdefault(line_id, {})[station_id] = {
                "zh": st_name.get("Zh_tw", ""),
                "en": st_name.get("En", ""),
            }
        dst_name = item.get("DestinationStationName") or {}
        if dst_name.get("Zh_tw") or dst_name.get("En"):
            station_names.setdefault(line_id, {}).setdefault(
                dest_id,
                {"zh": dst_name.get("Zh_tw", ""), "en": dst_name.get("En", "")},
            )

        dir_key = str(item.get("Direction", 0))
        day_key = build_day_key(item.get("ServiceDay"))
        timetables = item.get("Timetables") or []
        if not timetables:
            continue

        line_meta = meta.setdefault(line_id, {"version": 0, "updateTime": ""})
        ver = item.get("VersionID")
        if isinstance(ver, int) and ver > line_meta["version"]:
            line_meta["version"] = ver
        upd = (item.get("UpdateTime") or "").strip()
        if upd and upd > line_meta["updateTime"]:
            line_meta["updateTime"] = upd

        bucket = (
            grouped.setdefault(line_id, {})
            .setdefault(station_id, {})
            .setdefault(dir_key, {})
            .setdefault(day_key, {})
            .setdefault(dest_id, set())
        )
        for entry in timetables:
            dep = entry.get("DepartureTime")
            if not dep:
                continue
            ttype = entry.get("TrainType", 0)
            if ttype not in (0, None, "0"):
                non_zero_types[f"{operator}_{line_id}"] += 1
            hhmm, sort_min = normalize_hhmm(dep)
            bucket.add((sort_min, hhmm))

    outputs: dict[str, dict] = {}
    for line_id, stations_map in sorted(grouped.items()):
        clean_stations: dict[str, dict] = {}
        for st, dirs in sorted(stations_map.items()):
            clean_stations[st] = {}
            for dk, days in sorted(dirs.items()):
                clean_stations[st][dk] = {}
                for day_key, dests in sorted(days.items()):
                    clean_stations[st][dk][day_key] = {
                        dest: [hhmm for _, hhmm in sorted(pairs)]
                        for dest, pairs in sorted(dests.items())
                    }
        outputs[line_id] = {
            "operator": operator,
            "line": line_id,
            "version": meta[line_id]["version"],
            "updateTime": meta[line_id]["updateTime"],
            "stations": clean_stations,
        }

    for k, cnt in sorted(non_zero_types.items()):
        notes.append(f"`{k}` 含 {cnt} 筆 `TrainType != 0` 班次（快慢車），已保留全部發車時間。")

    return outputs, station_names, notes


def convert_s2s_payload(operator: str, raw_items: list[dict]) -> dict[str, dict[str, dict[str, int]]]:
    """將 TDX S2STravelTime 清單轉換成與 travel-times.json 相同的格式"""
    result: dict[str, dict[str, dict[str, int]]] = {}
    for item in raw_items:
        line_id = extract_line_id(item)
        if not line_id or not line_allowed(operator, line_id):
            continue
        travel_times = item.get("TravelTimes") or []
        if not travel_times:
            continue
        line_map = result.setdefault(line_id, {})
        for seg in travel_times:
            u = (seg.get("FromStationID") or "").strip()
            v = (seg.get("ToStationID") or "").strip()
            if not u or not v:
                continue
            run_s = int(seg.get("RunTime") or 0)
            stop_s = int(seg.get("StopTime") or 0)
            key = f"{u}->{v}"
            # 同鍵若重複出現（例如多個 RouteID 涵蓋相同區間），優先保留有值的紀錄
            if key not in line_map or (line_map[key]["run"] == 0 and run_s > 0):
                line_map[key] = {"run": run_s, "stop": stop_s}
    return result


def convert_station_of_line_payload(operator: str, raw_items: list[dict]) -> dict[str, list[dict]]:
    """將 TDX StationOfLine 清單轉換成路線站序與中英文站名"""
    result: dict[str, dict[str, dict]] = {}
    for item in raw_items:
        line_id = extract_line_id(item)
        if not line_id or not line_allowed(operator, line_id):
            continue
        stations = item.get("Stations") or []
        if not stations:
            continue
        line_dict = result.setdefault(line_id, {})
        for idx, st in enumerate(stations, start=1):
            sid = (st.get("StationID") or "").strip()
            if not sid:
                continue
            seq = st.get("Sequence")
            seq_num = int(seq) if seq is not None else idx
            st_name = st.get("StationName") or {}
            entry = {
                "id": sid,
                "seq": seq_num,
                "zh": st_name.get("Zh_tw", ""),
                "en": st_name.get("En", ""),
                "dist": st.get("CumulativeDistance"),
            }
            if sid not in line_dict or entry["seq"] < line_dict[sid]["seq"]:
                line_dict[sid] = entry

    ordered: dict[str, list[dict]] = {}
    for line_id, st_map in sorted(result.items()):
        ordered[line_id] = sorted(st_map.values(), key=lambda x: (x["seq"], x["id"]))
    return ordered


def send_telegram_report(title: str, lines: list[str]) -> None:
    if not (TG_BOT_TOKEN and TG_CHAT_IDS):
        return
    url = f"https://api.telegram.org/bot{TG_BOT_TOKEN}/sendMessage"
    body = f"<b>{html.escape(title)}</b>\n" + "\n".join(html.escape(x) for x in lines)
    if len(body) > 3900:
        body = body[:3900] + "\n...(已截斷)"
    for chat_id in TG_CHAT_IDS:
        try:
            r = requests.post(
                url,
                json={"chat_id": chat_id, "text": body, "parse_mode": "HTML"},
                timeout=12,
            )
            if r.status_code != 200:
                print(f"[!] TG 推播失敗 ({chat_id}): HTTP {r.status_code} {r.text[:200]}")
        except Exception as e:
            print(f"[!] TG 推播例外 ({chat_id}): {e}")


def main() -> None:
    if not KEY_PAIRS:
        print("[Fatal Error] 缺少 TDX 金鑰環境變數（TDX_CLIENT_ID / TDX_CLIENT_SECRET）")
        sys.exit(1)

    now_tp = datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds")
    print(f"開始抓取 TDX 捷運／輕軌完整資料（{len(TARGET_OPERATORS)} 家業者，{len(KEY_PAIRS)} 組金鑰）...")
    print(f"目標業者: {', '.join(TARGET_OPERATORS)}")

    manifest = load_json(MANIFEST_PATH, {"timetables": {}})
    manifest_tt = manifest.setdefault("timetables", {})
    travel_times = load_json(TRAVEL_TIMES_PATH, {})
    stations_db = load_json(STATIONS_PATH, {})
    http_cache = load_json(CACHE_FILE, {})

    get_valid_token()

    report_lines = [f"## TDX 捷運資料自動抓取報告（{now_tp}）", ""]
    tg_lines = [f"時間：{now_tp}", f"業者：{', '.join(TARGET_OPERATORS)}"]

    for op in TARGET_OPERATORS:
        label = OPERATOR_LABELS.get(op, op)
        report_lines.append(f"### {op}（{label}）")

        # ------------------------------------------
        # 1) 時刻表 StationTimeTable
        # ------------------------------------------
        skip_optional_404 = False
        if op in SKIP_TIMETABLE_OPS:
            print(f"[-] 時刻表 {op}：已設定略過（TDX 未提供此端點）")
            report_lines.append("- 時刻表：已略過（TDX 未提供此端點）")
            status, payload, meta = "skipped", None, {}
            tt_cache_key = f"StationTimeTable:{op}"
            prev_files = []
            tt_intact = False
        else:
            tt_cache_key = f"StationTimeTable:{op}"
            prev_files = http_cache.get(tt_cache_key, {}).get("files", [])
            tt_intact = bool(prev_files) and all(Path(p).exists() for p in prev_files)
            tt_url = f"https://tdx.transportdata.tw/api/basic/v2/Rail/Metro/StationTimeTable/{op}?$format=JSON"

            status, payload, meta = tdx_get_json(
                tt_cache_key, tt_url, http_cache, tt_intact, f"時刻表 {op}"
            )

        if status == "skipped":
            pass
        elif status == "304":
            line_s = f"- 時刻表：304 未更新，沿用快取（{len(prev_files)} 條線）"
            report_lines.append(line_s)
            tg_lines.append(f"{op}: 時刻表 304 未更新")
        elif status == "200":
            raw_items = extract_items(payload, ("StationTimeTables", "Data"))
            line_outputs, fallback_names, notes = convert_timetable_payload(op, raw_items)
            if not line_outputs:
                msg = f"`{op}` 時刻表回傳空資料，保留舊檔不覆蓋。"
                print(f"[!] {msg}")
                WARNINGS.append(msg)
                report_lines.append(f"- 時刻表：空資料（保留舊檔）")
            else:
                written: list[str] = []
                for line_id, obj in line_outputs.items():
                    key = f"{op}_{line_id}"
                    rel_path = f"timetables/{key}.json"
                    raw_bytes = write_json_compact(Path(rel_path), obj)
                    digest = sha256_prefix(raw_bytes)
                    manifest_tt[key] = {
                        "file": rel_path,
                        "hash": digest,
                        "version": obj["version"],
                    }
                    written.append(rel_path)
                    report_lines.append(
                        f"- 時刻表 `{key}`：v{obj['version']} | {len(obj['stations'])} 站 | "
                        f"{len(raw_bytes) / 1024:.1f} KB | hash `{digest}`"
                    )
                # 寫入站名備援（若 StationOfLine 抓不到仍能顯示中文站名）
                op_st_db = stations_db.setdefault(op, {})
                for line_id, name_map in fallback_names.items():
                    if line_id not in op_st_db:
                        op_st_db[line_id] = [
                            {"id": sid, "seq": i, "zh": info["zh"], "en": info["en"], "dist": None}
                            for i, (sid, info) in enumerate(sorted(name_map.items()), start=1)
                        ]
                http_cache[tt_cache_key] = {
                    "etag": meta.get("etag"),
                    "last_modified": meta.get("last_modified"),
                    "record_count": len(raw_items),
                    "files": written,
                    "updated_at": now_tp,
                }
                WARNINGS.extend(notes)
                print(
                    f"[V] 時刻表 {op} 成功：{len(raw_items)} 筆 -> {len(written)} 條線"
                    f"（回應 {meta.get('bytes', 0) / 1024:.0f} KB）"
                )
                tg_lines.append(f"{op}: 時刻表更新 {len(written)} 條線")
        elif status == "404":
            msg = f"`{op}`（{label}）時刻表回傳 HTTP 404，已略過不中斷其他業者。"
            WARNINGS.append(msg)
            report_lines.append("- 時刻表：HTTP 404，已略過（請確認 TDX 代碼）")
            tg_lines.append(f"{op}: 時刻表 404 略過")
            skip_optional_404 = True
        else:
            if tt_intact:
                msg = f"`{op}` 時刻表抓取失敗，沿用本地舊檔。"
                WARNINGS.append(msg)
                report_lines.append("- 時刻表：抓取失敗，沿用舊檔")
                tg_lines.append(f"{op}: 時刻表失敗（沿用舊檔）")
            else:
                FAILED_ENDPOINTS.append(tt_cache_key)
                report_lines.append("- 時刻表：抓取失敗且無舊檔")
                tg_lines.append(f"{op}: 時刻表失敗（無舊檔）")

        if skip_optional_404:
            report_lines.append("")
            continue

        # ------------------------------------------
        # 2) 站間行車時間 S2STravelTime（寫入 travel-times.json）
        # ------------------------------------------
        if FETCH_TRAVEL_TIMES and op in SKIP_S2S_OPS:
            print(f"[-] 站間秒數 {op}：已設定略過（TDX 未提供此端點，將由對齊腳本反推）")
            report_lines.append("- 站間秒數：已略過（TDX 未提供此端點，由對齊腳本反推）")
        elif FETCH_TRAVEL_TIMES:
            s2s_cache_key = f"S2STravelTime:{op}"
            s2s_intact = TRAVEL_TIMES_PATH.exists() and op in travel_times and bool(travel_times[op])
            s2s_url = f"https://tdx.transportdata.tw/api/basic/v2/Rail/Metro/S2STravelTime/{op}?$format=JSON"
            st_s2s, pl_s2s, meta_s2s = tdx_get_json(
                s2s_cache_key, s2s_url, http_cache, s2s_intact, f"站間秒數 {op}"
            )
            if st_s2s == "304":
                report_lines.append(f"- 站間秒數：304 未更新（沿用 {len(travel_times.get(op, {}))} 條線）")
            elif st_s2s == "200":
                raw_s2s = extract_items(pl_s2s, ("S2STravelTimes", "Data"))
                parsed_s2s = convert_s2s_payload(op, raw_s2s)
                if parsed_s2s:
                    travel_times[op] = parsed_s2s
                    http_cache[s2s_cache_key] = {
                        "etag": meta_s2s.get("etag"),
                        "last_modified": meta_s2s.get("last_modified"),
                        "record_count": len(raw_s2s),
                        "updated_at": now_tp,
                    }
                    detail = ", ".join(f"{ln}({len(m)})" for ln, m in sorted(parsed_s2s.items()))
                    print(f"[V] 站間秒數 {op} 成功：{detail}")
                    report_lines.append(f"- 站間秒數：更新成功 {detail}")
                else:
                    msg = f"`{op}` S2STravelTime 回傳空資料，對齊腳本將改以時刻表與站序推估。"
                    WARNINGS.append(msg)
                    report_lines.append("- 站間秒數：空資料（將改由時刻表反推）")
            elif st_s2s == "404":
                report_lines.append("- 站間秒數：HTTP 404（將改由時刻表反推）")
            else:
                msg = f"`{op}` S2STravelTime 抓取失敗，保留舊資料或改由時刻表反推。"
                WARNINGS.append(msg)
                report_lines.append("- 站間秒數：抓取失敗（已保留舊資料）")

        # ------------------------------------------
        # 3) 路線站序與站名 StationOfLine（寫入 stations.json）
        # ------------------------------------------
        if FETCH_STATIONS:
            sol_cache_key = f"StationOfLine:{op}"
            sol_intact = STATIONS_PATH.exists() and op in stations_db and bool(stations_db[op])
            sol_url = f"https://tdx.transportdata.tw/api/basic/v2/Rail/Metro/StationOfLine/{op}?$format=JSON"
            st_sol, pl_sol, meta_sol = tdx_get_json(
                sol_cache_key, sol_url, http_cache, sol_intact, f"路線站序 {op}"
            )
            if st_sol == "304":
                report_lines.append(f"- 路線站序：304 未更新（沿用 {len(stations_db.get(op, {}))} 條線）")
            elif st_sol == "200":
                raw_sol = extract_items(pl_sol, ("StationOfLines", "Data"))
                parsed_sol = convert_station_of_line_payload(op, raw_sol)
                if parsed_sol:
                    stations_db[op] = parsed_sol
                    http_cache[sol_cache_key] = {
                        "etag": meta_sol.get("etag"),
                        "last_modified": meta_sol.get("last_modified"),
                        "record_count": len(raw_sol),
                        "updated_at": now_tp,
                    }
                    detail = ", ".join(f"{ln}({len(m)}站)" for ln, m in sorted(parsed_sol.items()))
                    print(f"[V] 路線站序 {op} 成功：{detail}")
                    report_lines.append(f"- 路線站序：更新成功 {detail}")
                else:
                    report_lines.append("- 路線站序：空資料（沿用備援站名）")
            elif st_sol == "404":
                report_lines.append("- 路線站序：HTTP 404（沿用備援站名）")
            else:
                msg = f"`{op}` StationOfLine 抓取失敗，沿用既有站序／站名。"
                WARNINGS.append(msg)
                report_lines.append("- 路線站序：抓取失敗（沿用既有資料）")

        report_lines.append("")

    if WARNINGS:
        report_lines.extend(["### 警告與備註"] + [f"- {w}" for w in WARNINGS])
        tg_lines.extend(["", "警告："] + WARNINGS[:10])

    # 更新頂層時間戳後寫檔
    manifest["updatedAt"] = now_tp
    write_json_pretty(MANIFEST_PATH, manifest)
    write_json_compact(TRAVEL_TIMES_PATH, travel_times)
    write_json_compact(STATIONS_PATH, stations_db)
    write_json_pretty(CACHE_FILE, http_cache)

    report = "\n".join(report_lines)
    print("\n" + report)

    summary_file = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_file:
        with open(summary_file, "a", encoding="utf-8") as f:
            f.write(report + "\n")

    send_telegram_report("TDX 捷運時刻表打包結果", tg_lines)

    if FAILED_ENDPOINTS:
        print(f"[Fatal Error] 以下必要資料抓取失敗且無舊檔：{', '.join(FAILED_ENDPOINTS)}")
        sys.exit(1)


if __name__ == "__main__":
    main()
