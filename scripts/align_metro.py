#!/usr/bin/env python3
"""
通用捷運／輕軌時刻表對齊與壓縮腳本：
- 依 manifest.json 的 sha256[:12] 驗證原始時刻表未被截斷
- 支援讀取 s2s_raw/{OP}.json（TDX 站間運行時間 v2）並自動補齊雙向區間與修正起站 StopTime=0
- 支援營運商代碼別名（如 NTDLRT / NTKLRT -> NTMC）與已知 Y 型支線拓撲修正
- 對於沒有時刻表的路線（如 TRTC_BR），會自動由 s2s_raw 產出 segments.json 並登記至 aligned/manifest.json
- 支援單向／雙向相鄰站間表（TRTC、NTMC、TMRT、KRTC），含 Y 型支線與區間車
- 若 s2s_raw 與 travel-times.json 缺少某路線或新通車站點（如 R01），自動以 stations.json 與時刻表補齊
- 若為環狀密集矩陣（如 KLRT_C），自動略過線性 BFS 縫合，不中斷整體打包
- 輸出極輕量、按日切分的 aligned/ JSON 供前端 index.html 直接讀取
"""

from __future__ import annotations

import collections
import hashlib
import json
import os
import re
from pathlib import Path
from statistics import mean, median

RAW_MANIFEST_PATH = Path("manifest.json")
TRAVEL_TIMES_PATH = Path("travel-times.json")
STATIONS_PATH = Path("stations.json")
S2S_RAW_DIR = Path("s2s_raw")
OUT_DIR = Path("aligned")

# 若 s2s_raw 檔名與 manifest.json 的營運商前綴不同，在此對應
S2S_OP_ALIAS: dict[str, str] = {
    "NTDLRT": "NTMC",
    "NTKLRT": "NTMC",
}

# 已知 Y 型支線的拓撲修正：(要移除的假邊, 要補上的真邊)
# 避免退回 stations.json 一維陣列建圖時把兩條支線端點錯接
LINE_GRAPH_FIXES: dict[str, tuple[list[tuple[str, str]], list[tuple[str, str]]]] = {
    "NTDLRT_V": ([("V11", "V28")], [("V09", "V28")]),
    "TRTC_O": ([("O21", "O50")], [("O12", "O50")]),
    "TRTC_R": ([("R22A", "R23")], [("R22", "R22A")]),
    "TRTC_G": ([("G03A", "G04")], [("G03", "G03A")]),
}


def sha256_prefix(data: bytes, length: int = 12) -> str:
    return hashlib.sha256(data).hexdigest()[:length]


def to_sec(hhmm: str) -> int:
    parts = hhmm.strip().split(":")
    h, m = int(parts[0]), int(parts[1])
    if h < 4:
        h += 24
    return (h * 60 + m) * 60


def fmt_hhmm(sec: int) -> str:
    return f"{sec // 3600:02d}:{(sec % 3600) // 60:02d}"


def load_json(path: Path, default: dict | list):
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


