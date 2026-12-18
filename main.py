#!/usr/bin/env python3
"""
從 TDX 抓取高雄捷運 (KRTC) 時刻表與站間行車時間，
完成車次縫合與站間秒數對齊，輸出輕量 JSON 供前端 HTML 渲染。
（沿用 3 組 TDX 金鑰自動備援、60 秒 5 次限速器與 304 HTTP 快取機制）
"""

from __future__ import annotations

import collections
import hashlib
import json
import os
import sys
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from statistics import mean

import requests

# 強制 Log 即時印出，不等待 Buffer
sys.stdout.reconfigure(line_buffering=True)

# ==========================================
# 從 GitHub Secrets 讀取 3 組 TDX 金鑰
# ==========================================
KEY_PAIRS: list[dict[str, str]] = []

for idx, (id_env, sec_env, label) in enumerate(
    [
        ("TDX_CLIENT_ID", "TDX_CLIENT_SECRET", "主 Key (Key 1)"),
        ("TDX_CLIENT_ID_2", "TDX_CLIENT_SECRET_2", "備用 Key (Key 2)"),
        ("TDX_CLIENT_ID_3", "TDX_CLIENT_SECRET_3", "備用 Key (Key 3)"),
    ],
    start=1,
):
    cid = os.environ.get(id_env)
    csec = os.environ.get(sec_env)
    if cid and csec:
        KEY_PAIRS.append({"id": cid.strip(), "secret": csec.strip(), "name": label})

# ==========================================
# 路徑與常數設定
# ==========================================
OPERATOR = "KRTC"
LINE_CONFIG = {
    "R": ("R3", "RK1"),
    "O": ("O1", "OT1"),
}
DAY_FIELDS = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
    "NationalHolidays",
]

CACHE_FILE = Path("http_cache_krtc.json")
OUT_DIR = Path("aligned")
MAX_ATTEMPTS = 5

TDX_ENDPOINTS = {
    "timetable": f"https://tdx.transportdata.tw/api/basic/v2/Rail/Metro/StationTimeTable/{OPERATOR}?$format=JSON",
    "travel_time": f"https://tdx.transportdata.tw/api/basic/v2/Rail/Metro/S2STravelTime/{OPERATOR}?$format=JSON",
}

# ==========================================
# 金鑰與 Token 狀態管理（同 45 天加班車機制）
# ==========================================
current_key_index = 0
current_token: str | None = None
DEAD_KEYS: set[int] = set()
AUTH_FAILS: dict[int, int] = {}
REQUEST_TIMESTAMPS: collections.deque[float] = collections.deque(maxlen=5)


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


def load_http_cache() -> dict:
    if CACHE_FILE.exists():
        try:
            return json.loads(CACHE_FILE.read_text(encoding="utf-8"))
        except Exception as e:
            print(f"[!] 讀取 HTTP Cache 失敗: {e}")
    return {}


