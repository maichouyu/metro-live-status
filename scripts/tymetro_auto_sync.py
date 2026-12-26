#!/usr/bin/env python3
"""
桃園機場捷運 (TYMC_A) 自動化時刻表同步腳本（官網時刻表查詢版）

資料來源：
  POST https://www.tymetro.com.tw/tymetro-new/tw/_pages/travel-guide/timetable-search.php

運作模式：
  1. patrol  : 輕量巡檢（預設僅抽查當日營運日的 A01->A02 與 A01->A03），比對現有
               aligned/TYMC_A/<dayCode>.json；若發現變動或尚無檔案，自動觸發同步。
  2. collect : 預設僅抓取當日營運日（--day today，亦可指定 weekday / holiday / all）
               雙向所有相鄰區間（普通車＋直達車），兩階段連鎖配對串成完整班次，
               並對非端點起訖班次向官網反查前後區間以區分「合法特殊區間車」與
               「斷鏈殘缺班次」，再安全重建 aligned/TYMC_A/ 與 manifest.json。
  3. build   : 僅依現有 state/tymetro_raw_*.json 重建 aligned/TYMC_A/ 與 manifest.json。
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import json
import re
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

TYMETRO_SEARCH_URL = (
    "https://www.tymetro.com.tw/tymetro-new/tw/_pages/travel-guide/timetable-search.php"
)

OPERATING_STATIONS = [
    "A01", "A02", "A03", "A04", "A05", "A06", "A07", "A08", "A09", "A10", "A11",
    "A12", "A13", "A14a", "A15", "A16", "A17", "A18", "A19", "A20", "A21", "A22",
]

# 官網 <select name="start_station"> 對應代碼（注意 14 被跳過，A14a 為 15）
STATION_POST_VALUES = {
    "A01": "1", "A02": "2", "A03": "3", "A04": "4", "A05": "5",
    "A06": "6", "A07": "7", "A08": "8", "A09": "9", "A10": "10",
    "A11": "11", "A12": "12", "A13": "13", "A14a": "15", "A15": "16",
    "A16": "17", "A17": "18", "A18": "19", "A19": "20", "A20": "21",
    "A21": "22", "A22": "23",
}

EXPRESS_STOPS = ["A01", "A03", "A08", "A12", "A13", "A18", "A21"]

STATION_ORDER = {code: idx for idx, code in enumerate(OPERATING_STATIONS)}

STATION_NAMES = {
    "A01": "台北車站", "A02": "三重", "A03": "新北產業園區", "A04": "新莊副都心",
    "A05": "泰山", "A06": "泰山貴和", "A07": "體育大學", "A08": "長庚醫院",
    "A09": "林口", "A10": "山鼻", "A11": "坑口", "A12": "機場第一航廈",
    "A13": "機場第二航廈", "A14a": "機場旅館", "A15": "大園", "A16": "橫山",
    "A17": "領航", "A18": "高鐵桃園站", "A19": "桃園體育園區",
    "A20": "興南", "A21": "環北", "A22": "老街溪",
}

DAY_TYPES = {
    "weekday": {"code": "11111000", "label": "平日"},
    "holiday": {"code": "00000111", "label": "假日"},
}

CST = dt.timezone(dt.timedelta(hours=8))
FETCH_TIMEOUT_SEC = 20
MAX_WORKERS = 4  # 對官網 PHP 保持友善並發數
FETCH_RETRIES = 2

# 連鎖配對容許停站時間上限（秒）
NORMAL_DWELL_MAX_SEC = 180     # 一般停站 0~3 分鐘
OVERTAKE_DWELL_MAX_SEC = 420   # 待避站（如 A08）最多 7 分鐘
EXTENDED_DWELL_MAX_SEC = 600   # 第二階段補接上限（10 分鐘，防長時待避造成半路斷鏈）
OVERTAKE_STATIONS = {"A03", "A08", "A12", "A13", "A18"}

# 完整性驗證與安全覆寫保護設定
REQUIRE_COMPLETE_INTERMEDIATE = True
MIN_SEG_TRAVEL_SEC = 30
MAX_SEG_TRAVEL_SEC = 1800
BOUNDARY_VERIFY_TOL_SEC = 60   # 官網 HH:MM 查詢比對容許誤差（±1 分鐘）
SHRINK_PROTECT_MIN_EXISTING = 20
SHRINK_PROTECT_RATIO = 0.5

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 "
        "Chrome/139.0.0.0 Mobile Safari/537.36"
    ),
    "Referer": TYMETRO_SEARCH_URL,
    "Content-Type": "application/x-www-form-urlencoded",
}

TW_CALENDAR_URL_TEMPLATE = (
    "https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/{year}.json"
)
TW_CALENDAR_CACHE_TTL_SEC = 7 * 86400
TW_HOLIDAY_FALLBACK = {
    "20260101", "20260215", "20260216", "20260217", "20260218", "20260219",
    "20260220", "20260227", "20260228", "20260403", "20260404", "20260405",
    "20260406", "20260501", "20260619", "20260925", "20260928", "20261009",
    "20261010", "20261025", "20261026", "20261225",
    "20270101", "20270204", "20270205", "20270206", "20270207", "20270208",
    "20270209", "20270210", "20270228", "20270301", "20270404", "20270405",
    "20270406", "20270430", "20270501", "20270609", "20270915", "20270928",
    "20271010", "20271011", "20271025", "20271224", "20271225", "20271231",
}
TW_FIXED_SOLAR_HOLIDAYS = {
    "0101", "0228", "0404", "0501", "0928", "1010", "1025", "1225",
}


# ---------------------------------------------------------------------------
# 時間、台灣行事曆與 JSON 工具
# ---------------------------------------------------------------------------

def load_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def save_json(path: Path, data: Any, compact: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if compact:
        text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    else:
        text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    path.write_text(text, encoding="utf-8")


def load_taiwan_holiday_calendar(
    year: int, state_dir: Path | None = None
) -> dict[str, dict[str, Any]] | None:
    """讀取台灣行事曆（含國定假日與補班日），優先使用本地 7 天快取。"""
    cache_path = state_dir / f"tw_calendar_{year}.json" if state_dir else None
    now_ts = dt.datetime.now(CST).timestamp()

    if cache_path and cache_path.exists():
        cached = load_json(cache_path, None)
        if (
            isinstance(cached, dict)
            and isinstance(cached.get("map"), dict)
            and now_ts - float(cached.get("fetchedAt", 0)) < TW_CALENDAR_CACHE_TTL_SEC
        ):
            return cached["map"]

    url = TW_CALENDAR_URL_TEMPLATE.format(year=year)
    req = urllib.request.Request(url, headers={"User-Agent": HEADERS["User-Agent"]})
    try:
        with urllib.request.urlopen(req, timeout=FETCH_TIMEOUT_SEC) as resp:
            arr = json.loads(resp.read().decode("utf-8"))
        if isinstance(arr, list):
            cal_map: dict[str, dict[str, Any]] = {}
            for item in arr:
                if isinstance(item, dict) and item.get("date"):
                    cal_map[str(item["date"])] = {
                        "isHoliday": bool(item.get("isHoliday")),
                        "desc": str(item.get("description") or "").strip(),
                    }
            if cache_path:
                save_json(
                    cache_path,
                    {"fetchedAt": now_ts, "map": cal_map},
                    compact=True,
                )
            return cal_map
    except Exception as e:
        print(f"[WARN] load Taiwan calendar {year} failed: {e}", file=sys.stderr)

    if cache_path and cache_path.exists():
        cached = load_json(cache_path, None)
        if isinstance(cached, dict) and isinstance(cached.get("map"), dict):
            return cached["map"]
    return None


def resolve_taiwan_day_type(
    service_date: dt.date, cal_map: dict[str, dict[str, Any]] | None
) -> tuple[str, str]:
    date_str = service_date.strftime("%Y%m%d")
    iso_day = service_date.isoweekday()

    if cal_map and date_str in cal_map:
        rec = cal_map[date_str]
        is_holiday = bool(rec.get("isHoliday"))
        desc = str(rec.get("desc") or "").strip()
        if is_holiday:
            return "holiday", desc or ("週末" if iso_day >= 6 else "國定假日")
        if iso_day >= 6:
            return "weekday", desc or "補行上班日"
        return "weekday", desc or "平日"

    mmdd = date_str[4:]
    is_fallback_holiday = (
        iso_day >= 6
        or date_str in TW_HOLIDAY_FALLBACK
        or (service_date.year >= 2025 and mmdd in TW_FIXED_SOLAR_HOLIDAYS)
    )
    if is_fallback_holiday:
        return "holiday", ("週末" if iso_day >= 6 else "國定假日(備援)")
    return "weekday", "平日"


def get_service_today(state_dir: Path) -> tuple[str, str]:
    """回傳今日營運日的 (day_type, YYYY-MM-DD)；凌晨 04:00 前歸屬前一日。"""
    now = dt.datetime.now(CST)
    service_date = now.date()
    if now.hour < 4:
        service_date -= dt.timedelta(days=1)

    cal_map = load_taiwan_holiday_calendar(service_date.year, state_dir=state_dir)
    day_type, reason = resolve_taiwan_day_type(service_date, cal_map)
    date_str = service_date.isoformat()
    print(f"[CAL] today {day_type}: {date_str} ({reason})")
    return day_type, date_str


def find_target_dates(state_dir: Path) -> dict[str, str]:
    """從今天起往後找最近的平日與假日（YYYY-MM-DD），供手動指定 --day all/weekday/holiday 時使用。"""
    today = dt.datetime.now(CST).date()
    cal_cache: dict[int, dict[str, dict[str, Any]] | None] = {}
    found: dict[str, str] = {}

    for offset in range(0, 21):
        d = today + dt.timedelta(days=offset)
        if d.year not in cal_cache:
            cal_cache[d.year] = load_taiwan_holiday_calendar(d.year, state_dir=state_dir)
        day_type, reason = resolve_taiwan_day_type(d, cal_cache[d.year])
        if day_type not in found:
            found[day_type] = d.isoformat()
            print(f"[CAL] target {day_type}: {d.isoformat()} ({reason})")
        if len(found) == 2:
            break
    return found


def parse_hhmm_to_service_sec(hhmm: str) -> int | None:
    m = re.fullmatch(r"(\d{1,2}):(\d{2})(?::(\d{2}))?", str(hhmm or "").strip())
    if not m:
        return None
    h, mi, sec = int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)
    if h < 4:
        h += 24
    return h * 3600 + mi * 60 + sec


# ---------------------------------------------------------------------------
# 官網 HTML 解析（免 BeautifulSoup）
# ---------------------------------------------------------------------------

class _CarTimeTableParser(HTMLParser):
    """解析 <div id="car_time_show"> 裡的 <table> 各列班次。"""

    def __init__(self) -> None:
        super().__init__()
        self._in_box = False
        self._box_depth = 0
        self._in_tr = False
        self._in_td = False
        self._cur_row: list[str] = []
        self._cur_cell: list[str] = []
        self.rows: list[list[str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = dict(attrs)
        if tag == "div":
            if not self._in_box and attr_map.get("id") == "car_time_show":
                self._in_box = True
                self._box_depth = 1
                return
            if self._in_box:
                self._box_depth += 1
        if not self._in_box:
            return
        if tag == "tr":
            self._in_tr = True
            self._cur_row = []
        elif tag == "td" and self._in_tr:
            self._in_td = True
            self._cur_cell = []

    def handle_endtag(self, tag: str) -> None:
        if not self._in_box:
            return
        if tag == "div":
            self._box_depth -= 1
            if self._box_depth <= 0:
                self._in_box = False
        elif tag == "td" and self._in_td:
            self._in_td = False
            self._cur_row.append("".join(self._cur_cell).strip())
        elif tag == "tr" and self._in_tr:
            self._in_tr = False
            if len(self._cur_row) >= 4:
                self.rows.append(self._cur_row[:4])

    def handle_data(self, data: str) -> None:
        if self._in_td:
            self._cur_cell.append(data)


def fetch_segment_timetable(
    start_code: str,
    end_code: str,
    date_str: str,
    retries: int = FETCH_RETRIES,
    timeout: int = FETCH_TIMEOUT_SEC,
) -> list[dict[str, Any]]:
    payload = urllib.parse.urlencode(
        {
            "type": "0",
            "type2": "0",
            "advanced-status": "visible",
            "start_station": STATION_POST_VALUES[start_code],
            "end_station": STATION_POST_VALUES[end_code],
            "godate": date_str,
            "gotime": "",
        }
    ).encode("utf-8")

    last_err: Exception | None = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(TYMETRO_SEARCH_URL, data=payload, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                html = resp.read().decode("utf-8", errors="replace")
            parser = _CarTimeTableParser()
            parser.feed(html)

            results: list[dict[str, Any]] = []
            for car_type, dep_str, arr_str, dur_str in parser.rows:
                dep_sec = parse_hhmm_to_service_sec(dep_str)
                arr_sec = parse_hhmm_to_service_sec(arr_str)
                if dep_sec is None or arr_sec is None:
                    continue
                if arr_sec < dep_sec:
                    arr_sec += 86400
                raw_car_type = "EXP" if "直達" in car_type else "COM"
                results.append(
                    {
                        "carTypeText": car_type,
                        "rawCarType": raw_car_type,
                        "dep": dep_str,
                        "arr": arr_str,
                        "depSec": dep_sec,
                        "arrSec": arr_sec,
                        "dur": dur_str,
                    }
                )
            return results
        except Exception as e:
            last_err = e
            if attempt < retries:
                time.sleep(0.8 * (attempt + 1))

    raise RuntimeError(f"fetch {start_code}->{end_code} ({date_str}) failed: {last_err}")


def fetch_all_segments_for_date(
    date_str: str,
) -> tuple[dict[tuple[str, str], list[dict[str, Any]]], list[tuple[str, str]]]:
    """一次抓完某日雙向所有普通車相鄰段與直達車相鄰段（失敗區間自動二次重試）。"""
    pairs_set: set[tuple[str, str]] = set()
    for i in range(len(OPERATING_STATIONS) - 1):
        a, b = OPERATING_STATIONS[i], OPERATING_STATIONS[i + 1]
        pairs_set.add((a, b))
        pairs_set.add((b, a))
    for i in range(len(EXPRESS_STOPS) - 1):
        a, b = EXPRESS_STOPS[i], EXPRESS_STOPS[i + 1]
        pairs_set.add((a, b))
        pairs_set.add((b, a))

    pairs = sorted(pairs_set, key=lambda p: (STATION_ORDER[p[0]], STATION_ORDER[p[1]]))
    seg_data: dict[tuple[str, str], list[dict[str, Any]]] = {}
    first_failed: list[tuple[str, str]] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        fut_map = {
            ex.submit(fetch_segment_timetable, s, e, date_str): (s, e)
            for s, e in pairs
        }
        for fut, pair in fut_map.items():
            try:
                seg_data[pair] = fut.result()
            except Exception as e:
                print(f"[WARN] {e}", file=sys.stderr)
                first_failed.append(pair)

    # 針對首輪失敗區間進行單線程退避重試，避免偶發超時造成全線斷鏈
    still_failed: list[tuple[str, str]] = []
    if first_failed:
        print(
            f"[RETRY] retrying {len(first_failed)} failed segments sequentially...",
            file=sys.stderr,
        )
        for s, e in first_failed:
            time.sleep(1.0)
            try:
                seg_data[(s, e)] = fetch_segment_timetable(
                    s, e, date_str, retries=2, timeout=FETCH_TIMEOUT_SEC + 10
                )
            except Exception as err:
                print(f"[WARN] retry failed: {err}", file=sys.stderr)
                still_failed.append((s, e))

    return seg_data, still_failed


# ---------------------------------------------------------------------------
# 區間兩階段連鎖配對 + 官網邊界反查（區分特殊區間車與斷鏈殘缺班次）
# ---------------------------------------------------------------------------

def _get_service_sequence(dir_num: int, raw_car_type: str) -> list[str]:
    base = EXPRESS_STOPS if raw_car_type == "EXP" else OPERATING_STATIONS
    return list(reversed(base)) if dir_num == 1 else list(base)


def chain_service_trips(
    station_seq: list[str],
    dir_num: int,
    raw_car_type: str,
    seg_data: dict[tuple[str, str], list[dict[str, Any]]],
) -> list[dict[str, Any]]:
    """依站序把各相鄰區間 (u -> v) 串接成完整車次（含第二階段長停站補接）。"""
    active_by_station: dict[str, list[dict[str, Any]]] = {}
    all_trips: list[dict[str, Any]] = []

    # 第一階段：依標準停站／待避時間窗逐站連鎖
    for i in range(len(station_seq) - 1):
        u, v = station_seq[i], station_seq[i + 1]
        rows = [
            r for r in seg_data.get((u, v), [])
            if r["rawCarType"] == raw_car_type
        ]
        rows.sort(key=lambda r: (r["depSec"], r["arrSec"]))
        deduped: list[dict[str, Any]] = []
        seen_pair: set[tuple[int, int]] = set()
        for r in rows:
            k = (r["depSec"], r["arrSec"])
            if k not in seen_pair:
                seen_pair.add(k)
                deduped.append(r)

        candidates = active_by_station.get(u, [])
        used_cand_idx: set[int] = set()
        max_dwell = (
            OVERTAKE_DWELL_MAX_SEC
            if (raw_car_type == "COM" and u in OVERTAKE_STATIONS)
            else NORMAL_DWELL_MAX_SEC
        )

        for r in deduped:
            dep_sec = r["depSec"]
            arr_sec = r["arrSec"]

            best_idx: int | None = None
            best_dwell: int | None = None
            for idx, trip in enumerate(candidates):
                if idx in used_cand_idx:
                    continue
                dwell = dep_sec - trip["lastArrSec"]
                if 0 <= dwell <= max_dwell:
                    if best_dwell is None or dwell < best_dwell:
                        best_dwell = dwell
                        best_idx = idx

            if best_idx is not None:
                used_cand_idx.add(best_idx)
                trip = candidates[best_idx]
                # 中途站改寫為發車時間（與原 PIDS EventType=D 慣例一致），終點站寫抵達時間
                trip["stops"][u] = dep_sec
                trip["stops"][v] = arr_sec
                trip["endStationId"] = v
                trip["lastArrSec"] = arr_sec
                active_by_station.setdefault(v, []).append(trip)
            else:
                new_trip = {
                    "dir": dir_num,
                    "rawCarType": raw_car_type,
                    "startStationId": u,
                    "endStationId": v,
                    "stops": {u: dep_sec, v: arr_sec},
                    "firstDepSec": dep_sec,
                    "lastArrSec": arr_sec,
                }
                all_trips.append(new_trip)
                active_by_station.setdefault(v, []).append(new_trip)

    # 第二階段：若同站同時存在「未續接的終止片段」與「中途新起片段」，放寬至 EXTENDED_DWELL_MAX_SEC 補接
    stitched_away: set[int] = set()
    for st in station_seq[1:-1]:
        ending_idxs = [
            idx for idx, t in enumerate(all_trips)
            if idx not in stitched_away and t["endStationId"] == st
        ]
        starting_idxs = [
            idx for idx, t in enumerate(all_trips)
            if idx not in stitched_away and t["startStationId"] == st
        ]
        if not ending_idxs or not starting_idxs:
            continue

        starting_idxs.sort(key=lambda idx: all_trips[idx]["firstDepSec"])
        used_end: set[int] = set()
        for s_idx in starting_idxs:
            tail_trip = all_trips[s_idx]
            dep_sec = tail_trip["firstDepSec"]
            best_e_idx: int | None = None
            best_dwell: int | None = None
            for e_idx in ending_idxs:
                if e_idx in used_end or e_idx in stitched_away:
                    continue
                head_trip = all_trips[e_idx]
                dwell = dep_sec - head_trip["lastArrSec"]
                if 0 <= dwell <= EXTENDED_DWELL_MAX_SEC:
                    if best_dwell is None or dwell < best_dwell:
                        best_dwell = dwell
                        best_e_idx = e_idx
            if best_e_idx is not None:
                used_end.add(best_e_idx)
                head_trip = all_trips[best_e_idx]
                head_trip["stops"].update(tail_trip["stops"])
                head_trip["endStationId"] = tail_trip["endStationId"]
                head_trip["lastArrSec"] = tail_trip["lastArrSec"]
                stitched_away.add(s_idx)

    return [t for idx, t in enumerate(all_trips) if idx not in stitched_away]


def verify_trip_boundaries(
    trips: list[dict[str, Any]],
    station_seq: list[str],
    raw_car_type: str,
    date_str: str,
    failed_pairs: set[tuple[str, str]],
    probe_cache: dict[tuple[str, str], list[dict[str, Any]] | None],
) -> tuple[int, dict[str, int]]:
    """
    針對非端點起訖的班次向官網反查前後一站：
    - 若起站非端點：查 (prev_st -> last_st)，若有同車種班次在 last_arr_sec 抵達，代表實為「斷頭殘缺班次」；
      若無，則確認為「合法特殊區間車（自該站始發）」。
    - 若終站非端點：查 (first_st -> next_st)，若有同車種班次在 first_dep_sec 發車，代表實為「斷尾殘缺班次」；
      若無，則確認為「合法特殊區間車（於該站終止）」。
    """
    seq_idx = {st: i for i, st in enumerate(station_seq)}
    verified_count = 0
    reject_reasons: dict[str, int] = {}

    def _probe(u: str, v: str) -> list[dict[str, Any]] | None:
        key = (u, v)
        if key not in probe_cache:
            try:
                probe_cache[key] = fetch_segment_timetable(u, v, date_str)
            except Exception as e:
                print(f"[WARN] boundary probe {u}->{v} failed: {e}", file=sys.stderr)
                probe_cache[key] = None
        return probe_cache[key]

    for trip in trips:
        first_st = trip["startStationId"]
        last_st = trip["endStationId"]
        first_dep = int(trip["firstDepSec"])
        last_arr = int(trip["lastArrSec"])

        head_ok = True
        tail_ok = True
        reasons: list[str] = []

        # 1. 檢查頭端（是否為合法始發站）
        f_i = seq_idx.get(first_st)
        if f_i is None:
            head_ok = False
            reasons.append("unknown_start_station")
        elif f_i > 0:
            prev_st = station_seq[f_i - 1]
            if (prev_st, first_st) in failed_pairs:
                head_ok = False
                reasons.append("head_prev_segment_failed")
            else:
                rows = _probe(prev_st, last_st)
                if rows is None:
                    head_ok = False
                    reasons.append("head_verify_fetch_failed")
                else:
                    has_earlier_origin = any(
                        r["rawCarType"] == raw_car_type
                        and r["depSec"] < first_dep
                        and abs(r["arrSec"] - last_arr) <= BOUNDARY_VERIFY_TOL_SEC
                        for r in rows
                    )
                    if has_earlier_origin:
                        head_ok = False
                        reasons.append("truncated_head_confirmed")

        # 2. 檢查尾端（是否為合法終點站）
        l_i = seq_idx.get(last_st)
        if l_i is None:
            tail_ok = False
            reasons.append("unknown_end_station")
        elif l_i < len(station_seq) - 1:
            next_st = station_seq[l_i + 1]
            if (last_st, next_st) in failed_pairs:
                tail_ok = False
                reasons.append("tail_next_segment_failed")
            else:
                rows = _probe(first_st, next_st)
                if rows is None:
                    tail_ok = False
                    reasons.append("tail_verify_fetch_failed")
                else:
                    has_later_dest = any(
                        r["rawCarType"] == raw_car_type
                        and r["arrSec"] > last_arr
                        and abs(r["depSec"] - first_dep) <= BOUNDARY_VERIFY_TOL_SEC
                        for r in rows
                    )
                    if has_later_dest:
                        tail_ok = False
                        reasons.append("truncated_tail_confirmed")

        is_ok = head_ok and tail_ok
        trip["verifiedComplete"] = is_ok
        if is_ok:
            verified_count += 1
        else:
            reason_str = "+".join(reasons)
            trip["verifyReason"] = reason_str
            reject_reasons[reason_str] = reject_reasons.get(reason_str, 0) + 1

    return verified_count, reject_reasons


def build_raw_trips_from_segments(
    seg_data: dict[tuple[str, str], list[dict[str, Any]]],
    date_str: str,
    failed_pairs: set[tuple[str, str]],
) -> tuple[dict[str, dict[str, Any]], dict[str, int]]:
    trips_map: dict[str, dict[str, Any]] = {}
    probe_cache: dict[tuple[str, str], list[dict[str, Any]] | None] = {}
    total_rejected: dict[str, int] = {}

    combos = [
        (0, "DOWN", "COM", OPERATING_STATIONS),
        (1, "UP", "COM", list(reversed(OPERATING_STATIONS))),
        (0, "DOWN", "EXP", EXPRESS_STOPS),
        (1, "UP", "EXP", list(reversed(EXPRESS_STOPS))),
    ]
    for dir_num, dir_str, car_type, seq in combos:
        trips = chain_service_trips(seq, dir_num, car_type, seg_data)
        verified_cnt, rej = verify_trip_boundaries(
            trips, seq, car_type, date_str, failed_pairs, probe_cache
        )
        for reason, cnt in rej.items():
            total_rejected[reason] = total_rejected.get(reason, 0) + cnt

        # 僅保留通過頭尾完整性驗證的班次（含合法特殊區間車）
        valid_trips = [t for t in trips if t.get("verifiedComplete")]
        valid_trips.sort(key=lambda t: min(t["stops"].values()))
        for idx, trip in enumerate(valid_trips, start=1):
            trip.pop("firstDepSec", None)
            trip.pop("lastArrSec", None)
            tk = f"{dir_str}:{car_type}:{idx:03d}"
            trips_map[tk] = trip

        rej_msg = f", rejected={len(trips) - verified_cnt} {rej}" if rej else ""
        print(f"  [CHAIN] {dir_str:4s} {car_type}: {len(valid_trips)} verified trips{rej_msg}")

    return trips_map, total_rejected


# ---------------------------------------------------------------------------
# 班次完整性驗證（build 階段最後一道防線）
# ---------------------------------------------------------------------------

def validate_trip_integrity(
    trip: dict[str, Any],
) -> tuple[list[tuple[str, int]] | None, str | None]:
    """
    嚴格驗證單一班次是否頭尾整齊、無中間漏站與時間異常。
    合法特殊區間車（如 A01->A13、A08->A18 等）只要頭尾與中間站完整皆會通過。
    """
    if trip.get("verifiedComplete") is False:
        return None, str(trip.get("verifyReason") or "unverified_boundary")

    dir_num = int(trip.get("dir", 0))
    raw_car_type = str(trip.get("rawCarType") or "COM")
    start_id = str(trip.get("startStationId") or "")
    end_id = str(trip.get("endStationId") or "")

    if start_id not in STATION_ORDER or end_id not in STATION_ORDER:
        return None, "missing_start_or_end"

    start_ord = STATION_ORDER[start_id]
    end_ord = STATION_ORDER[end_id]
    if dir_num == 0 and start_ord >= end_ord:
        return None, "invalid_down_order"
    if dir_num == 1 and start_ord <= end_ord:
        return None, "invalid_up_order"

    stops_map: dict[str, Any] = trip.get("stops") or {}
    valid_items = [
        (st, int(sec))
        for st, sec in stops_map.items()
        if st in STATION_ORDER
    ]
    if len(valid_items) < 2:
        return None, "too_few_stops"

    valid_items.sort(
        key=lambda x: STATION_ORDER[x[0]],
        reverse=(dir_num == 1),
    )

    # 1. 頭尾必須嚴格對齊起訖站，且不得有超出起訖區間外的站點
    if valid_items[0][0] != start_id:
        return None, "head_mismatch"
    if valid_items[-1][0] != end_id:
        return None, "tail_mismatch"

    lo, hi = min(start_ord, end_ord), max(start_ord, end_ord)
    for st, _ in valid_items:
        o = STATION_ORDER[st]
        if not (lo <= o <= hi):
            return None, "stop_outside_range"

    # 2. 中間站無殘缺檢查
    if REQUIRE_COMPLETE_INTERMEDIATE:
        present = {st for st, _ in valid_items}
        if raw_car_type == "EXP":
            expected_core = [
                st for st in EXPRESS_STOPS
                if lo <= STATION_ORDER[st] <= hi
            ]
            if any(st not in present for st in expected_core):
                return None, "missing_mid_exp"
        else:
            expected_all = OPERATING_STATIONS[lo : hi + 1]
            if any(st not in present for st in expected_all):
                return None, "missing_mid_com"

    # 3. 時間遞增與合理站間行駛時間檢查
    for i in range(1, len(valid_items)):
        diff_sec = valid_items[i][1] - valid_items[i - 1][1]
        if diff_sec < 0:
            return None, "time_regression"
        if diff_sec < MIN_SEG_TRAVEL_SEC or diff_sec > MAX_SEG_TRAVEL_SEC:
            return None, "abnormal_segment_time"

    # 4. 若是舊版 raw（缺少 verifiedComplete 欄位），非端點班次視為未驗證不放行
    if trip.get("verifiedComplete") is None:
        seq = _get_service_sequence(dir_num, raw_car_type)
        if start_id != seq[0] or end_id != seq[-1]:
            return None, "legacy_unverified_short_turn"

    return valid_items, None


# ---------------------------------------------------------------------------
# 解碼既有 aligned/<dayCode>.json 供巡檢比對與安全保留
# ---------------------------------------------------------------------------

def load_existing_station_schedules(
    aligned_dir: Path, day_code: str
) -> dict[tuple[int, str], list[int]]:
    seg_path = aligned_dir / "segments.json"
    day_path = aligned_dir / f"{day_code}.json"
    if not seg_path.exists() or not day_path.exists():
        return {}

    seg_json = load_json(seg_path, {})
    day_json = load_json(day_path, {})
    paths = seg_json.get("paths") or []
    trips = day_json.get("trips") or []

    by_dir_station: dict[tuple[int, str], list[int]] = {}
    for row in trips:
        if not isinstance(row, list) or len(row) < 6:
            continue
        dir_num, path_idx, start_min, deltas, _end_arr, _dest = row[:6]
        if not (0 <= path_idx < len(paths)):
            continue
        path = paths[path_idx]
        t = int(start_min) * 60
        by_dir_station.setdefault((dir_num, path[0]), []).append(t)
        for i in range(len(path) - 1):
            step = int(deltas[i]) if isinstance(deltas, str) else int(deltas[i])
            t += step * 60
            by_dir_station.setdefault((dir_num, path[i + 1]), []).append(t)
    return by_dir_station


# ---------------------------------------------------------------------------
# 建立 aligned/TYMC_A/ 與更新 aligned/manifest.json（格式與原版完全一致）
# ---------------------------------------------------------------------------

def build_aligned_outputs(root_dir: Path, allow_shrink: bool = False) -> None:
    state_dir = root_dir / "state"
    aligned_root = root_dir / "aligned"
    line_dir = aligned_root / "TYMC_A"
    line_dir.mkdir(parents=True, exist_ok=True)

    existing_seg_json = load_json(line_dir / "segments.json", {})
    existing_paths: list[list[str]] = existing_seg_json.get("paths") or []
    existing_segments_map: dict[str, Any] = existing_seg_json.get("segments") or {}

    paths_list: list[list[str]] = []
    path_to_idx: dict[tuple[str, ...], int] = {}
    segment_samples: dict[str, list[int]] = {}
    available_days: list[dict[str, str]] = []

    def _register_path(station_seq: tuple[str, ...]) -> int:
        if station_seq not in path_to_idx:
            path_to_idx[station_seq] = len(paths_list)
            paths_list.append(list(station_seq))
        return path_to_idx[station_seq]

    for day_type, meta in DAY_TYPES.items():
        day_code = meta["code"]
        raw_path = state_dir / f"tymetro_raw_{day_code}.json"
        day_path = line_dir / f"{day_code}.json"
        raw_data = load_json(raw_path, None)

        existing_day_json = load_json(day_path, None)
        existing_trips = (
            existing_day_json.get("trips")
            if isinstance(existing_day_json, dict) and isinstance(existing_day_json.get("trips"), list)
            else []
        )

        encoded_trips: list[list[Any]] = []
        skipped_reasons: dict[str, int] = {}
        day_seg_samples: dict[str, list[int]] = {}

        if raw_data and raw_data.get("trips"):
            for trip in raw_data["trips"].values():
                cleaned, err = validate_trip_integrity(trip)
                if cleaned is None:
                    skipped_reasons[err or "invalid"] = skipped_reasons.get(err or "invalid", 0) + 1
                    continue

                station_seq = tuple(st for st, _ in cleaned)
                path_idx = _register_path(station_seq)

                for i in range(len(cleaned) - 1):
                    st_a, sec_a = cleaned[i]
                    st_b, sec_b = cleaned[i + 1]
                    diff_sec = sec_b - sec_a
                    if 30 <= diff_sec <= 1200:
                        day_seg_samples.setdefault(f"{st_a}->{st_b}", []).append(diff_sec)

                start_min = round(cleaned[0][1] / 60)
                step_mins: list[int] = []
                prev_min = start_min
                for _, sec in cleaned[1:]:
                    cur_min = max(prev_min, round(sec / 60))
                    step_mins.append(cur_min - prev_min)
                    prev_min = cur_min

                deltas: str | list[int] = (
                    "".join(str(m) for m in step_mins)
                    if all(0 <= m <= 9 for m in step_mins)
                    else step_mins
                )
                dest = trip.get("endStationId") or cleaned[-1][0]
                end_arrival = cleaned[-1][1] if cleaned[-1][0] == dest else None

                encoded_trips.append([int(trip.get("dir", 0)), path_idx, start_min, deltas, end_arrival, dest])

        # 安全覆寫保護：若新版有效班次為 0 或較既有正式表驟降超過 50%，保留既有正式表並重編 path_idx
        should_keep_existing = False
        if existing_trips and not allow_shrink:
            if len(encoded_trips) == 0:
                should_keep_existing = True
            elif (
                len(existing_trips) >= SHRINK_PROTECT_MIN_EXISTING
                and len(encoded_trips) < int(len(existing_trips) * SHRINK_PROTECT_RATIO)
            ):
                should_keep_existing = True

        if should_keep_existing:
            reindexed_trips: list[list[Any]] = []
            for row in existing_trips:
                if not isinstance(row, list) or len(row) < 6:
                    continue
                old_pidx = row[1]
                if not (0 <= old_pidx < len(existing_paths)):
                    continue
                new_pidx = _register_path(tuple(existing_paths[old_pidx]))
                new_row = list(row)
                new_row[1] = new_pidx
                reindexed_trips.append(new_row)

            if reindexed_trips:
                day_payload = {
                    "dayKey": f"{day_code}:{meta['label']}",
                    "trips": reindexed_trips,
                }
                save_json(day_path, day_payload, compact=True)
                available_days.append({"code": day_code, "label": meta["label"]})
                print(
                    f"[BUILD] {day_code}.json: kept existing {len(reindexed_trips)} trips "
                    f"(protected from shrink: new={len(encoded_trips)}, skipped={skipped_reasons})",
                    file=sys.stderr,
                )
                continue

        if not encoded_trips:
            if skipped_reasons:
                print(f"[BUILD] {day_code}.json: 0 valid trips (skipped={skipped_reasons})")
            continue

        for k, vals in day_seg_samples.items():
            segment_samples.setdefault(k, []).extend(vals)

        encoded_trips.sort(key=lambda r: (r[0], r[2], r[1]))
        day_payload = {
            "dayKey": f"{day_code}:{meta['label']}",
            "trips": encoded_trips,
        }
        save_json(day_path, day_payload, compact=True)
        available_days.append({"code": day_code, "label": meta["label"]})
        skip_msg = f", skipped={skipped_reasons}" if skipped_reasons else ""
        print(f"[BUILD] {day_code}.json: {len(encoded_trips)} trips{skip_msg}")

    if not available_days:
        print("[BUILD] No trips available yet; skipping segments.json & manifest.json")
        return

    segments_obj = dict(existing_segments_map)
    for key, vals in sorted(segment_samples.items()):
        segments_obj[key] = {"cycle": int(round(statistics.median(vals)))}

    seg_payload = {
        "lineKey": "TYMC_A",
        "stations": STATION_NAMES,
        "paths": paths_list,
        "segments": dict(sorted(segments_obj.items())),
    }
    save_json(line_dir / "segments.json", seg_payload, compact=True)
    print(f"[BUILD] segments.json: {len(paths_list)} paths, {len(segments_obj)} segments")

    manifest_path = aligned_root / "manifest.json"
    manifest = load_json(manifest_path, {"lines": {}})
    if not isinstance(manifest.get("lines"), dict):
        manifest["lines"] = {}
    manifest["lines"]["TYMC_A"] = {
        "name": "桃園機場捷運",
        "days": available_days,
    }
    save_json(manifest_path, manifest, compact=False)
    print(f"[BUILD] updated {manifest_path}")


# ---------------------------------------------------------------------------
# 模式一：patrol（僅輕量抽查今日營運日，若有異動自動觸發 collect）
# ---------------------------------------------------------------------------

def cmd_patrol(root_dir: Path) -> None:
    state_dir = root_dir / "state"
    aligned_dir = root_dir / "aligned" / "TYMC_A"
    state_path = state_dir / "tymetro_harvest_state.json"
    now = dt.datetime.now(CST)

    day_type, date_str = get_service_today(state_dir)
    target_dates = {day_type: date_str}
    need_sync: list[str] = []

    for dt_key, d_str in target_dates.items():
        day_code = DAY_TYPES[dt_key]["code"]
        existing = load_existing_station_schedules(aligned_dir, day_code)
        if not existing:
            print(f"[PATROL] {dt_key} ({day_code}) missing -> sync required")
            need_sync.append(dt_key)
            continue

        # 僅抽查 A01->A02（普通車）與 A01->A03（直達車）的 A01 發車時刻集合
        com_rows = [
            r["depSec"]
            for r in fetch_segment_timetable("A01", "A02", d_str)
            if r["rawCarType"] == "COM"
        ]
        exp_rows = [
            r["depSec"]
            for r in fetch_segment_timetable("A01", "A03", d_str)
            if r["rawCarType"] == "EXP"
        ]
        live_deps = sorted(set(com_rows + exp_rows))
        saved_deps = sorted(set(existing.get((0, "A01"), [])))

        if live_deps != saved_deps:
            print(
                f"[PATROL] {dt_key} ({d_str}) changed: "
                f"live={len(live_deps)} vs saved={len(saved_deps)} -> sync required"
            )
            need_sync.append(dt_key)
        else:
            print(f"[PATROL] {dt_key} ({d_str}) unchanged ({len(live_deps)} A01 deps)")

    state = load_json(state_path, {})
    state["lastPatrolAt"] = now.isoformat()
    state["mode"] = "timetable-search"
    save_json(state_path, state)

    if need_sync:
        cmd_collect(root_dir, target_day_types=need_sync)


# ---------------------------------------------------------------------------
# 模式二：collect（預設僅抓取今日營運日，並重建 aligned）
# ---------------------------------------------------------------------------

def cmd_collect(
    root_dir: Path,
    force: bool = False,
    target_day_types: list[str] | None = None,
    allow_shrink: bool = False,
) -> None:
    state_dir = root_dir / "state"
    state_path = state_dir / "tymetro_harvest_state.json"
    now = dt.datetime.now(CST)

    today_type, today_date = get_service_today(state_dir)
    if target_day_types:
        if len(target_day_types) == 1 and target_day_types[0] == today_type:
            target_dates = {today_type: today_date}
        else:
            target_dates = find_target_dates(state_dir)
        selected = target_day_types
    else:
        target_dates = {today_type: today_date}
        selected = [today_type]

    synced_dates: dict[str, str] = {}
    for day_type in selected:
        if day_type not in target_dates:
            continue
        date_str = target_dates[day_type]
        day_code = DAY_TYPES[day_type]["code"]

        print(f"[COLLECT] fetching {day_type} ({day_code}) using date={date_str} ...")
        seg_data, failed_pairs = fetch_all_segments_for_date(date_str)
        failed_strs = [f"{a}->{b}" for a, b in failed_pairs]
        if failed_strs:
            print(
                f"[WARN] {day_type} had {len(failed_strs)} failed segments after retry: {failed_strs}",
                file=sys.stderr,
            )

        trips_map, rejected_summary = build_raw_trips_from_segments(
            seg_data, date_str, set(failed_pairs)
        )

        raw_path = state_dir / f"tymetro_raw_{day_code}.json"
        existing_raw = load_json(raw_path, None)
        existing_cnt = (
            len(existing_raw.get("trips") or {})
            if isinstance(existing_raw, dict)
            else 0
        )

        # 若有區間抓取失敗且導致有效班次數大幅縮減，保留既有完整 raw 不覆寫
        if (
            not allow_shrink
            and existing_cnt >= SHRINK_PROTECT_MIN_EXISTING
            and (
                len(trips_map) == 0
                or (failed_pairs and len(trips_map) < int(existing_cnt * 0.85))
                or len(trips_map) < int(existing_cnt * SHRINK_PROTECT_RATIO)
            )
        ):
            print(
                f"[WARN] keeping existing tymetro_raw_{day_code}.json "
                f"(existing={existing_cnt}, new={len(trips_map)}, failed={len(failed_strs)})",
                file=sys.stderr,
            )
            continue

        raw_payload = {
            "serviceDate": date_str,
            "dayCode": day_code,
            "source": "timetable-search.php",
            "updatedAt": now.isoformat(),
            "failedSegments": failed_strs,
            "rejectedSummary": rejected_summary,
            "trips": trips_map,
        }
        save_json(raw_path, raw_payload, compact=True)
        synced_dates[day_type] = date_str
        print(
            f"[COLLECT] saved tymetro_raw_{day_code}.json "
            f"(verified_trips={len(trips_map)}, failed={len(failed_strs)})"
        )

    state = load_json(state_path, {})
    state["lastCollectAt"] = now.isoformat()
    last_dates = state.get("lastDates") if isinstance(state.get("lastDates"), dict) else {}
    last_dates.update(synced_dates)
    state["lastDates"] = last_dates
    state["mode"] = "timetable-search"
    save_json(state_path, state)

    build_aligned_outputs(root_dir, allow_shrink=allow_shrink)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Taoyuan Metro (TYMC_A) timetable auto-sync via timetable-search.php"
    )
    parser.add_argument("command", choices=["patrol", "collect", "build"])
    parser.add_argument("--root", default=".", help="Repository root directory")
    parser.add_argument(
        "--day",
        choices=["today", "all", "weekday", "holiday"],
        default="today",
        help="Target day type for collect (default: today)",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Kept for workflow compatibility",
    )
    parser.add_argument(
        "--allow-shrink",
        action="store_true",
        help="Allow overwriting existing timetable even if trip count drops significantly",
    )
    args = parser.parse_args()

    root_dir = Path(args.root).resolve()
    if args.command == "patrol":
        cmd_patrol(root_dir)
    elif args.command == "collect":
        if args.day == "today":
            days = None
        elif args.day == "all":
            days = list(DAY_TYPES.keys())
        else:
            days = [args.day]
        cmd_collect(
            root_dir,
            force=args.force,
            target_day_types=days,
            allow_shrink=args.allow_shrink,
        )
    elif args.command == "build":
        build_aligned_outputs(root_dir, allow_shrink=args.allow_shrink)


if __name__ == "__main__":
    main()