def load_s2s_raw(s2s_dir: Path) -> tuple[dict[str, dict[str, dict]], dict[str, str]]:
    """
    讀取 s2s_raw/{OP}.json，回傳：
    - segs[op][line_id]["u->v"] = {"run": int, "stop": int, "cycle": float, "source": "s2s_raw"}
    - meta[op] = 最新的 UpdateTime
    """
    result: dict[str, dict[str, dict]] = {}
    meta: dict[str, str] = {}
    if not s2s_dir.exists():
        return result, meta

    for fpath in sorted(s2s_dir.glob("*.json")):
        op = fpath.stem.upper()
        payload = load_json(fpath, [])
        if not isinstance(payload, list):
            continue

        by_line_raw: dict[str, dict[str, tuple[int, int]]] = collections.defaultdict(dict)
        station_dwells: dict[str, dict[str, list[int]]] = collections.defaultdict(
            lambda: collections.defaultdict(list)
        )
        station_names_by_line: dict[str, dict[str, dict[str, str]]] = collections.defaultdict(dict)
        latest_update = ""

        for route in payload:
            line_id = (route.get("LineID") or route.get("LineNo") or "").strip()
            if not line_id:
                continue
            upd = route.get("UpdateTime") or route.get("SrcUpdateTime") or ""
            if upd > latest_update:
                latest_update = upd

            for seg in route.get("TravelTimes") or []:
                u = (seg.get("FromStationID") or "").strip()
                v = (seg.get("ToStationID") or "").strip()
                if not u or not v or u == v:
                    continue
                run_s = int(seg.get("RunTime") or 0)
                stop_s = int(seg.get("StopTime") or 0)
                if run_s <= 0:
                    continue

                # 記錄站名（給沒時刻表的路線用）
                fn = seg.get("FromStationName") or {}
                tn = seg.get("ToStationName") or {}
                if u not in station_names_by_line[line_id]:
                    station_names_by_line[line_id][u] = {
                        "zh": fn.get("Zh_tw", ""),
                        "en": fn.get("En", ""),
                    }
                if v not in station_names_by_line[line_id]:
                    station_names_by_line[line_id][v] = {
                        "zh": tn.get("Zh_tw", ""),
                        "en": tn.get("En", ""),
                    }

                # 僅收錄合理停靠秒數，排除起站 stop=0 或折返超長停靠
                if 0 < stop_s < 120:
                    station_dwells[line_id][u].append(stop_s)

                key = f"{u}->{v}"
                prev = by_line_raw[line_id].get(key)
                # 若區間車與主線重複，保留有有效 StopTime 的那筆
                if prev is None or (prev[1] == 0 and stop_s > 0):
                    by_line_raw[line_id][key] = (run_s, stop_s)

        if not by_line_raw:
            continue

        result[op] = {}
        meta[op] = latest_update

        for line_id, raw_edges in by_line_raw.items():
            dwell_map = {
                st: round(mean(vals))
                for st, vals in station_dwells[line_id].items()
                if vals
            }
            line_segs: dict[str, dict] = {}
            for edge, (run_s, stop_s) in raw_edges.items():
                u, v = edge.split("->", 1)
                eff_stop = stop_s if (0 < stop_s < 120) else dwell_map.get(u, 25)
                line_segs[edge] = {
                    "run": run_s,
                    "stop": eff_stop,
                    "cycle": float(run_s + eff_stop),
                    "samples": 1,
                    "source": "s2s_raw",
                }
                # 自動補齊反向邊 v->u（使用 v 站作為出發站的停靠時間）
                rev = f"{v}->{u}"
                if rev not in raw_edges:
                    rev_stop = dwell_map.get(v, 25)
                    line_segs[rev] = {
                        "run": run_s,
                        "stop": rev_stop,
                        "cycle": float(run_s + rev_stop),
                        "samples": 1,
                        "source": "s2s_raw_rev",
                    }

            result[op][line_id] = {
                "segments": line_segs,
                "stationNames": station_names_by_line[line_id],
                "updateTime": latest_update,
            }

    return result, meta


def build_undirected_adj(seg_map: dict) -> dict[str, set[str]]:
    adj: dict[str, set[str]] = {}
    for key in seg_map:
        if "->" not in key:
            continue
        u, v = key.split("->", 1)
        if u == v:
            continue
        adj.setdefault(u, set()).add(v)
        adj.setdefault(v, set()).add(u)
    return adj


def build_adj_from_station_list(station_list: list[dict]) -> dict[str, set[str]]:
    ids = [s["id"] for s in station_list if s.get("id")]
    adj: dict[str, set[str]] = {}
    for u, v in zip(ids[:-1], ids[1:]):
        if u != v:
            adj.setdefault(u, set()).add(v)
            adj.setdefault(v, set()).add(u)
    return adj


def apply_graph_fixes(key: str, adj: dict[str, set[str]]) -> list[str]:
    """套用已知 Y 型支線的拓撲修正，移除假邊並補上真實分岔邊"""
    fixes = LINE_GRAPH_FIXES.get(key)
    if not fixes:
        return []
    remove_edges, add_edges = fixes
    changes: list[str] = []
    for u, v in remove_edges:
        if v in adj.get(u, ()) or u in adj.get(v, ()):
            adj.get(u, set()).discard(v)
            adj.get(v, set()).discard(u)
            changes.append(f"-{u}<->{v}")
    for u, v in add_edges:
        if u in adj and v in adj and v not in adj[u]:
            adj[u].add(v)
            adj[v].add(u)
            changes.append(f"+{u}<->{v}")
    return changes


