"""FastAPI + WebSocket server for the live cricket broadcast overlay."""

from __future__ import annotations

import asyncio
import json
import os
import sys
import time
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

from .audio_pipeline import CommentaryPipeline
from .commentary import (
    CommentaryTurn,
    get_mp3_duration_sec,
    seed_default_stories,
    synthesize_fish_audio,
)
from .crex_sync import run_crex_live_watcher, sync_crex_match_once
from .db import (
    DB_PATH,
    get_all_player_images,
    get_news_items,
    init_db,
    list_player_images_rows,
    load_latest_match_state,
    log_ball_event,
    save_match_state,
)
from .demo_script import build_demo_seed_state, prepare_demo_audio, run_demo_showcase
from .models import ScoreboardState
from .sources import get_source_mode, run_cricapi_poller, run_playwright_reader, run_simulator

load_dotenv()

UI_DIR = Path(__file__).resolve().parents[2] / "ui"
UI_V2_DIR = Path(__file__).resolve().parents[2] / "ui_v2"
ROOT_DIR = Path(__file__).resolve().parents[2]
NEWS_DIR = ROOT_DIR / "news"
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from news.fetcher import fetch_all_cricket_news, load_cached_news


class ConnectionManager:
    def __init__(self) -> None:
        self.active: dict[WebSocket, str] = {}

    async def connect(self, ws: WebSocket, channel: str = "default") -> None:
        await ws.accept()
        self.active[ws] = channel

    def disconnect(self, ws: WebSocket) -> None:
        self.active.pop(ws, None)

    async def broadcast_text(self, payload: str, channel: str | None = None) -> None:
        stale: list[WebSocket] = []
        for ws, ch in list(self.active.items()):
            if channel is not None and ch != channel and not (channel == "paksl" and ch == "default"):
                continue
            try:
                await ws.send_text(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(ws)

    async def broadcast(self, state: ScoreboardState, channel: str | None = None) -> None:
        await self.broadcast_text(state.model_dump_json(), channel=channel)


MATCH_PRESET_URLS: dict[str, str] = {
    "indnz": "https://crex.com/cricket-live-score/ind-vs-nz-2nd-test-india-tour-of-new-zealand-2026-match-updates-12JN",
    "paksl": "https://crex.com/cricket-live-score/pak-a-vs-sl-a-final-mens-asia-cup-rising-stars-2026-match-updates-1516",
}

state = ScoreboardState()
prev_state: ScoreboardState | None = None
channel_states: dict[str, ScoreboardState] = {
    k: ScoreboardState() for k in MATCH_PRESET_URLS
}
channel_prev_states: dict[str, ScoreboardState | None] = {
    k: None for k in MATCH_PRESET_URLS
}
channel_tasks: dict[str, asyncio.Task] = {}
manager = ConnectionManager()
commentary_clips: dict[int, bytes] = {}
clip_counter = 0
last_commentary_at = time.monotonic()
filler_index = 0
source_task: asyncio.Task | None = None


async def _speak_and_broadcast(turns: list[CommentaryTurn]) -> float:
    global clip_counter, last_commentary_at
    last_commentary_at = time.monotonic()
    total_sec = 0.0
    for speaker, text in turns:
        audio_bytes = await synthesize_fish_audio(text, speaker=speaker)
        audio_url = None
        if audio_bytes:
            total_sec += await get_mp3_duration_sec(audio_bytes) + 0.45
            clip_counter += 1
            commentary_clips[clip_counter] = audio_bytes
            if len(commentary_clips) > 40:
                oldest = next(iter(commentary_clips))
                commentary_clips.pop(oldest, None)
            audio_url = f"/api/commentary/audio/{clip_counter}"
        await manager.broadcast_text(
            json.dumps(
                {
                    "type": "commentary",
                    "speaker": speaker,
                    "text": text,
                    "audio_url": audio_url,
                }
            )
        )
    return total_sec


def _register_clip(audio_bytes: bytes) -> str:
    global clip_counter
    clip_counter += 1
    commentary_clips[clip_counter] = audio_bytes
    if len(commentary_clips) > 80:
        oldest = next(iter(commentary_clips))
        commentary_clips.pop(oldest, None)
    return f"/api/commentary/audio/{clip_counter}"


async def _broadcast_json(payload: dict, channel: str | None = None) -> None:
    await manager.broadcast_text(json.dumps(payload), channel=channel)


def _make_channel_pipeline(ch_key: str) -> CommentaryPipeline:
    async def _ch_broadcast(payload: dict) -> None:
        await manager.broadcast_text(json.dumps(payload), channel=ch_key)

    def _ch_has_clients() -> bool:
        return any(
            ch == ch_key or (ch_key == "paksl" and ch == "default")
            for ch in manager.active.values()
        )

    return CommentaryPipeline(
        get_state=lambda: channel_states[ch_key],
        has_clients=_ch_has_clients,
        is_demo_running=lambda: bool(demo_task and not demo_task.done()),
        broadcast_json=_ch_broadcast,
        register_clip=_register_clip,
        channel_key=ch_key,
    )


channel_commentary: dict[str, CommentaryPipeline] = {
    ch_key: _make_channel_pipeline(ch_key) for ch_key in MATCH_PRESET_URLS
}
channel_commentary_tasks: dict[str, asyncio.Task] = {}
commentary_engine = channel_commentary["paksl"]


def _resolve_commentary_pipelines(match: str = "") -> list[tuple[str, CommentaryPipeline]]:
    key = (match or "").strip().lower()
    if key in channel_commentary:
        return [(key, channel_commentary[key])]
    return list(channel_commentary.items())


async def _emit_commentary(prev: ScoreboardState | None, curr: ScoreboardState) -> None:
    commentary_engine.notify_ball_event(prev, curr)


async def _filler_loop(interval: float = 22.0) -> None:
    await commentary_engine.run()


MILESTONE_LABELS = {
    50: "HALF CENTURY!",
    100: "CENTURY!",
    150: "150 RUNS!",
    200: "DOUBLE CENTURY!",
    250: "250 RUNS!",
    300: "TRIPLE CENTURY!",
}


async def _check_and_emit_milestones(prev: ScoreboardState | None, curr: ScoreboardState) -> None:
    if prev is None:
        return
    prev_map = {b.name: b.runs for b in (prev.striker, prev.non_striker)}
    for batter in (curr.striker, curr.non_striker):
        old_runs = prev_map.get(batter.name)
        if old_runs is None:
            continue
        for m, label in MILESTONE_LABELS.items():
            if old_runs < m <= batter.runs:
                await manager.broadcast_text(
                    json.dumps(
                        {
                            "type": "milestone",
                            "player": batter.name,
                            "runs": batter.runs,
                            "balls": batter.balls,
                            "fours": batter.fours,
                            "sixes": batter.sixes,
                            "strike_rate": batter.strike_rate,
                            "milestone": m,
                            "label": label,
                            "team": curr.batting_team,
                        }
                    )
                )
                hindi_name = batter.name.title()
                commentary_engine.queue_milestone_turn(
                    f"शानदार मील का पत्थर! {hindi_name} ने {m} रन पूरे कर लिए हैं — लाजवाब पारी, पूरा स्टेडियम तालियाँ बजा रहा है!"
                )
                break


def _has_toss_result(toss_text: str) -> bool:
    t = (toss_text or "").upper()
    return any(k in t for k in ("WON THE TOSS", "CHOSE", "ELECTED", "OPTED"))


async def _auto_switch_on_transition(prev: ScoreboardState | None, curr: ScoreboardState) -> None:
    """Keep broadcast locked on the main Scoreboard (/) without auto-switching to other pages."""
    return


_last_fx_sig: tuple[int, int, str, str] | None = None


async def _check_and_emit_event_fx(prev: ScoreboardState | None, curr: ScoreboardState) -> None:
    global _last_fx_sig
    if prev is None:
        return
    if prev.runs == curr.runs and prev.wickets == curr.wickets and prev.overs == curr.overs and prev.callout_tone == curr.callout_tone:
        return

    score_diff = curr.runs - prev.runs
    wicket_fell = curr.wickets > prev.wickets
    overs_changed = curr.overs != prev.overs
    last_ball = (curr.curr_over.balls[-1].upper() if curr.curr_over.balls else "")
    tone = (curr.callout_tone or "").lower()

    event = ""
    subtitle = ""
    if wicket_fell or (overs_changed and (last_ball == "W" or tone == "wicket")):
        event = "WICKET"
        subtitle = f"{curr.bowler.name} • {curr.runs}/{curr.wickets}"
    elif score_diff >= 6 or (overs_changed and (last_ball == "6" or tone == "six")):
        event = "SIX"
        subtitle = f"{curr.striker.name} • {curr.runs}/{curr.wickets}"
    elif score_diff == 4 or (overs_changed and (last_ball == "4" or tone == "four")):
        event = "FOUR"
        subtitle = f"{curr.striker.name} • {curr.runs}/{curr.wickets}"

    if not event:
        return
    sig = (curr.runs, curr.wickets, curr.overs, event)
    if sig == _last_fx_sig:
        return
    _last_fx_sig = sig
    await manager.broadcast_text(json.dumps({"type": "event_fx", "event": event, "subtitle": subtitle}))


async def _delayed_ui_sync(snapshot_prev: ScoreboardState | None, snapshot_curr: ScoreboardState) -> None:
    """Delay UI state & FX broadcast until the live ball's voice audio starts (max 3.5s safety cap)."""
    commentary_engine._ball_audio_synced.clear()
    try:
        await asyncio.wait_for(commentary_engine._ball_audio_synced.wait(), timeout=3.5)
    except asyncio.TimeoutError:
        pass
    await manager.broadcast(snapshot_curr)
    await _check_and_emit_event_fx(snapshot_prev, snapshot_curr)
    await _check_and_emit_milestones(snapshot_prev, snapshot_curr)


async def broadcast_state(new_state: ScoreboardState) -> None:
    global prev_state
    snapshot_prev = prev_state
    snapshot_curr = new_state.model_copy(deep=True)
    prev_state = snapshot_curr
    if snapshot_prev is None or (
        snapshot_prev.runs != snapshot_curr.runs
        or snapshot_prev.wickets != snapshot_curr.wickets
        or snapshot_prev.overs != snapshot_curr.overs
    ):
        log_ball_event(
            active_match_url or "local",
            snapshot_curr.overs,
            snapshot_curr.runs,
            snapshot_curr.wickets,
            snapshot_curr.callout,
            snapshot_curr.live_commentary,
        )
    asyncio.create_task(_auto_switch_on_transition(snapshot_prev, snapshot_curr))
    await _emit_commentary(snapshot_prev, snapshot_curr)

    is_ball_change = bool(
        snapshot_prev is not None
        and (
            snapshot_prev.runs != snapshot_curr.runs
            or snapshot_prev.wickets != snapshot_curr.wickets
            or snapshot_prev.overs != snapshot_curr.overs
        )
    )
    voice_sync_active = (not commentary_engine.paused) and bool(manager.active)
    if voice_sync_active and is_ball_change:
        asyncio.create_task(_delayed_ui_sync(snapshot_prev, snapshot_curr))
    else:
        await manager.broadcast(new_state)
        asyncio.create_task(_check_and_emit_event_fx(snapshot_prev, snapshot_curr))
        asyncio.create_task(_check_and_emit_milestones(snapshot_prev, snapshot_curr))

    if (
        snapshot_prev is not None
        and _has_toss_result(snapshot_curr.toss)
        and not _has_toss_result(snapshot_prev.toss)
    ):
        asyncio.create_task(
            broadcast_control({"type": "toss_trigger", "toss": snapshot_curr.toss})
        )


active_match_url: str = ""


async def _run_crex_live_loop(url: str, interval_sec: float = 20.0) -> None:
    while True:
        try:
            await run_crex_live_watcher(url, state, broadcast_state)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            print(f"[crex_live_loop] error: {exc}")
            await asyncio.sleep(5.0)


async def _news_refresh_loop(interval_sec: float = 600.0) -> None:
    while True:
        try:
            q = f"{state.batting_team} {state.bowling_team}".strip()
            terms = [state.batting_team, state.bowling_team, state.series_name, "semi final", "live", "win", "wickets"]
            payload = await fetch_all_cricket_news(match_query=q, focus_terms=terms, max_items=50)
            if payload.get("items"):
                state.latest_news = [
                    {
                        "title": it["title"],
                        "summary": it.get("summary", ""),
                        "source": it.get("source", "NEWS"),
                        "source_url": it.get("source_url", ""),
                    }
                    for it in payload["items"][:12]
                ]
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            print(f"[news_loop] error: {exc}")
        await asyncio.sleep(interval_sec)


async def _emit_channel_fx_and_milestones(
    channel: str, prev: ScoreboardState | None, curr: ScoreboardState
) -> None:
    if prev is None:
        return
    if prev.runs != curr.runs or prev.wickets != curr.wickets or prev.overs != curr.overs:
        score_diff = curr.runs - prev.runs
        wicket_fell = curr.wickets > prev.wickets
        last_ball = curr.curr_over.balls[-1].upper() if curr.curr_over.balls else ""
        tone = (curr.callout_tone or "").lower()
        event = ""
        subtitle = ""
        if wicket_fell or last_ball == "W" or tone == "wicket":
            event = "WICKET"
            subtitle = f"{curr.bowler.name} • {curr.runs}/{curr.wickets}"
        elif score_diff >= 6 or last_ball == "6" or tone == "six":
            event = "SIX"
            subtitle = f"{curr.striker.name} • {curr.runs}/{curr.wickets}"
        elif score_diff == 4 or last_ball == "4" or tone == "four":
            event = "FOUR"
            subtitle = f"{curr.striker.name} • {curr.runs}/{curr.wickets}"
        if event:
            await manager.broadcast_text(
                json.dumps({"type": "event_fx", "event": event, "subtitle": subtitle}),
                channel=channel,
            )


async def _run_channel_crex_loop(channel_key: str, url: str) -> None:
    ch_state = channel_states[channel_key]

    async def _on_channel_update(updated: ScoreboardState) -> None:
        prev_ch = channel_prev_states.get(channel_key)
        curr_copy = updated.model_copy(deep=True)
        channel_prev_states[channel_key] = curr_copy
        if channel_key == "paksl":
            for fname in updated.model_fields:
                setattr(state, fname, getattr(updated, fname))
        pipe = channel_commentary.get(channel_key)
        if pipe is not None:
            pipe.notify_ball_event(prev_ch, curr_copy)
        await manager.broadcast(updated, channel=channel_key)
        await _emit_channel_fx_and_milestones(channel_key, prev_ch, curr_copy)

    while True:
        try:
            await run_crex_live_watcher(url, ch_state, _on_channel_update)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            print(f"[crex_channel:{channel_key}] error: {exc}")
            await asyncio.sleep(5.0)


@asynccontextmanager
async def lifespan(_: FastAPI):
    global source_task, active_match_url
    init_db()
    seed_default_stories()

    for ch_key, ch_url in MATCH_PRESET_URLS.items():
        cached_ch = load_latest_match_state(ch_url)
        if cached_ch:
            try:
                loaded_ch = ScoreboardState.model_validate(cached_ch)
                for fname in loaded_ch.model_fields:
                    setattr(channel_states[ch_key], fname, getattr(loaded_ch, fname))
                channel_prev_states[ch_key] = loaded_ch.model_copy(deep=True)
            except Exception:
                pass
        channel_tasks[ch_key] = asyncio.create_task(_run_channel_crex_loop(ch_key, ch_url))

    # Set default working state "/" to PAK-A vs SL-A Final
    pak_cached = channel_states["paksl"]
    for fname in pak_cached.model_fields:
        setattr(state, fname, getattr(pak_cached, fname))
    active_match_url = MATCH_PRESET_URLS["paksl"]

    filler_interval = float(os.getenv("FILLER_INTERVAL_SEC", "22"))
    for ch_key, pipe in channel_commentary.items():
        channel_commentary_tasks[ch_key] = asyncio.create_task(pipe.run())
    news_task = asyncio.create_task(_news_refresh_loop(interval_sec=600.0))

    try:
        yield
    finally:
        if source_task:
            source_task.cancel()
        for t in channel_tasks.values():
            t.cancel()
        for t in channel_commentary_tasks.values():
            t.cancel()
        news_task.cancel()


app = FastAPI(title="Cricket Live Scoreboard", lifespan=lifespan)


@app.middleware("http")
async def _no_cache_ui_middleware(request, call_next):
    resp = await call_next(request)
    path = request.url.path.lower()
    if path in ("/", "/v1", "/v1/", "/v2", "/v2/") or path.endswith((".html", ".js", ".css", ".png", ".jpg", ".jpeg", ".webp")):
        resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    return resp


@app.get("/api/state")
async def get_state(match: str = "") -> JSONResponse:
    key = match.strip().lower()
    if key in channel_states:
        return JSONResponse(channel_states[key].model_dump())
    return JSONResponse(state.model_dump())


@app.get("/api/stories")
async def get_stories_and_news() -> JSONResponse:
    from .db import get_all_stories, get_news_items

    return JSONResponse({"stories": get_all_stories(), "news": get_news_items()})


demo_task: asyncio.Task | None = None


async def broadcast_control(payload: dict) -> None:
    await manager.broadcast_text(json.dumps(payload))


async def broadcast_state_only(new_state: ScoreboardState) -> None:
    global prev_state
    prev_state = new_state.model_copy(deep=True)
    await manager.broadcast(new_state)


@app.post("/api/demo/prepare")
async def prepare_demo() -> JSONResponse:
    cached = await prepare_demo_audio()
    return JSONResponse({"status": "ready", "clips": cached})


@app.post("/api/demo/seed")
async def seed_demo_state() -> JSONResponse:
    if source_task and not source_task.done():
        source_task.cancel()
    seed = build_demo_seed_state()
    for field_name in seed.model_fields:
        setattr(state, field_name, getattr(seed, field_name))
    await broadcast_state_only(state)
    return JSONResponse({"status": "seeded"})


@app.post("/api/broadcast/start")
async def start_live_broadcast(match: str = "") -> JSONResponse:
    """Start the actual live/prematch broadcast using the specified or currently configured match state."""
    global demo_task
    if demo_task and not demo_task.done():
        demo_task.cancel()
        demo_task = None
    key = match.strip().lower()
    target_state = channel_states.get(key, state)
    target_channel = key if key in channel_states else None
    status = (target_state.match_status or "live").lower()
    start_slide = "/"
    for ch_key, pipe in _resolve_commentary_pipelines(key):
        pipe.reset_to_prematch_start()
        pipe.resume()
        await manager.broadcast_text(json.dumps({"type": "commentary_interrupt"}), channel=ch_key)
    await manager.broadcast(target_state, channel=target_channel)
    await manager.broadcast_text(json.dumps({"type": "slide", "url": start_slide}), channel=target_channel)
    if status == "prematch" or "stumps" in (target_state.callout or "").lower():
        await manager.broadcast_text(json.dumps({"type": "v2_prematch_show", "enabled": True}), channel=target_channel)
    await manager.broadcast_text(json.dumps({"type": "crowd_set", "enabled": True}), channel=target_channel)
    return JSONResponse({"status": "live_started", "slide": start_slide, "match_status": status, "match": key or "default"})


@app.post("/api/demo/start")
async def start_demo_showcase() -> JSONResponse:
    global demo_task
    if source_task and not source_task.done():
        source_task.cancel()
    if demo_task and not demo_task.done():
        demo_task.cancel()
    demo_task = asyncio.create_task(
        run_demo_showcase(
            state,
            broadcast_state_only,
            broadcast_control,
            _speak_and_broadcast,
        )
    )
    return JSONResponse({"status": "started"})


@app.post("/api/source/crex")
async def connect_crex_live(body: dict[str, str]) -> JSONResponse:
    global source_task, active_match_url
    url = (body.get("url") or "").strip()
    if not url or "crex.com" not in url:
        raise HTTPException(status_code=400, detail="Valid crex.com URL required")
    if source_task and not source_task.done():
        source_task.cancel()
    if demo_task and not demo_task.done():
        demo_task.cancel()
    if url != active_match_url:
        fresh = ScoreboardState()
        for field_name in fresh.model_fields:
            setattr(state, field_name, getattr(fresh, field_name))
    active_match_url = url
    summary = await sync_crex_match_once(url, state)
    await broadcast_state_only(state)
    source_task = asyncio.create_task(_run_crex_live_loop(url))
    return JSONResponse({"status": "live", "summary": summary, "state_title": state.match_title, "score": f"{state.batting_team} {state.runs}/{state.wickets} ({state.overs})"})


@app.get("/api/news")
async def api_news() -> JSONResponse:
    cached = load_cached_news()
    return JSONResponse(
        {
            "items": cached.get("items", []),
            "sources": cached.get("sources", {}),
            "fetched_at": cached.get("fetched_at", ""),
            "news": get_news_items(limit=30),
        }
    )


@app.post("/api/news/refresh")
async def api_news_refresh() -> JSONResponse:
    q = f"{state.batting_team} {state.bowling_team}".strip()
    terms = [state.batting_team, state.bowling_team, state.series_name, "semi final", "live", "win", "wickets"]
    payload = await fetch_all_cricket_news(match_query=q, focus_terms=terms, max_items=50)
    if payload.get("items"):
        state.latest_news = [
            {
                "title": it["title"],
                "summary": it.get("summary", ""),
                "source": it.get("source", "NEWS"),
                "source_url": it.get("source_url", ""),
            }
            for it in payload["items"][:12]
        ]
        await broadcast_state_only(state)
    return JSONResponse(payload)


@app.get("/api/player-images")
async def api_player_images() -> JSONResponse:
    return JSONResponse({"images": get_all_player_images(), "players": list_player_images_rows()})


@app.get("/api/db/summary")
async def api_db_summary() -> JSONResponse:
    import sqlite3

    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        counts = {
            t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            for t in ("matches", "ball_events", "news_items", "commentary_stories")
        }
    return JSONResponse({"db_path": str(DB_PATH), "counts": counts})


@app.post("/api/state")
async def update_state(new_state: ScoreboardState) -> JSONResponse:
    global state
    state = new_state
    await broadcast_state(state)
    return JSONResponse(state.model_dump())


@app.post("/api/toss")
async def update_toss(body: dict[str, object]) -> JSONResponse:
    """Update the live toss result, persist to DB, broadcast to all overlays, and optionally show /toss.html."""
    toss_text = str(body.get("toss") or "").strip()
    winner = str(body.get("winner") or "").strip().upper()
    decision = str(body.get("decision") or "").strip().upper()
    if not toss_text:
        if not winner or decision not in ("BAT", "BOWL"):
            raise HTTPException(status_code=400, detail="Provide 'toss' text or 'winner' + 'decision' ('BAT'|'BOWL')")
        toss_text = f"{winner} WON THE TOSS AND ELECTED TO {decision} FIRST"
    state.toss = toss_text.upper()
    state.callout = state.toss[:34]
    save_match_state(active_match_url or "ind-a-vs-sl-a-semi-final", state.model_dump())
    await broadcast_state_only(state)
    await broadcast_control(
        {
            "type": "toss_trigger",
            "winner": winner,
            "decision": decision,
            "toss": state.toss,
        }
    )
    if body.get("show_slide", True):
        await broadcast_control({"type": "slide", "url": "/toss.html", "priority": True})
    return JSONResponse({"status": "updated", "toss": state.toss})


@app.post("/api/control")
async def remote_control(body: dict[str, object]) -> JSONResponse:
    """Broadcast remote slide switch or FX trigger from OBS Dock / control.html to director.html."""
    action = str(body.get("action") or "").strip().lower()
    if action == "slide":
        url = str(body.get("url") or "/").strip()
        await broadcast_control({"type": "slide", "url": url, "priority": True})
        return JSONResponse({"status": "ok", "action": "slide", "url": url})
    if action == "fx":
        event = str(body.get("event") or "FOUR").strip().upper()
        detail = str(body.get("detail") or "").strip()
        await broadcast_control({"type": "fx", "event": event, "detail": detail})
        return JSONResponse({"status": "ok", "action": "fx", "event": event})
    if action == "crowd_toggle":
        await broadcast_control({"type": "crowd_toggle"})
        return JSONResponse({"status": "ok", "action": "crowd_toggle"})
    if action == "toss":
        await broadcast_control(
            {
                "type": "toss_trigger",
                "winner": str(body.get("winner") or "").strip().upper(),
                "decision": str(body.get("decision") or "").strip().upper(),
                "toss": str(body.get("toss") or state.toss or "").strip().upper(),
            }
        )
        return JSONResponse({"status": "ok", "action": "toss"})
    if action == "toss_close":
        await broadcast_control({"type": "toss_close"})
        return JSONResponse({"status": "ok", "action": "toss_close"})
    if action in ("prematch", "pitch", "weather", "scorecard", "modal_close"):
        await broadcast_control({"type": f"v2_{action}", "enabled": body.get("enabled")})
        return JSONResponse({"status": "ok", "action": action})
    raise HTTPException(status_code=400, detail="Unsupported action")


@app.get("/api/commentary/audio/{clip_id}")
async def get_commentary_audio(clip_id: int) -> Response:
    audio = commentary_clips.get(clip_id)
    if audio is None:
        raise HTTPException(status_code=404, detail="Clip not found")
    return Response(content=audio, media_type="audio/mpeg")


@app.post("/api/commentary/stop")
async def stop_commentary(match: str = "") -> JSONResponse:
    for ch_key, pipe in _resolve_commentary_pipelines(match):
        pipe.pause()
        await manager.broadcast_text(json.dumps({"type": "commentary_interrupt"}), channel=ch_key)
    return JSONResponse({"status": "stopped", "match": match.strip().lower() or "all"})


@app.post("/api/commentary/start")
async def start_commentary(match: str = "", from_start: bool = False) -> JSONResponse:
    for ch_key, pipe in _resolve_commentary_pipelines(match):
        if from_start:
            pipe.reset_to_prematch_start()
            await manager.broadcast_text(json.dumps({"type": "commentary_interrupt"}), channel=ch_key)
        pipe.resume()
    return JSONResponse({"status": "started", "match": match.strip().lower() or "all", "from_start": from_start})


@app.get("/api/commentary/status")
async def commentary_status(match: str = "") -> JSONResponse:
    key = match.strip().lower()
    if key in channel_commentary:
        return JSONResponse(channel_commentary[key].get_status())
    base = commentary_engine.get_status()
    base["channels"] = {k: p.get_status() for k, p in channel_commentary.items()}
    return JSONResponse(base)


@app.post("/api/commentary/prewarm")
async def prewarm_commentary(max_items: int = 8, match: str = "") -> JSONResponse:
    warmed = 0
    for _, pipe in _resolve_commentary_pipelines(match):
        warmed += await pipe.prewarm_assets(max_items=max_items)
    return JSONResponse({"status": "warmed", "clips": warmed})


@app.get("/api/commentary/voice")
async def get_active_voice() -> JSONResponse:
    return JSONResponse(
        {
            "host_reference_id": os.getenv("FISH_REFERENCE_ID", ""),
            "expert_reference_id": os.getenv("FISH_EXPERT_REFERENCE_ID", ""),
        }
    )


@app.post("/api/commentary/voice")
async def set_host_voice(body: dict[str, str]) -> JSONResponse:
    ref_id = (body.get("reference_id") or "").strip()
    if not ref_id:
        raise HTTPException(status_code=400, detail="Missing 'reference_id'")
    os.environ["FISH_REFERENCE_ID"] = ref_id
    env_path = Path(__file__).resolve().parents[2] / ".env"
    if env_path.exists():
        lines = env_path.read_text(encoding="utf-8").splitlines()
        out = [
            f"FISH_REFERENCE_ID={ref_id}" if l.startswith("FISH_REFERENCE_ID=") else l
            for l in lines
        ]
        if not any(l.startswith("FISH_REFERENCE_ID=") for l in out):
            out.append(f"FISH_REFERENCE_ID={ref_id}")
        env_path.write_text("\n".join(out) + "\n", encoding="utf-8")
    return JSONResponse({"status": "updated", "host_reference_id": ref_id})


@app.post("/api/commentary/speak")
async def speak_commentary(body: dict[str, str]) -> JSONResponse:
    global clip_counter
    text = (body.get("text") or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Missing 'text'")
    audio_bytes = await synthesize_fish_audio(text, speaker="expert")
    audio_url = None
    if audio_bytes:
        clip_counter += 1
        commentary_clips[clip_counter] = audio_bytes
        audio_url = f"/api/commentary/audio/{clip_counter}"
    await manager.broadcast_text(
        json.dumps({"type": "commentary", "speaker": "expert", "text": text, "audio_url": audio_url})
    )
    return JSONResponse({"text": text, "audio_url": audio_url})


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket, match: str = "") -> None:
    key = match.strip().lower()
    channel = key if key in channel_states else "default"
    await manager.connect(ws, channel=channel)
    try:
        initial = channel_states.get(channel, state)
        await ws.send_text(initial.model_dump_json())
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(ws)


class LayeredStaticFiles(StaticFiles):
    """Serve static files from ordered directories so UI v2 overrides UI v1 while sharing assets/slides."""

    def __init__(self, directories: list[Path], **kwargs: object) -> None:
        layer_dirs = [d for d in directories if d.exists()]
        primary = layer_dirs[0] if layer_dirs else directories[0]
        super().__init__(directory=str(primary), **kwargs)
        self.all_directories = [str(d) for d in layer_dirs]


def _ui_v2_entry_path() -> Path:
    for candidate in (UI_V2_DIR / "broadcast.html", UI_V2_DIR / "index.html", UI_DIR / "index.html"):
        if candidate.exists():
            return candidate
    raise HTTPException(status_code=404, detail="UI entry page not found")


def _redirect_with_query(request: Request, target_path: str) -> RedirectResponse:
    target = target_path + (f"?{request.url.query}" if request.url.query else "")
    return RedirectResponse(url=target, status_code=307)


@app.get("/ind-nz")
async def ui_ind_nz_redirect(request: Request) -> RedirectResponse:
    extra = f"&{request.url.query}" if request.url.query else ""
    return RedirectResponse(url=f"/?match=indnz{extra}", status_code=307)


@app.get("/pak-sl")
async def ui_pak_sl_redirect(request: Request) -> RedirectResponse:
    extra = f"&{request.url.query}" if request.url.query else ""
    return RedirectResponse(url=f"/?match=paksl{extra}", status_code=307)


@app.get("/")
async def ui_root() -> FileResponse:
    return FileResponse(_ui_v2_entry_path())


@app.get("/v2")
async def ui_v2_redirect(request: Request) -> RedirectResponse:
    return _redirect_with_query(request, "/v2/")


@app.get("/v2/")
async def ui_v2_root() -> FileResponse:
    return FileResponse(_ui_v2_entry_path())


@app.get("/v1")
async def ui_v1_redirect(request: Request) -> RedirectResponse:
    return _redirect_with_query(request, "/v1/")


if NEWS_DIR.exists():
    app.mount("/news-portal", StaticFiles(directory=str(NEWS_DIR), html=True), name="news-portal")
if UI_V2_DIR.exists():
    app.mount("/v2", LayeredStaticFiles([UI_V2_DIR, UI_DIR], html=True), name="ui-v2")
app.mount("/v1", StaticFiles(directory=str(UI_DIR), html=True), name="ui-v1")
app.mount("/", LayeredStaticFiles([UI_V2_DIR, UI_DIR], html=True), name="ui")
