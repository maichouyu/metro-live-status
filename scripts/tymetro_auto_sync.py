#!/usr/bin/env python3
"""
桃園機場捷運 (TYMC_A) 自動化時刻表巡檢與採集腳本（常態採集版）

資料來源：
  https://www.tymetro.com.tw/tymetro-new/tw/_pages/travel-guide/PIDS_cache.php?station=A01

運作模式：
  1. patrol  : 輕量巡檢（僅抓 A01 / A13 / A22 三站），比對表定 ScheduleTime 與現有
               aligned/TYMC_A/<dayCode>.json，記錄巡檢狀態與不符日期。
  2. collect : 由排程每 15 分鐘呼叫。每次都會直接抓取全部 22 個營運站（不再因
               collecting=false 跳過），累計合併各班次 ScheduleTime，並即時重建
               aligned/TYMC_A/segments.json、<dayCode>.json 與 manifest.json。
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
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

TYMETRO_PIDS_BASE_URL = (
    "https://www.tymetro.com.tw/tymetro-new/tw/_pages/travel-guide/PIDS_cache.php"
)

OPERATING_STATIONS = [
    "A01", "A02", "A03", "A04", "A05", "A06", "A07", "A08", "A09", "A10", "A11",
    "A12", "A13", "A14a", "A15", "A16", "A17", "A18", "A19", "A20", "A21", "A22",
]

PATROL_STATIONS = ["A01", "A13", "A22"]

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
FETCH_TIMEOUT_SEC = 10
MAX_WORKERS = 8
PATROL_TOLERANCE_SEC = 60
PATROL_MISMATCH_THRESHOLD = 3
CONSECUTIVE_MISMATCH_DAYS_TO_TRIGGER = 2

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 "
        "Chrome/131.0.0.0 Mobile Safari/537.36"
    ),
    "Accept": "application/json, */*",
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
# 時間、國定假日與站碼工具
# ---------------------------------------------------------------------------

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
    req = urllib.request.Request(url, headers=HEADERS)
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

    # 網路失敗時，若本地有過期快取仍可退而使用
    if cache_path and cache_path.exists():
        cached = load_json(cache_path, None)
        if isinstance(cached, dict) and isinstance(cached.get("map"), dict):
            return cached["map"]
    return None


def resolve_taiwan_day_type(
    service_date: dt.date, cal_map: dict[str, dict[str, Any]] | None
) -> tuple[str, str]:
    """判定營運日應歸類為 weekday 或 holiday（含國定假日與補班日）。"""
    date_str = service_date.strftime("%Y%m%d")
    iso_day = service_date.isoweekday()  # 1=一 ... 7=日

    if cal_map and date_str in cal_map:
        rec = cal_map[date_str]
        is_holiday = bool(rec.get("isHoliday"))
        desc = str(rec.get("desc") or "").strip()
        if is_holiday:
            return "holiday", desc or ("週末" if iso_day >= 6 else "國定假日")
        if iso_day >= 6:
            return "weekday", desc or "補行上班日"
        return "weekday", desc or "平日"

    # 離線備援：週末 + 內建國定假日清單 + 2025 起固定國定假日
    mmdd = date_str[4:]
    is_fallback_holiday = (
        iso_day >= 6
        or date_str in TW_HOLIDAY_FALLBACK
        or (service_date.year >= 2025 and mmdd in TW_FIXED_SOLAR_HOLIDAYS)
    )
    if is_fallback_holiday:
        return "holiday", ("週末" if iso_day >= 6 else "國定假日(備援)")
    return "weekday", "平日"


def get_service_now(
    state_dir: Path | None = None,
) -> tuple[dt.datetime, str, str, int]:
    """回傳 (台灣時間, 營運日 YYYY-MM-DD, weekday|holiday, 營運日秒數)。"""
    now = dt.datetime.now(CST)
    h = now.hour
    service_date = now.date()
    if h < 4:
        service_date -= dt.timedelta(days=1)
        h += 24
    cal_map = load_taiwan_holiday_calendar(service_date.year, state_dir=state_dir)
    day_type, reason = resolve_taiwan_day_type(service_date, cal_map)
    print(f"[CAL] {service_date.isoformat()} -> {day_type} ({reason})")
    sec_of_day = h * 3600 + now.minute * 60 + now.second
    return now, service_date.isoformat(), day_type, sec_of_day


def normalize_station_code(raw: Any) -> str:
    s = str(raw or "").strip()
    if not s:
        return ""
    if re.fullmatch(r"A14a", s, flags=re.IGNORECASE):
        return "A14a"
    m = re.fullmatch(r"A(\d+)", s, flags=re.IGNORECASE)
    if m:
        return f"A{int(m.group(1)):02d}"
    return s.upper()


def normalize_train_id(raw: Any) -> str:
    s = str(raw or "").strip().upper()
    if not s:
        return ""
    return str(int(s)) if s.isdigit() else s


def parse_hhmmss_to_service_sec(hhmmss: str) -> int | None:
    m = re.fullmatch(r"(\d{1,2}):(\d{2})(?::(\d{2}))?", str(hhmmss or "").strip())
    if not m:
        return None
    h, mi, sec = int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)
    if h < 4:
        h += 24
    return h * 3600 + mi * 60 + sec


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


# ---------------------------------------------------------------------------
# PIDS API 抓取與解析
# ---------------------------------------------------------------------------

def is_event_for_target_station(
    item: dict[str, Any],
    norm_code: str,
    stop_ids: list[str],
    start_code: str,
    end_code: str,
    event_type: str,
) -> bool:
    for key in ("Station", "StationID", "StationCode", "StopStationID", "station", "stationId"):
        raw_st = item.get(key)
        if raw_st:
            return normalize_station_code(raw_st) == norm_code

    if stop_ids and stop_ids[0] == norm_code:
        return True
    if event_type == "D" and start_code == norm_code:
        return True
    if event_type == "A" and end_code == norm_code and not stop_ids:
        return True
    return False


def fetch_station_pids(station_code: str) -> list[dict[str, Any]]:
    norm_code = normalize_station_code(station_code)
    url = f"{TYMETRO_PIDS_BASE_URL}?{urllib.parse.urlencode({'station': norm_code})}"
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=FETCH_TIMEOUT_SEC) as resp:
        raw_obj = json.loads(resp.read().decode("utf-8"))

    events_by_trip: dict[str, dict[str, Any]] = {}
    for entries in (raw_obj or {}).values():
        if not isinstance(entries, list):
            continue
        for item in entries:
            if not isinstance(item, dict):
                continue
            if str(item.get("TrainStatus") or "").strip().upper() == "OOS":
                continue

            is_express = str(item.get("TrainType") or "").strip().lower() == "express"
            event_type = str(item.get("EventType") or "").strip().upper()

            def fix_code(raw: Any) -> str:
                c = normalize_station_code(raw)
                return "A13" if (is_express and c == "A14") else c

            end_code = fix_code(item.get("EndStation"))
            start_code = fix_code(item.get("StartStation"))
            raw_stops = item.get("StopStation") if isinstance(item.get("StopStation"), list) else []
            stop_ids = list(dict.fromkeys(fix_code(s) for s in raw_stops if s))

            if not is_event_for_target_station(item, norm_code, stop_ids, start_code, end_code, event_type):
                continue

            sched_str = str(item.get("ScheduleTime") or "").strip()
            sched_sec = parse_hhmmss_to_service_sec(sched_str)
            if sched_sec is None:
                continue

            # Direction: 1 = DOWN (A01->A22, dir=0), 0/other = UP (A22->A01, dir=1)
            dir_num = 0 if int(item.get("Direction") or 0) == 1 else 1
            dir_str = "DOWN" if dir_num == 0 else "UP"

            set_trip = normalize_train_id(item.get("SetTripNum"))
            train_seq = normalize_train_id(item.get("SetNum"))
            trip_num = normalize_train_id(item.get("TripNum"))
            consist = normalize_train_id(item.get("Consist"))

            if set_trip:
                trip_key = f"{dir_str}:SET:{set_trip}"
            elif train_seq and trip_num:
                trip_key = f"{dir_str}:SEQ:{train_seq}:{trip_num}"
            elif consist:
                trip_key = f"{dir_str}:CON:{consist}:{end_code}"
            else:
                continue

            rec = {
                "tripKey": trip_key,
                "dir": dir_num,
                "direction": dir_str,
                "rawCarType": "EXP" if is_express else "COM",
                "stationId": norm_code,
                "startStationId": start_code,
                "endStationId": end_code,
                "scheduleTime": sched_str,
                "scheduleSec": sched_sec,
                "eventType": event_type,
            }

            existing = events_by_trip.get(trip_key)
            if not existing or (existing["eventType"] != "D" and event_type == "D"):
                # 優先保留發車 (D) 表定時刻，沒有則用進站 (A)
                events_by_trip[trip_key] = rec

    return list(events_by_trip.values())


def fetch_stations_batch(stations: list[str]) -> tuple[list[dict[str, Any]], list[str]]:
    all_events: list[dict[str, Any]] = []
    failed: list[str] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        fut_map = {ex.submit(fetch_station_pids, st): st for st in stations}
        for fut, st in fut_map.items():
            try:
                all_events.extend(fut.result())
            except Exception as e:
                print(f"[WARN] fetch {st} failed: {e}", file=sys.stderr)
                failed.append(st)
    return all_events, failed


# ---------------------------------------------------------------------------
# 解碼既有 aligned/<dayCode>.json 供巡檢比對
# ---------------------------------------------------------------------------

def load_existing_station_schedules(
    aligned_dir: Path, day_code: str
) -> dict[tuple[int, str], list[int]]:
    """回傳 {(dir, stationId): [表定秒數, ...]}。"""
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
# 建立 aligned/TYMC_A/ 與更新 aligned/manifest.json
# ---------------------------------------------------------------------------

def build_aligned_outputs(root_dir: Path) -> None:
    state_dir = root_dir / "state"
    aligned_root = root_dir / "aligned"
    line_dir = aligned_root / "TYMC_A"
    line_dir.mkdir(parents=True, exist_ok=True)

    paths_list: list[list[str]] = []
    path_to_idx: dict[tuple[str, ...], int] = {}
    segment_samples: dict[str, list[int]] = {}
    available_days: list[dict[str, str]] = []

    for day_type, meta in DAY_TYPES.items():
        day_code = meta["code"]
        raw_path = state_dir / f"tymetro_raw_{day_code}.json"
        raw_data = load_json(raw_path, None)
        if not raw_data or not raw_data.get("trips"):
            continue

        encoded_trips: list[list[Any]] = []
        for trip in raw_data["trips"].values():
            dir_num = int(trip.get("dir", 0))
            stops_map: dict[str, int] = trip.get("stops") or {}
            # 至少要有 2 站表定時刻才納入
            valid_items = [
                (st, int(sec))
                for st, sec in stops_map.items()
                if st in STATION_ORDER
            ]
            if len(valid_items) < 2:
                continue

            # 依行駛方向排序（dir=0: A01->A22 遞增；dir=1: A22->A01 遞減）
            valid_items.sort(
                key=lambda x: STATION_ORDER[x[0]],
                reverse=(dir_num == 1),
            )

            # 過濾時間倒退的異常點
            cleaned: list[tuple[str, int]] = []
            for st, sec in valid_items:
                if not cleaned or sec >= cleaned[-1][1]:
                    cleaned.append((st, sec))
            if len(cleaned) < 2:
                continue

            station_seq = tuple(st for st, _ in cleaned)
            if station_seq not in path_to_idx:
                path_to_idx[station_seq] = len(paths_list)
                paths_list.append(list(station_seq))
            path_idx = path_to_idx[station_seq]

            # 記錄相鄰站間秒數供 segments.json 校正
            for i in range(len(cleaned) - 1):
                st_a, sec_a = cleaned[i]
                st_b, sec_b = cleaned[i + 1]
                diff_sec = sec_b - sec_a
                if 30 <= diff_sec <= 1200:
                    segment_samples.setdefault(f"{st_a}->{st_b}", []).append(diff_sec)

            start_min = round(cleaned[0][1] / 60)
            step_mins: list[int] = []
            prev_min = start_min
            for _, sec in cleaned[1:]:
                cur_min = max(prev_min, round(sec / 60))
                step_mins.append(cur_min - prev_min)
                prev_min = cur_min

            # 若每段皆為 0~9 分鐘則壓成字串，否則保留整數陣列（decodeDayTrips 兩種都支援）
            deltas: str | list[int] = (
                "".join(str(m) for m in step_mins)
                if all(0 <= m <= 9 for m in step_mins)
                else step_mins
            )
            dest = trip.get("endStationId") or cleaned[-1][0]
            end_arrival = cleaned[-1][1] if cleaned[-1][0] == dest else None

            encoded_trips.append([dir_num, path_idx, start_min, deltas, end_arrival, dest])

        if not encoded_trips:
            continue

        encoded_trips.sort(key=lambda r: (r[0], r[2], r[1]))
        day_payload = {
            "dayKey": f"{day_code}:{meta['label']}",
            "trips": encoded_trips,
        }
        save_json(line_dir / f"{day_code}.json", day_payload, compact=True)
        available_days.append({"code": day_code, "label": meta["label"]})
        print(f"[BUILD] {day_code}.json: {len(encoded_trips)} trips")

    if not available_days:
        print("[BUILD] No trips available yet; skipping segments.json & manifest.json")
        return

    segments_obj = {
        key: {"cycle": int(round(statistics.median(vals)))}
        for key, vals in sorted(segment_samples.items())
    }
    seg_payload = {
        "lineKey": "TYMC_A",
        "stations": STATION_NAMES,
        "paths": paths_list,
        "segments": segments_obj,
    }
    save_json(line_dir / "segments.json", seg_payload, compact=True)
    print(f"[BUILD] segments.json: {len(paths_list)} paths, {len(segments_obj)} segments")

    # 更新 aligned/manifest.json（保留其他 12 條線）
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
# 模式一：patrol（輕量巡檢）
# ---------------------------------------------------------------------------

def cmd_patrol(root_dir: Path) -> None:
    now, service_date, day_type, _ = get_service_now(root_dir / "state")
    day_code = DAY_TYPES[day_type]["code"]
    state_path = root_dir / "state" / "tymetro_harvest_state.json"
    aligned_dir = root_dir / "aligned" / "TYMC_A"

    state = load_json(
        state_path,
        {
            "collecting": {"weekday": True, "holiday": True},
            "collectingDate": {"weekday": "", "holiday": ""},
            "mismatchDates": {"weekday": [], "holiday": []},
            "lastPatrolAt": "",
        },
    )
    state["lastPatrolAt"] = now.isoformat()

    existing_sched = load_existing_station_schedules(aligned_dir, day_code)
    if not existing_sched:
        print(f"[PATROL] No existing {day_code}.json -> keep collecting[{day_type}]=True")
        state["collecting"][day_type] = True
        state["collectingDate"][day_type] = service_date
        save_json(state_path, state)
        return

    events, failed = fetch_stations_batch(PATROL_STATIONS)
    if not events:
        print(f"[PATROL] No PIDS events returned (failed={failed}); skip.")
        save_json(state_path, state)
        return

    mismatches = 0
    checked = 0
    for ev in events:
        checked += 1
        candidates = existing_sched.get((ev["dir"], ev["stationId"])) or []
        if not any(abs(t - ev["scheduleSec"]) <= PATROL_TOLERANCE_SEC for t in candidates):
            mismatches += 1

    print(
        f"[PATROL] {service_date} ({day_type}/{day_code}): "
        f"checked={checked}, mismatches={mismatches}"
    )

    mdates: list[str] = state.setdefault("mismatchDates", {}).setdefault(day_type, [])
    if mismatches >= PATROL_MISMATCH_THRESHOLD:
        if service_date not in mdates:
            mdates.append(service_date)
        mdates[:] = mdates[-5:]
        if len(mdates) >= CONSECUTIVE_MISMATCH_DAYS_TO_TRIGGER:
            print(
                f"[PATROL] Schedule change confirmed ({len(mdates)} days) -> "
                f"reset raw cache and keep collecting[{day_type}]=True"
            )
            state["collecting"][day_type] = True
            state["collectingDate"][day_type] = service_date
            mdates.clear()
            raw_path = root_dir / "state" / f"tymetro_raw_{day_code}.json"
            if raw_path.exists():
                raw_path.unlink()
    else:
        mdates.clear()

    save_json(state_path, state)


# ---------------------------------------------------------------------------
# 模式二：collect（常態全線採集，每次都抓）
# ---------------------------------------------------------------------------

def cmd_collect(root_dir: Path, force: bool = False) -> None:
    now, service_date, day_type, _ = get_service_now(root_dir / "state")
    day_code = DAY_TYPES[day_type]["code"]
    state_path = root_dir / "state" / "tymetro_harvest_state.json"

    state = load_json(
        state_path,
        {
            "collecting": {"weekday": True, "holiday": True},
            "collectingDate": {"weekday": "", "holiday": ""},
            "mismatchDates": {"weekday": [], "holiday": []},
            "lastPatrolAt": "",
        },
    )

    # 無論 collecting 狀態為何，每次被呼叫都直接執行全線採集
    state.setdefault("collecting", {})[day_type] = True
    state.setdefault("collectingDate", {})[day_type] = service_date
    state["lastCollectAt"] = now.isoformat()
    save_json(state_path, state)

    raw_path = root_dir / "state" / f"tymetro_raw_{day_code}.json"
    raw_data = load_json(raw_path, {"serviceDate": service_date, "dayCode": day_code, "trips": {}})

    # 若跨到新營運日，重置暫存以重新收集當天最新班次（避免混入舊班表）
    if raw_data.get("serviceDate") != service_date:
        raw_data = {"serviceDate": service_date, "dayCode": day_code, "trips": {}}

    events, failed = fetch_stations_batch(OPERATING_STATIONS)
    trips_map: dict[str, dict[str, Any]] = raw_data.setdefault("trips", {})

    merged_count = 0
    for ev in events:
        tk = ev["tripKey"]
        rec = trips_map.get(tk)
        if not rec:
            rec = {
                "dir": ev["dir"],
                "rawCarType": ev["rawCarType"],
                "startStationId": ev["startStationId"],
                "endStationId": ev["endStationId"],
                "stops": {},
            }
            trips_map[tk] = rec
        if not rec.get("endStationId") and ev["endStationId"]:
            rec["endStationId"] = ev["endStationId"]
        rec["stops"][ev["stationId"]] = ev["scheduleSec"]
        merged_count += 1

    raw_data["updatedAt"] = now.isoformat()
    save_json(raw_path, raw_data, compact=True)
    print(
        f"[COLLECT] {service_date} ({day_type}/{day_code}): "
        f"events={merged_count}, totalTrips={len(trips_map)}, failedStations={len(failed)}"
    )

    # 即時重建 aligned 檔案
    build_aligned_outputs(root_dir)


def main() -> None:
    parser = argparse.ArgumentParser(description="Taoyuan Metro (TYMC_A) timetable auto-sync")
    parser.add_argument("command", choices=["patrol", "collect", "build"])
    parser.add_argument("--root", default=".", help="Repository root directory")
    parser.add_argument("--force", action="store_true", help="Kept for workflow compatibility (collect always runs)")
    args = parser.parse_args()

    root_dir = Path(args.root).resolve()
    if args.command == "patrol":
        cmd_patrol(root_dir)
    elif args.command == "collect":
        cmd_collect(root_dir, force=args.force)
    elif args.command == "build":
        build_aligned_outputs(root_dir)


if __name__ == "__main__":
    main()