def merge_missing_stations_into_adj(
    adj: dict[str, set[str]],
    op_line_stations: list[dict],
    stations_data: dict,
) -> list[str]:
    """補齊站間資料缺少的新通車站點（例如淡水信義線 R01 廣慈/奉天宮）"""
    added: list[str] = []

    if op_line_stations and len(op_line_stations) >= 2:
        ids = [s["id"] for s in op_line_stations if s.get("id")]
        for u, v in zip(ids[:-1], ids[1:]):
            if u == v:
                continue
            if (u not in adj and v in adj) or (v not in adj and u in adj):
                adj.setdefault(u, set()).add(v)
                adj.setdefault(v, set()).add(u)
                added.append(f"{u}<->{v}(stations.json)")

    all_tt_stations: set[str] = set(stations_data.keys())
    for st_dirs in stations_data.values():
        for day_map in st_dirs.values():
            for dest_map in day_map.values():
                all_tt_stations.update(dest_map.keys())

    missing = sorted(st for st in all_tt_stations if st not in adj)
    if missing:
        for st in missing:
            m = re.match(r"^([A-Za-z]+)(0*)(\d+)$", st)
            if not m:
                continue
            prefix, _, num_str = m.groups()
            num = int(num_str)
            width = len(m.group(2)) + len(num_str)
            for delta in (1, -1):
                nb_num = num + delta
                if nb_num < 0:
                    continue
                candidates = [f"{prefix}{nb_num:0{width}d}", f"{prefix}{nb_num}"]
                hit = next((c for c in candidates if c in adj), None)
                if hit:
                    adj.setdefault(st, set()).add(hit)
                    adj.setdefault(hit, set()).add(st)
                    added.append(f"{st}<->{hit}(inferred)")
                    break

    return added


def is_dense_or_circular(seg_map: dict) -> tuple[bool, str]:
    if not seg_map:
        return True, "empty"
    nodes: set[str] = set()
    has_self_loop = False
    for k in seg_map:
        if "->" not in k:
            continue
        u, v = k.split("->", 1)
        nodes.add(u)
        nodes.add(v)
        if u == v:
            has_self_loop = True
    if has_self_loop:
        return True, "circular"
    if nodes and len(seg_map) > max(60, len(nodes) * 3):
        return True, "all_pairs_matrix"
    return False, "sparse"


def bfs_dist(adj: dict[str, set[str]], target: str) -> dict[str, int]:
    dist = {target: 0}
    q = collections.deque([target])
    while q:
        cur = q.popleft()
        for nxt in adj.get(cur, ()):
            if nxt not in dist:
                dist[nxt] = dist[cur] + 1
                q.append(nxt)
    return dist


def shortest_path(adj: dict[str, set[str]], start: str, goal: str) -> list[str] | None:
    if start == goal:
        return [start]
    if start not in adj or goal not in adj:
        return None
    q = collections.deque([(start, [start])])
    seen = {start}
    while q:
        cur, path = q.popleft()
        for nxt in adj.get(cur, ()):
            if nxt == goal:
                return path + [nxt]
            if nxt not in seen:
                seen.add(nxt)
                q.append((nxt, path + [nxt]))
    return None


def raw_lookup(seg_map: dict, u: str, v: str) -> dict | None:
    return seg_map.get(f"{u}->{v}") or seg_map.get(f"{v}->{u}")


def estimate_dwell(seg_map: dict, u: str, v: str, adj: dict[str, set[str]]) -> int:
    for w in sorted(adj.get(v, ())):
        if w == u:
            continue
        out_seg = seg_map.get(f"{v}->{w}")
        if out_seg and 0 < int(out_seg.get("stop", 0)) < 120:
            return int(out_seg["stop"])
    seg = raw_lookup(seg_map, u, v)
    if seg and 0 < int(seg.get("stop", 0)) < 120:
        return int(seg["stop"])
    return 25


def segment_window(
    seg_map: dict, u: str, v: str, default_min: int = 60, default_max: int = 360
) -> tuple[int, int, int]:
    """回傳 (最小合理秒差, 最大合理秒差, 預期秒差)"""
    seg = raw_lookup(seg_map, u, v)
    if not seg:
        return default_min, default_max, 150
    run_s = int(seg.get("run") or 0)
    if run_s <= 0 or run_s > 600:
        return default_min, default_max, 150
    stop_s = int(seg.get("stop") or 25)
    if stop_s <= 0 or stop_s >= 120:
        stop_s = 25
    expected = run_s + stop_s
    return max(30, expected - 120), max(default_max, expected + 180), expected