def save_http_cache(cache_data: dict) -> None:
    try:
        CACHE_FILE.write_text(
            json.dumps(cache_data, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
    except Exception as e:
        print(f"[!] 儲存 HTTP Cache 失敗: {e}")


def get_tdx_token(client_id: str, client_secret: str) -> str | None:
    """跟 TDX 拿 Token"""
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
        print(f"[!] 【HTTP {resp.status_code}】金鑰驗證失敗: {resp.text[:200]}")
        return None
    except Exception as e:
        print(f"[!] 取得 Token 時發生連線錯誤: {e}")
        return None


def get_valid_token() -> str:
    global current_key_index, current_token
    alive_indices = [i for i in range(len(KEY_PAIRS)) if i not in DEAD_KEYS]

    if not alive_indices:
        print("[Fatal Error] ❌ 所有 TDX 金鑰皆已被標記為無效（或未設定任何金鑰）！")
        sys.exit(1)

    for idx in alive_indices:
        key_info = KEY_PAIRS[idx]
        print(f"[Key System] 嘗試驗證【{key_info['name']}】...")
        token = get_tdx_token(key_info["id"], key_info["secret"])
        if token:
            current_key_index = idx
            current_token = token
            print(f"[Key System] 🎉 【{key_info['name']}】驗證成功並啟用！")
            return current_token
        print(f"[Key System] ❌ 【{key_info['name']}】驗證失敗！")
        DEAD_KEYS.add(idx)

    print("[Fatal Error] ❌ 無可用金鑰！")
    sys.exit(1)


def fetch_tdx_json(cache_key: str, api_url: str, http_cache: dict) -> list | dict:
    """支援 304 快取、連續 2 次 401/403 自動切 Key、429 限速冷卻的 TDX 抓取函式"""
    global current_token, current_key_index
    cached_info = http_cache.get(cache_key, {})

    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            wait_for_rate_limit()
            headers = {
                "authorization": f"Bearer {current_token}",
                "accept": "application/json",
            }
            last_modified = cached_info.get("last_modified")
            if last_modified and cached_info.get("data"):
                headers["If-Modified-Since"] = last_modified

            resp = requests.get(api_url, headers=headers, timeout=25)

            if resp.status_code == 304:
                print(f"[304 Cache Hit] {cache_key} 資料未更新，使用快取")
                AUTH_FAILS[current_key_index] = 0
                return cached_info["data"]

            if resp.status_code == 200:
                data = resp.json()
                http_cache[cache_key] = {
                    "last_modified": resp.headers.get("Last-Modified"),
                    "data": data,
                }
                print(
                    f"[V] {cache_key} 抓取成功，共 {len(data)} 筆"
                    f"（回應 {len(resp.content) / 1024:.0f} KB）"
                )
                AUTH_FAILS[current_key_index] = 0
                return data

            if resp.status_code in (401, 403):
                AUTH_FAILS[current_key_index] = AUTH_FAILS.get(current_key_index, 0) + 1
                if AUTH_FAILS[current_key_index] >= 2:
                    print(f"[X] {cache_key} 同一把 Key 連續驗證失敗，標記為失效並換 Key...")
                    DEAD_KEYS.add(current_key_index)
                    current_token = get_valid_token()
                else:
                    print(f"[X] {cache_key} 驗證失敗（第 1 次），同一把 Key 重新取 Token...")
                    key_info = KEY_PAIRS[current_key_index]
                    new_token = get_tdx_token(key_info["id"], key_info["secret"])
                    if new_token:
                        current_token = new_token
                    else:
                        DEAD_KEYS.add(current_key_index)
                        current_token = get_valid_token()
                time.sleep(0.5)

            elif resp.status_code == 429:
                print(f"[-] {cache_key} 觸發 429 限速，等待 60 秒...")
                time.sleep(60)

            else:
                print(f"[X] {cache_key} HTTP {resp.status_code}（第 {attempt}/{MAX_ATTEMPTS} 次），重試...")
                time.sleep(8.0)

        except Exception as e:
            print(f"[!] {cache_key} 發生例外: {e}（第 {attempt}/{MAX_ATTEMPTS} 次），重試...")
            time.sleep(8.0)

    if cached_info.get("data"):
        print(f"[!] {cache_key} 重試 {MAX_ATTEMPTS} 次仍失敗，沿用舊快取")
        return cached_info["data"]

    print(f"[Fatal Error] ❌ {cache_key} 抓取失敗且無快取可用！")
    sys.exit(1)


# ==========================================
# TDX 原始資料正規化
# ==========================================
def sha256_prefix(data: bytes, length: int = 12) -> str:
    return hashlib.sha256(data).hexdigest()[:length]


def to_sec(hhmm: str) -> int:
    h, m = map(int, hhmm.split(":"))
    if h < 4:  # 跨日凌晨班次（00:xx ~ 03:xx）統一轉為 24:xx+
        h += 24
    return (h * 60 + m) * 60


def fmt_hhmm(sec: int) -> str:
    return f"{sec // 3600:02d}:{(sec % 3600) // 60:02d}"


def build_day_key(service_day: dict) -> str:
    bits = "".join("1" if service_day.get(f) else "0" for f in DAY_FIELDS)
    tag = (service_day.get("ServiceTag") or "").strip()
    return f"{bits}:{tag}" if tag else bits


def parse_tdx_travel_times(raw_s2s: list[dict]) -> dict[str, dict[str, dict[str, int]]]:
    """將 TDX S2STravelTime 整理為 {line: {'u->v': {'run': int, 'stop': int}}}"""
    by_line: dict[str, dict[str, dict[str, int]]] = {}
    for route in raw_s2s:
        line = route.get("LineID")
        if line not in LINE_CONFIG:
            continue
        seg_map = by_line.setdefault(line, {})
        for seg in route.get("TravelTimes", []):
            u = seg.get("FromStationID")
            v = seg.get("ToStationID")
            if u and v:
                seg_map[f"{u}->{v}"] = {
                    "run": int(seg.get("RunTime", 0)),
                    "stop": int(seg.get("StopTime", 0)),
                }
    return by_line


def parse_tdx_timetables(raw_tt: list[dict]) -> dict[str, dict]:
    """將 TDX StationTimeTable 整理為依路線分類的 stations 結構"""
    by_line: dict[str, dict] = {}
    for item in raw_tt:
        line = item.get("LineID")
        if line not in LINE_CONFIG:
            continue
        line_obj = by_line.setdefault(
            line,
            {
                "version": item.get("VersionID"),
                "updateTime": item.get("UpdateTime"),
                "stations": {},
            },
        )
        st = item.get("StationID")
        dir_key = str(item.get("Direction"))
        # 容錯 TDX 常見拼字 DestinationStaionID（缺 t）
        dest = item.get("DestinationStaionID") or item.get("DestinationStationID")
        day_key = build_day_key(item.get("ServiceDay", {}))
        if not (st and dest):
            continue

        times = [
            t["DepartureTime"]
            for t in item.get("Timetables", [])
            if t.get("DepartureTime")
        ]
        if not times:
            continue

        (
            line_obj["stations"]
            .setdefault(st, {})
            .setdefault(dir_key, {})
            .setdefault(day_key, {})
            .setdefault(dest, [])
            .extend(times)
        )
    return by_line


# ==========================================
# 車次縫合與站間秒數對齊演算法
# ==========================================
def infer_station_order(seg_map: dict, origin: str, dest: str) -> list[str]:
    adj: dict[str, list[str]] = {}
    for key in seg_map:
        u, v = key.split("->")
        adj.setdefault(u, []).append(v)

    order = [origin]
    seen = {origin}
    while order[-1] != dest:
        cur = order[-1]
        candidates = [v for v in adj.get(cur, []) if v not in seen]
        if len(candidates) != 1:
            raise ValueError(f"站序推斷失敗 {cur} -> {dest}: {candidates}")
        nxt = candidates[0]
        order.append(nxt)
        seen.add(nxt)
    return order


def stitch_trips(
    stations_data: dict,
    ordered_stations: list[str],
    dir_key: str,
    day_key: str,
    dest: str,
    min_gap: int = 60,
    max_gap: int = 360,
) -> tuple[list[dict], list[tuple[str, int]]]:
    active_trips: list[dict] = []
    mid_starts: list[tuple[str, int]] = []

    for idx, st in enumerate(ordered_stations[:-1]):
        deps = sorted(
            set(
                to_sec(t)
                for t in stations_data.get(st, {})
                .get(dir_key, {})
                .get(day_key, {})
                .get(dest, [])
            )
        )
        used: set[int] = set()
        if idx > 0:
            prev_expected = ordered_stations[idx - 1]
            active_trips.sort(key=lambda tr: tr["stops"][-1][1])
            for tr in active_trips:
                prev_st, prev_t = tr["stops"][-1]
                if prev_st != prev_expected:
                    continue
                match_i = next(
                    (
                        i
                        for i, t in enumerate(deps)
                        if i not in used and min_gap <= (t - prev_t) <= max_gap
                    ),
                    None,
                )
                if match_i is not None:
                    tr["stops"].append((st, deps[match_i]))
                    used.add(match_i)

        for i, t in enumerate(deps):
            if i not in used:
                active_trips.append({"dir": int(dir_key), "dest": dest, "stops": [(st, t)]})
                if idx > 0:
                    mid_starts.append((st, t))

    active_trips.sort(key=lambda tr: tr["stops"][0][1])
    return active_trips, mid_starts


def write_json(path: Path, payload: dict) -> bytes:
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    path.write_bytes(raw)
    return raw


def calibrate_line(line: str, tt_data: dict, raw_tt_line: dict) -> tuple[dict, list[str]]:
    end_a, end_b = LINE_CONFIG[line]
    order0 = infer_station_order(raw_tt_line, end_a, end_b)
    order1 = infer_station_order(raw_tt_line, end_b, end_a)
    if order0 != list(reversed(order1)):
        raise ValueError(f"KRTC_{line} 雙向站序不一致")

    st_index = {s: i for i, s in enumerate(order0)}
    days = sorted(
        {
            dk
            for st_data in tt_data["stations"].values()
            for d in ("0", "1")
            for dk in st_data.get(d, {}).keys()
        }
    )

    seg_deltas: dict[str, list[int]] = {k: [] for k in raw_tt_line}
    trips_by_day: dict[str, list[dict]] = {}
    summary_lines = [f"### KRTC_{line} (v{tt_data.get('version')})"]

    for day_key in days:
        day_trips: list[dict] = []
        for dir_key, ordered in (("0", order0), ("1", order1)):
            trips, mid_starts = stitch_trips(
                tt_data["stations"], ordered, dir_key, day_key, ordered[-1]
            )
            short_ends = sum(1 for tr in trips if tr["stops"][-1][0] != ordered[-2])
            for tr in trips:
                stops = tr["stops"]
                for (u, tu), (v, tv) in zip(stops[:-1], stops[1:]):
                    seg_deltas[f"{u}->{v}"].append(tv - tu)
            day_trips.extend(trips)
            ms_str = ", ".join(f"{s}@{fmt_hhmm(t)}" for s, t in mid_starts) or "無"
            summary_lines.append(
                f"- `{day_key}` dir `{dir_key}`: **{len(trips)}** 班 | 中途發車: {ms_str} | 提前折返: {short_ends}"
            )
        trips_by_day[day_key] = day_trips

    # 站間秒數反推（排除起點 stop=300 折返時間）
    calibrated: dict[str, dict] = {}
    for ordered in (order0, order1):
        for i in range(len(ordered) - 1):
            u, v = ordered[i], ordered[i + 1]
            seg = f"{u}->{v}"
            dwell_v = (
                raw_tt_line[f"{v}->{ordered[i + 2]}"]["stop"]
                if i + 2 < len(ordered)
                else raw_tt_line[seg]["stop"]
            )
            samples = seg_deltas[seg]
            if samples:
                cycle_avg = round(mean(samples), 1)
                calibrated[seg] = {
                    "run": max(30, round(cycle_avg - dwell_v)),
                    "stop": dwell_v,
                    "cycle": cycle_avg,
                    "samples": len(samples),
                    "source": "timetable",
                }
            else:
                calibrated[seg] = {
                    "run": raw_tt_line[seg]["run"],
                    "stop": dwell_v,
                    "cycle": None,
                    "samples": 0,
                    "source": "pending_backfill",
                }

    # 終點最後一段由對向實測值回填
    for seg, info in calibrated.items():
        if info["cycle"] is None:
            u, v = seg.split("->")
            rev = f"{v}->{u}"
            if rev in calibrated and calibrated[rev]["cycle"] is not None:
                opp_cycle = calibrated[rev]["cycle"]
                info["cycle"] = opp_cycle
                info["run"] = max(30, round(opp_cycle - info["stop"]))
                info["source"] = f"backfill_from_{rev}"

    # 輸出 segments.json 與按日壓縮 JSON
    line_out = OUT_DIR / f"KRTC_{line}"
    seg_raw = write_json(
        line_out / "segments.json",
        {
            "operator": OPERATOR,
            "line": line,
            "stations": order0,
            "sourceVersion": tt_data.get("version"),
            "updateTime": tt_data.get("updateTime"),
            "segments": calibrated,
        },
    )

    day_entries = []
    for day_key, trips in trips_by_day.items():
        code, _, label = day_key.partition(":")
        encoded_trips = []
        for tr in trips:
            stops = tr["stops"]
            deltas = []
            for k in range(1, len(stops)):
                diff_sec = stops[k][1] - stops[k - 1][1]
                if diff_sec % 60 != 0 or not (1 <= diff_sec // 60 <= 9):
                    raise ValueError(f"異常站間間隔 {diff_sec}s ({line} {day_key})")
                deltas.append(str(diff_sec // 60))
            last_st, last_t = stops[-1]
            final_cycle = calibrated[f"{last_st}->{tr['dest']}"]["cycle"]
            # [dir, startStationIdx, startMinute, deltaMinString, endArrivalSec]
            encoded_trips.append(
                [
                    tr["dir"],
                    st_index[stops[0][0]],
                    stops[0][1] // 60,
                    "".join(deltas),
                    round(last_t + final_cycle),
                ]
            )

        day_raw = write_json(
            line_out / f"{code}.json",
            {"dayKey": day_key, "trips": encoded_trips},
        )
        day_entries.append(
            {
                "code": code,
                "label": label,
                "file": f"KRTC_{line}/{code}.json",
                "hash": sha256_prefix(day_raw),
                "size": len(day_raw),
                "trips": len(encoded_trips),
            }
        )

    dir0_total = sum(calibrated[f"{u}->{v}"]["cycle"] for u, v in zip(order0[:-1], order0[1:]))
    dir1_total = sum(calibrated[f"{u}->{v}"]["cycle"] for u, v in zip(order1[:-1], order1[1:]))
    summary_lines.append(
        f"- 全線校正總耗時：dir 0 = **{dir0_total/60:.2f} 分**、dir 1 = **{dir1_total/60:.2f} 分**"
    )

    return {
        "sourceVersion": tt_data.get("version"),
        "updateTime": tt_data.get("updateTime"),
        "segmentsFile": f"KRTC_{line}/segments.json",
        "segmentsHash": sha256_prefix(seg_raw),
        "days": day_entries,
    }, summary_lines


def main() -> None:
    if not KEY_PAIRS:
        print("[Fatal Error] ❌ 未偵測到任何 TDX 金鑰環境變數（TDX_CLIENT_ID / _2 / _3）！")
        sys.exit(1)

    print(f"[Init] 載入 {len(KEY_PAIRS)} 組 TDX 金鑰，開始同步高雄捷運資料...")
    get_valid_token()
    http_cache = load_http_cache()

    raw_s2s = fetch_tdx_json("krtc_s2s", TDX_ENDPOINTS["travel_time"], http_cache)
    raw_tt = fetch_tdx_json("krtc_timetable", TDX_ENDPOINTS["timetable"], http_cache)
    save_http_cache(http_cache)

    s2s_by_line = parse_tdx_travel_times(raw_s2s)
    tt_by_line = parse_tdx_timetables(raw_tt)

    tw_now = datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds")
    aligned_manifest = {"generatedAt": tw_now, "lines": {}}
    gh_summary = [f"## KRTC 時刻表對齊結果（{tw_now}）", ""]

    for line in LINE_CONFIG:
        if line not in tt_by_line or line not in s2s_by_line:
            gh_summary.append(f"- ⚠️ 略過 `KRTC_{line}`（TDX 回傳缺少時刻表或站間時間）")
            continue
        result, lines = calibrate_line(line, tt_by_line[line], s2s_by_line[line])
        aligned_manifest["lines"][f"KRTC_{line}"] = result
        gh_summary.extend(lines)
        gh_summary.append("")

    write_json(OUT_DIR / "manifest.json", aligned_manifest)

    report = "\n".join(gh_summary)
    print("\n" + report)
    summary_file = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_file:
        with open(summary_file, "a", encoding="utf-8") as f:
            f.write(report + "\n")


if __name__ == "__main__":
    main()