def observed_gap(deps_u: list[int], deps_v: list[int]) -> int | None:
    """由時刻表本身推得相鄰兩站的秒差：u 站每班車到 v 站下一個發車時間的中位數"""
    gaps = []
    for t in deps_u:
        later = [x - t for x in deps_v if 30 <= x - t <= 600]
        if later:
            gaps.append(min(later))
    return int(median(gaps)) if len(gaps) >= 5 else None


def stitch_group(
    stations_data: dict,
    adj: dict[str, set[str]],
    seg_map_for_window: dict,
    dir_key: str,
    day_key: str,
    dest: str,
) -> tuple[list[dict], list[tuple[str, int]]]:
    if dest not in adj:
        return [], []
    dist = bfs_dist(adj, dest)
    present_stations = [
        st
        for st, dirs in stations_data.items()
        if st in dist and st != dest and dirs.get(dir_key, {}).get(day_key, {}).get(dest)
    ]
    present_stations.sort(key=lambda s: (-dist[s], s))
    present_set = set(present_stations)

    active_trips: list[dict] = []
    mid_starts: list[tuple[str, int]] = []

    for st in present_stations:
        deps = sorted(to_sec(t) for t in stations_data[st][dir_key][day_key][dest])
        used: set[int] = set()
        st_dist = dist[st]

        # 篩出可銜接至本站的上游班次，依「預期抵達本站時間」排序避免 Y 型交會搶班
        eligible: list[tuple[int, int, int, int, dict]] = []
        for tr in active_trips:
            prev_st, prev_t = tr["stops"][-1]
            if st not in adj.get(prev_st, ()) or dist[prev_st] <= st_dist:
                continue
            min_gap, max_gap, expected = segment_window(seg_map_for_window, prev_st, st)
            seen = observed_gap(
                [to_sec(t) for t in stations_data[prev_st][dir_key][day_key][dest]], deps
            )
            # 站間秒數明顯高估時，以時刻表實際秒差為準，否則班次會在此斷成兩段
            if seen is not None and seen < expected - 45:
                expected = seen
                min_gap = max(30, seen - 60)
            eligible.append((prev_t + expected, prev_t, min_gap, max_gap, tr))

        eligible.sort(key=lambda x: (x[0], x[1]))
        for exp_arr, prev_t, min_gap, max_gap, tr in eligible:
            candidates = [
                i for i, t in enumerate(deps)
                if i not in used and min_gap <= (t - prev_t) <= max_gap
            ]
            if candidates:
                match_i = min(candidates, key=lambda i: (abs(deps[i] - exp_arr), deps[i]))
                tr["stops"].append((st, deps[match_i]))
                used.add(match_i)

        has_upstream = any(dist[nb] > st_dist and nb in present_set for nb in adj.get(st, ()))
        for i, t in enumerate(deps):
            if i not in used:
                active_trips.append({"dir": int(dir_key), "dest": dest, "stops": [(st, t)]})
                if has_upstream:
                    mid_starts.append((st, t))

    active_trips.sort(key=lambda tr: tr["stops"][0][1])
    return active_trips, mid_starts


def build_station_names_map(
    op_line_stations: list[dict], fallback_names: dict | None = None
) -> dict[str, dict[str, str]]:
    names: dict[str, dict[str, str]] = dict(fallback_names or {})
    for item in op_line_stations:
        sid = item.get("id")
        if sid:
            names[sid] = {"zh": item.get("zh", ""), "en": item.get("en", "")}
    return names


def align_s2s_only_line(
    key: str,
    op: str,
    line: str,
    s2s_entry: dict,
    op_line_stations: list[dict],
) -> tuple[dict, list[str]]:
    """為沒有時刻表的路線（例如 TRTC_BR）直接產出 segments.json"""
    segs = s2s_entry["segments"]
    adj = build_undirected_adj(segs)
    apply_graph_fixes(key, adj)
    ordered_ids = [s["id"] for s in op_line_stations if s.get("id") in adj] if op_line_stations else []
    for st in sorted(adj.keys()):
        if st not in ordered_ids:
            ordered_ids.append(st)
    station_names = build_station_names_map(op_line_stations, s2s_entry.get("stationNames"))

    line_out = OUT_DIR / key
    seg_raw = write_json_compact(
        line_out / "segments.json",
        {
            "operator": op,
            "line": line,
            "stations": ordered_ids,
            "stationNames": station_names,
            "sourceVersion": None,
            "updateTime": s2s_entry.get("updateTime") or "",
            "graphSource": "s2s_raw",
            "paths": [],
            "segments": segs,
        },
    )

    summary_lines = [
        f"### `{key}`（無時刻表，純 `s2s_raw`）",
        f"- 輸出：{len(ordered_ids)} 站、{len(segs)} 個有向區間（`days: []`）",
        "",
    ]
    return {
        "sourceVersion": None,
        "sourceHash": None,
        "updateTime": s2s_entry.get("updateTime") or "",
        "graphSource": "s2s_raw",
        "segmentsFile": f"{key}/segments.json",
        "segmentsHash": sha256_prefix(seg_raw),
        "days": [],
    }, summary_lines


def align_line(
    key: str,
    entry: dict,
    raw_tt_line: dict,
    s2s_entry: dict | None,
    op_line_stations: list[dict],
) -> tuple[dict | None, list[str]]:
    tt_path = Path(entry["file"])
    if not tt_path.exists():
        return None, [f"- `{key}`：找不到 `{tt_path}`，略過。"]

    raw_bytes = tt_path.read_bytes()
    actual_hash = sha256_prefix(raw_bytes)
    if entry.get("hash") and actual_hash != entry["hash"]:
        raise ValueError(f"{key} hash mismatch: got {actual_hash}, expected {entry['hash']}")

    tt_data = json.loads(raw_bytes.decode("utf-8"))
    stations_data = tt_data.get("stations") or {}
    if not stations_data:
        return None, [f"- `{key}`：無車站時刻表資料，略過。"]

    s2s_segs = s2s_entry["segments"] if s2s_entry else {}

    # 決定路網拓撲來源（優先使用 s2s_raw，否則退回 travel-times.json / stations.json）
    if s2s_segs:
        seg_ref = s2s_segs
        adj = build_undirected_adj(s2s_segs)
        graph_source = "s2s_raw"
        added_edges = merge_missing_stations_into_adj(adj, op_line_stations, stations_data)
        if added_edges:
            graph_source = f"s2s_raw+patched({','.join(added_edges)})"
    else:
        dense, reason = is_dense_or_circular(raw_tt_line)
        graph_source = "travel-times"
        seg_ref = {} if dense else raw_tt_line

        if not dense:
            adj = build_undirected_adj(raw_tt_line)
            added_edges = merge_missing_stations_into_adj(adj, op_line_stations, stations_data)
            if added_edges:
                graph_source = f"travel-times+patched({','.join(added_edges)})"
        elif reason == "circular":
            return None, [f"- `{key}`：環狀線（`{reason}`），略過線性 BFS 對齊（原始時刻表仍保留）。"]
        elif op_line_stations and len(op_line_stations) >= 2:
            adj = build_adj_from_station_list(op_line_stations)
            graph_source = "stations.json"
        else:
            return None, [f"- `{key}`：缺少可用站間拓撲（`{reason}`），略過對齊。"]

    # 套用已知 Y 型支線拓撲修正（避免假邊造成支線斷裂或跨線黏合）
    graph_fixes = apply_graph_fixes(key, adj)
    if graph_fixes:
        graph_source = f"{graph_source}+fixed({','.join(graph_fixes)})"

    # 找出全部 (day_key, dir_key, dest) 組合
    groups_by_day: dict[str, set[tuple[str, str]]] = collections.defaultdict(set)
    for st_dirs in stations_data.values():
        for dir_key, day_map in st_dirs.items():
            for day_key, dest_map in day_map.items():
                for dest in dest_map:
                    groups_by_day[day_key].add((dir_key, dest))

    days = sorted(groups_by_day.keys())
    if not days:
        return None, [f"- `{key}`：無可用日別資料，略過。"]

    seg_deltas: dict[str, list[int]] = collections.defaultdict(list)
    trips_by_day: dict[str, list[dict]] = {}
    summary_lines = [
        f"### `{key}`（v{tt_data.get('version')}, hash `{actual_hash}`, 拓撲 `{graph_source}`）"
    ]

    for day_key in days:
        day_trips: list[dict] = []
        for dir_key, dest in sorted(groups_by_day[day_key]):
            trips, mid_starts = stitch_group(stations_data, adj, seg_ref, dir_key, day_key, dest)
            if not trips:
                continue
            for tr in trips:
                stops = tr["stops"]
                for (u, tu), (v, tv) in zip(stops[:-1], stops[1:]):
                    seg_deltas[f"{u}->{v}"].append(tv - tu)
            day_trips.extend(trips)
            ms_preview = ", ".join(f"{s}@{fmt_hhmm(t)}" for s, t in mid_starts[:6])
            if len(mid_starts) > 6:
                ms_preview += f" 等共 {len(mid_starts)} 班"
            summary_lines.append(
                f"- `{day_key}` dir `{dir_key}` -> `{dest}`：**{len(trips)}** 班"
                + (f"（中途發車：{ms_preview}）" if mid_starts else "")
            )
        trips_by_day[day_key] = day_trips

    # 收集所有有向邊（含雙向鄰邊）
    all_edges: set[str] = set(seg_deltas.keys())
    for u, nbs in adj.items():
        for v in nbs:
            all_edges.add(f"{u}->{v}")

    calibrated: dict[str, dict] = {}
    for seg in sorted(all_edges):
        obs = seg_deltas.get(seg, [])
        if seg in s2s_segs and not (len(obs) >= 5 and median(obs) < s2s_segs[seg]["cycle"] - 60):
            calibrated[seg] = dict(s2s_segs[seg])
            continue
        u, v = seg.split("->", 1)
        dwell_v = estimate_dwell(seg_ref, u, v, adj)
        samples = seg_deltas.get(seg, [])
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
            raw_hit = raw_lookup(seg_ref, u, v)
            calibrated[seg] = {
                "run": int(raw_hit["run"]) if raw_hit else 120,
                "stop": dwell_v,
                "cycle": None,
                "samples": 0,
                "source": "pending_backfill",
            }

    for seg, info in calibrated.items():
        if info["cycle"] is None:
            u, v = seg.split("->", 1)
            rev = f"{v}->{u}"
            if rev in calibrated and calibrated[rev]["cycle"] is not None:
                opp_cycle = calibrated[rev]["cycle"]
                info["cycle"] = opp_cycle
                info["run"] = max(30, round(opp_cycle - info["stop"]))
                info["source"] = f"backfill_from_{rev}"
            else:
                raw_hit = raw_lookup(seg_ref, u, v)
                base_run = int(raw_hit["run"]) if (raw_hit and int(raw_hit.get("run") or 0) > 0) else 120
                info["run"] = base_run
                info["cycle"] = float(base_run + info["stop"])
                info["source"] = "fallback_raw" if raw_hit else "fallback_default"

    ordered_ids = [s["id"] for s in op_line_stations if s.get("id") in adj] if op_line_stations else []
    for st in sorted(adj.keys()):
        if st not in ordered_ids:
            ordered_ids.append(st)
    station_names = build_station_names_map(
        op_line_stations,
        s2s_entry.get("stationNames") if s2s_entry else None,
    )

    path_to_idx: dict[tuple[str, ...], int] = {}
    paths: list[list[str]] = []

    def get_path_idx(seq: tuple[str, ...]) -> int:
        if seq not in path_to_idx:
            path_to_idx[seq] = len(paths)
            paths.append(list(seq))
        return path_to_idx[seq]

    line_out = OUT_DIR / key
    day_entries: list[dict] = []
    encoded_days: dict[str, list] = {}

    for day_key, trips in trips_by_day.items():
        encoded_trips = []
        for tr in trips:
            stops = tr["stops"]
            stop_seq = tuple(s for s, _ in stops)
            pidx = get_path_idx(stop_seq)
            diffs = [(stops[k][1] - stops[k - 1][1]) // 60 for k in range(1, len(stops))]
            if all(1 <= d <= 9 for d in diffs):
                deltas_val: str | list[int] = "".join(str(d) for d in diffs)
            else:
                deltas_val = diffs

            last_st, last_t = stops[-1]
            dest = tr["dest"]
            end_arrival: int | None = None
            rem_path = shortest_path(adj, last_st, dest)
            if rem_path and len(rem_path) >= 2:
                add_sec = sum(
                    calibrated[f"{a}->{b}"]["cycle"] for a, b in zip(rem_path[:-1], rem_path[1:])
                )
                end_arrival = round(last_t + add_sec)

            encoded_trips.append([tr["dir"], pidx, stops[0][1] // 60, deltas_val, end_arrival, dest])
        encoded_days[day_key] = encoded_trips

    seg_raw = write_json_compact(
        line_out / "segments.json",
        {
            "operator": tt_data.get("operator"),
            "line": tt_data.get("line"),
            "stations": ordered_ids,
            "stationNames": station_names,
            "sourceVersion": tt_data.get("version"),
            "updateTime": tt_data.get("updateTime"),
            "graphSource": graph_source,
            "paths": paths,
            "segments": calibrated,
        },
    )

    for day_key, encoded_trips in encoded_days.items():
        code, _, label = day_key.partition(":")
        day_raw = write_json_compact(
            line_out / f"{code}.json",
            {"dayKey": day_key, "trips": encoded_trips},
        )
        day_entries.append(
            {
                "code": code,
                "label": label,
                "file": f"{key}/{code}.json",
                "hash": sha256_prefix(day_raw),
                "size": len(day_raw),
                "trips": len(encoded_trips),
            }
        )

    total_trips = sum(d["trips"] for d in day_entries)
    summary_lines.append(
        f"- 輸出：{len(paths)} 條去重路徑、{len(calibrated)} 個有向區間、共 **{total_trips}** 班次"
    )
    summary_lines.append("")

    return {
        "sourceVersion": tt_data.get("version"),
        "sourceHash": actual_hash,
        "updateTime": tt_data.get("updateTime"),
        "graphSource": graph_source,
        "segmentsFile": f"{key}/segments.json",
        "segmentsHash": sha256_prefix(seg_raw),
        "days": day_entries,
    }, summary_lines


def main() -> None:
    if not RAW_MANIFEST_PATH.exists():
        raise FileNotFoundError(f"找不到 {RAW_MANIFEST_PATH}，請先執行 fetch_metro_timetables.py")

    raw_manifest = load_json(RAW_MANIFEST_PATH, {"timetables": {}})
    travel_times = load_json(TRAVEL_TIMES_PATH, {})
    stations_db = load_json(STATIONS_PATH, {})
    s2s_db, _ = load_s2s_raw(S2S_RAW_DIR)

    aligned_manifest = {
        "updatedAt": raw_manifest.get("updatedAt"),
        "lines": {},
    }
    gh_summary = ["## 捷運時刻表與站間秒數對齊報告", ""]

    processed_keys: set[str] = set()
    consumed_s2s: set[tuple[str, str]] = set()
    for key, entry in sorted(raw_manifest.get("timetables", {}).items()):
        if "_" not in key:
            continue
        op, line = key.split("_", 1)
        raw_tt_line = travel_times.get(op, {}).get(line, {})

        s2s_op = op
        s2s_entry = s2s_db.get(op, {}).get(line)
        if s2s_entry is None and op in S2S_OP_ALIAS:
            s2s_op = S2S_OP_ALIAS[op]
            s2s_entry = s2s_db.get(s2s_op, {}).get(line)

        op_line_stations = stations_db.get(op, {}).get(line, [])
        result, lines = align_line(key, entry, raw_tt_line, s2s_entry, op_line_stations)
        gh_summary.extend(lines)
        if result is not None:
            aligned_manifest["lines"][key] = result
            processed_keys.add(key)
            if s2s_entry is not None:
                consumed_s2s.add((s2s_op, line))

    # 補產 s2s_raw 有資料、但沒有原始時刻表的路線（如 TRTC_BR）
    for op, lines_map in sorted(s2s_db.items()):
        for line, s2s_entry in sorted(lines_map.items()):
            key = f"{op}_{line}"
            if key in processed_keys or (op, line) in consumed_s2s:
                continue
            op_line_stations = stations_db.get(op, {}).get(line, [])
            result, lines = align_s2s_only_line(key, op, line, s2s_entry, op_line_stations)
            gh_summary.extend(lines)
            aligned_manifest["lines"][key] = result

    write_json_compact(OUT_DIR / "manifest.json", aligned_manifest)

    report = "\n".join(gh_summary)
    print(report)
    summary_file = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_file:
        with open(summary_file, "a", encoding="utf-8") as f:
            f.write(report + "\n")


if __name__ == "__main__":
    main()
