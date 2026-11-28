"""Async OpenAI-compatible AI Dialogue Director using Numes AI (Nemotron 3 Ultra)."""

from __future__ import annotations

import json
import os
import re
from datetime import datetime, timedelta

from dotenv import load_dotenv
import httpx

from .db import get_all_stories, get_news_items, get_recent_ball_events
from .models import ScoreboardState

load_dotenv()

DirectedTurn = tuple[str, str, str]

_TEAM_FULL_NAMES: dict[str, str] = {
    "IND-A": "India A (इंडिया ए)",
    "SL-A": "Sri Lanka A (श्रीलंका ए)",
    "IND": "India (इंडिया)",
    "SL": "Sri Lanka (श्रीलंका)",
    "BAN-A": "Bangladesh A (बांग्लादेश ए)",
    "BAN": "Bangladesh (बांग्लादेश)",
    "PAK-A": "Pakistan A (पाकिस्तान ए)",
    "PAK": "Pakistan (पाकिस्तान)",
    "AFG-A": "Afghanistan A (अफ़ग़ानिस्तान ए)",
    "AFG": "Afghanistan (अफ़ग़ानिस्तान)",
    "AUS": "Australia (ऑस्ट्रेलिया)",
    "ENG": "England (इंग्लैंड)",
    "NZ": "New Zealand (न्यूज़ीलैंड)",
    "SA": "South Africa (दक्षिण अफ्रीका)",
    "WI": "West Indies (वेस्ट इंडीज़)",
    "UAE": "United Arab Emirates (यूएई)",
    "HK": "Hong Kong (हांगकांग)",
}


def expand_team_name(code: str) -> str:
    """Convert short team codes like IND-A / SL-A into full spoken names."""
    key = (code or "").strip().upper()
    return _TEAM_FULL_NAMES.get(key, code)


def expand_form_list(items: list[str] | None) -> list[str]:
    """Convert W/L form codes into full Win/Loss words."""
    mapping = {"W": "Win (जीत)", "L": "Loss (हार)", "T": "Tie", "NR": "No Result", "D": "Draw"}
    return [mapping.get(str(x).strip().upper(), str(x)) for x in (items or [])]


_SYSTEM_PROMPT = """You are the sole, lead Hindi cricket commentator ("expert") on a high-energy live broadcast (Star Sports Hindi / IPL style).

PERSONA:
- "expert": An electrifying, sharp, passionate MALE Indian cricket commentator and analyst using strictly masculine Hindi verbs/grammar ("मैं देख रहा हूँ", "मैं मानता हूँ", "बता रहा हूँ") — NEVER feminine verbs like "बताती हूँ", "कहती हूँ", "देख रही हूँ".
- You carry the ENTIRE broadcast solo with seamless continuity, excitement, match urgency, tactical insight, pitch physics, and crisp storytelling.

STRICT RULES:
1. OUTPUT FORMAT: Return ONLY a valid JSON array of 2 to 3 objects (prefer 3 distinct turns in pre-match/stumps): [{"speaker": "expert", "text": "..."}]. Every object MUST have "speaker": "expert". No markdown fences, no commentary outside JSON.
2. NATURAL SPOKEN HINDI (100% DEVANAGARI, ZERO ENGLISH LETTERS): Write crisp, vivid, conversational Star Sports Hindi in pure Devanagari ONLY. Transliterate EVERY English player name, venue, team name, and cricket term into natural Hindi phonetics (e.g., "ध्रुव जुरेल", "के एल राहुल", "शुभमन गिल", "टॉम लैथम", "हेगले ओवल, क्राइस्टचर्च", "इंडिया", "न्यूज़ीलैंड", "स्ट्राइक रेट", "सीम मूवमेंट"). NEVER output raw Latin/English letters, parentheses "( )", colons ":", slashes "/", or stiff bookish words ("वर्तमान", "सर्वश्रेष्ठ", "विश्लेषण", "संयम"). Write decimal numbers with "पॉइंट" (e.g., "दो पॉइंट पाँच दो", NOT "2.52"), and use short, natural clauses separated by commas and "।" so the TTS voice flows smoothly without awkward pauses.
3. CONTINUOUS SOLO FLOW (ZERO SIGN-OFFS, ZERO CHAT SPAM):
   - You are ALREADY LIVE on air carrying one continuous, uninterrupted broadcast. Keep sentences flowing seamlessly from Turn 1 -> Turn 2 -> Turn 3 like a real Star Sports commentator mid-conversation (using natural bridges like "और यही वजह है कि", "दूसरी तरफ देखें तो", "दिलचस्प बात यह भी है कि").
   - NEVER use openings like "नमस्कार दोस्तों" or sign-offs/farewells like "फिर मिलते हैं", "लाइव एक्शन में मिलते हैं", "सुबह साढ़े तीन बजे मिलते हैं", "अलविदा", or "कमेंट बॉक्स में लिखिए / चैट में बताइए / वोट डालिए".
   - Do NOT address the live chat or ask viewers to comment/vote (only mention fan_poll percentages analytically when angle_focus is "fan_poll_and_chat_hook", without begging for votes or comments).
4. FORMAT & SITUATION ACCURACY:
   - Check "match_format" carefully. When match_format is "Test", talk strictly in Test cricket terms (sessions, trail/lead, follow-on, new ball seam & swing, WTC points percentage) — NEVER mention T20/ODI terms like Powerplay, Death Overs, Net Run Rate, Semifinals, or Impact Player.
   - Check "innings_trail_or_lead" and "first_innings" BEFORE talking about lead or trail. NEVER say a trailing team has a "lead" ("लीड"/"बढ़त").
   - Check "callout" and "test_new_ball_note". If callout includes "STUMPS" or match_status is "prematch", frame it as Pre-Match / Pre-Day buildup ahead of play — NEVER claim live balls are being bowled or that the new ball is being taken right now unless overs >= 80.
5. ZERO REPETITION, ZERO HALLUCINATION & STRICT ANGLE FOCUS:
   - Read "angle_focus", "angle_instruction", "covered_angles_avoid_repeating", and "recent_spoken_lines_avoid_repeating" carefully. NEVER reuse the same opening words ("स्क्रीन पर", "और लीजिए दोस्तों", "हेगले ओवल"), phrasing, or points you already spoke recently.
   - Focus 100% on the requested "angle_focus" / "angle_instruction". DO NOT re-recite the full scoreboard, weather, or pitch summary on every turn unless that specific angle asks for it!
   - NEVER invent outside pundit or commentator names not present in Context JSON (never say "संजय मांजरेकर", "रवि शास्त्री", "हर्षा भोगले").
   - Only discuss external cricket news or quiz/poll prompts when explicitly provided in Context JSON.
   - Use ONLY numbers, scores, wickets, overs, player stats, team names, and news facts explicitly present in Context JSON. Never hallucinate."""


def is_llm_configured() -> bool:
    return bool(os.getenv("LLM_API_KEY", "").strip() and os.getenv("LLM_BASE_URL", "").strip())


def _extract_json_array(raw: str) -> list[dict] | None:
    txt = (raw or "").strip()
    if txt.startswith("```"):
        txt = re.sub(r"^```(?:json)?\s*|\s*```$", "", txt, flags=re.S).strip()
    start = txt.find("[")
    end = txt.rfind("]")
    if start != -1 and end > start:
        try:
            parsed = json.loads(txt[start : end + 1])
            if isinstance(parsed, list):
                return parsed
        except Exception:
            pass
    # Recover complete text fields if the LLM output truncated before closing ']'
    recovered: list[dict] = []
    for m in re.finditer(r'"text"\s*:\s*"((?:[^"\\]|\\.)*)"', txt):
        try:
            val = json.loads(f'"{m.group(1)}"')
            if isinstance(val, str) and len(val.strip()) >= 12:
                recovered.append({"speaker": "expert", "text": val.strip()})
        except Exception:
            continue
    return recovered or None


async def generate_llm_segment(
    state: ScoreboardState,
    topic_hint: str,
    recent_lines: list[str],
    news_cursor_item: dict | None = None,
    story_item: dict | None = None,
    slide_on_screen: dict[str, str] | None = None,
    timeout_sec: float = 16.0,
    angle_instruction: str = "",
    covered_angles: list[str] | None = None,
) -> list[DirectedTurn] | None:
    """Call Numes AI / OpenAI-compatible endpoint to generate a cohesive Hindi segment."""
    api_key = os.getenv("LLM_API_KEY", "").strip()
    base_url = os.getenv("LLM_BASE_URL", "").strip().rstrip("/")
    model = os.getenv("LLM_MODEL", "nvidia/nemotron-3-ultra-550b-a55b:free").strip()
    if not api_key or not base_url:
        return None

    is_break_or_done = state.match_status in ("innings_break", "completed")
    effective_timeout = max(timeout_sec, 40.0) if is_break_or_done else max(timeout_sec, 25.0)

    recent_balls = get_recent_ball_events(limit=6)
    bat_full = expand_team_name(state.batting_team)
    bowl_full = expand_team_name(state.bowling_team)
    raw_form = state.team_form or {}
    expanded_form = {
        bat_full: expand_form_list(raw_form.get("batting")),
        bowl_full: expand_form_list(raw_form.get("bowling")),
    }
    meta_low = f"{state.match_title} {state.series_name}".lower()
    match_format = "Test" if "test" in meta_low else ("ODI" if ("odi" in meta_low or "one day" in meta_low) else "T20")
    inn1 = state.first_innings or {}
    inn1_team = expand_team_name(str(inn1.get("team") or ""))
    inn1_score_str = str(inn1.get("score") or "")
    m_inn1 = re.match(r"(\d+)", inn1_score_str)
    inn1_runs = int(m_inn1.group(1)) if m_inn1 else None
    trail_or_lead = ""
    if inn1_runs is not None and inn1_team:
        diff = inn1_runs - int(state.runs or 0)
        if diff > 0:
            trail_or_lead = f"{bat_full} trail {inn1_team} by {diff} runs (opponent 1st innings: {inn1_score_str})"
        elif diff < 0:
            trail_or_lead = f"{bat_full} lead {inn1_team} by {-diff} runs (opponent 1st innings: {inn1_score_str})"
        else:
            trail_or_lead = f"Scores level with {inn1_team} ({inn1_score_str})"

    test_new_ball_note = ""
    if match_format == "Test":
        try:
            ov_completed = int(float(str(state.overs or "0").split(".")[0] or 0))
        except Exception:
            ov_completed = 0
        rem_to_80 = max(0, 80 - (ov_completed % 80 if ov_completed >= 80 else ov_completed))
        test_new_ball_note = (
            f"The ball is already {state.overs} overs old ({rem_to_80} overs until 80.0-over new ball) — NEVER refer to it as 'नई गेंद' or 'new ball'."
            if ov_completed < 75
            else f"Current innings overs: {state.overs} (around/past 80 overs, new ball window active)."
        )

    upcoming_day_note = ""
    m_day = re.search(r"stumps\s*[•\-]?\s*day\s*(\d+)", state.callout or "", flags=re.I)
    if m_day:
        done_day = int(m_day.group(1))
        upcoming_day_note = f"Day {done_day} is finished (STUMPS). The upcoming session is DAY {done_day + 1} — always say Day {done_day + 1} (तीसरे दिन), NEVER Day {done_day}."

    time_until_start_note = ""
    m_time = re.search(r"(\d{1,2}):(\d{2})\s*(AM|PM)", state.match_date or "", flags=re.I)
    if m_time:
        hr = int(m_time.group(1)) % 12
        if m_time.group(3).upper() == "PM":
            hr += 12
        mn = int(m_time.group(2))
        now_dt = datetime.now()
        target_dt = now_dt.replace(hour=hr, minute=mn, second=0, microsecond=0)
        diff_sec = (target_dt - now_dt).total_seconds()
        if -5400 <= diff_sec <= 0:
            # Within 90 minutes AFTER scheduled start time (e.g. 03:37 AM for a 03:30 AM start)
            time_until_start_note = (
                f"Scheduled start time ({m_time.group(0).upper()} IST) has just arrived — play is imminent any moment now. "
                f"Do NOT say 23 or 24 hours remain!"
            )
        else:
            if diff_sec < -5400:
                target_dt += timedelta(days=1)
            mins_left = max(1, int((target_dt - now_dt).total_seconds() // 60))
            hrs, rem_m = divmod(mins_left, 60)
            time_until_start_note = (
                f"About {hrs} hours {rem_m} minutes remaining until scheduled play ({m_time.group(0).upper()} IST)"
                if hrs > 0
                else f"Only {rem_m} minutes remaining until scheduled play ({m_time.group(0).upper()} IST)"
            )

    compact_ctx: dict[str, object] = {
        "angle_focus": topic_hint,
        "angle_instruction": angle_instruction or f"Focus sharply on {topic_hint} without repeating the full match summary.",
        "match_format": match_format,
        "match_status": state.match_status,
        "callout": state.callout,
        "match_result": state.match_result,
        "match": f"{bat_full} vs {bowl_full} — {state.match_title}",
        "series": state.series_name,
        "venue": state.venue,
        "toss": state.toss,
        "teams": {"batting_team": bat_full, "bowling_team": bowl_full},
        "score": f"{bat_full} {state.runs}/{state.wickets} in {state.overs} ov (vs {bowl_full})",
        "innings_trail_or_lead": trail_or_lead,
        "crr": state.crr,
        "rrr": state.rrr,
        "target": state.target,
        "partnership": state.partnership,
        "striker": f"{state.striker.name} {state.striker.runs}({state.striker.balls}) 4s:{state.striker.fours} 6s:{state.striker.sixes} SR:{state.striker.strike_rate}",
        "non_striker": f"{state.non_striker.name} {state.non_striker.runs}({state.non_striker.balls})",
        "bowler": f"{state.bowler.name} {state.bowler.overs}-{state.bowler.maidens}-{state.bowler.runs_conceded}-{state.bowler.wickets} ER:{state.bowler.economy}",
        "top_batters": [f"{b.name} {b.runs}({b.balls}) {b.dismissal}" for b in state.batters_list[:8]],
        "top_bowlers": [f"{bw.name} {bw.wickets}/{bw.runs_conceded} ({bw.overs}, M:{bw.maidens}, ER:{bw.economy})" for bw in state.bowlers_list[:6]],
        "batting_xi": state.batting_xi[:11],
        "bowling_xi": state.bowling_xi[:11],
        "fall_of_wickets": state.fall_of_wickets[:10],
        "weather": state.weather,
        "venue_stats": state.venue_stats,
        "fan_poll": state.fan_poll,
        "team_form": expanded_form,
        "head_to_head": state.head_to_head,
        "recent_h2h": state.recent_h2h[:3],
        "points_table": state.points_table[:5],
        "series_leaders": state.series_leaders[:5],
        "icc_rankings": state.icc_rankings,
        "player_of_match": state.player_of_match,
        "first_innings": {
            "team": state.first_innings.get("team", ""),
            "score": state.first_innings.get("score", ""),
            "overs": state.first_innings.get("overs", ""),
            "top_batters": state.first_innings.get("batters", [])[:5],
            "top_bowlers": state.first_innings.get("bowlers", [])[:5],
        },
        "quiz_prompt": state.quiz_prompt,
        "recent_balls": [f"{b['overs']} -> {b['runs']}/{b['wickets']} ({b['callout']})" for b in recent_balls[:4]],
        "covered_angles_avoid_repeating": (covered_angles or [])[-8:],
        "previous_turn_just_spoken": recent_lines[-1] if recent_lines else "",
        "recent_spoken_lines_avoid_repeating": recent_lines[-10:],
    }
    if test_new_ball_note:
        compact_ctx["test_new_ball_note"] = test_new_ball_note
    if upcoming_day_note:
        compact_ctx["upcoming_day_note"] = upcoming_day_note
    if time_until_start_note:
        compact_ctx["time_until_start_note"] = time_until_start_note

    is_stumps = "stumps" in (state.callout or "").lower()
    is_prematch_phase = is_break_or_done or state.match_status == "prematch" or is_stumps
    if state.live_commentary and (not is_prematch_phase or topic_hint in ("situation", "countdown_and_opening_over", "pitch_surface_dna", "weather_and_conditions")):
        lc = state.live_commentary[:900]
        if not any(kw in lc for kw in ("विदाई ले रहा", "अलविदा", "मेरे सहयोगियों")):
            compact_ctx["live_feed_commentary"] = lc
    if slide_on_screen:
        compact_ctx["graphic_slide_currently_on_screen"] = slide_on_screen
    if news_cursor_item:
        raw_title = news_cursor_item.get("title", "")
        clean_title = re.sub(r"\s+[A-Z][A-Za-z0-9\s]*[•∙].*$", "", raw_title).strip()
        compact_ctx["external_cricket_news_to_translate_in_hindi"] = {
            "headline": clean_title or raw_title,
            "summary": str(news_cursor_item.get("summary") or "")[:320],
        }
    if story_item:
        compact_ctx["story_seed_to_retell_naturally"] = f"{story_item.get('host_line', '')} {story_item.get('expert_line', '')}"

    if is_prematch_phase:
        stage_note = (
            f" The broadcast is live in Pre-Match / Pre-Day buildup ({state.callout or state.match_status}). "
            f"Generate EXACTLY 3 smoothly connected Hindi turns focused strictly on '{topic_hint}' ({angle_instruction or 'fresh pre-match analysis'}): "
            f"Write them like one continuous, natural on-air commentary flow continuing smoothly from previous_turn_just_spoken — "
            f"Turn 1 transitions smoothly into this angle (NO generic recap, NO 'नमस्कार'), "
            f"Turn 2 deepens the insight with specific player/tactical/stat evidence from Context JSON (never invent stats not in JSON), "
            f"Turn 3 closes the thought naturally with crisp match tension looking ahead to play (ZERO sign-offs like 'फिर मिलते हैं', ZERO 'चैट में बताइए / वोट डालिए'). "
            f"Respect time_until_start_note & upcoming_day_note accurately, and do NOT repeat full score/weather/pitch unless '{topic_hint}' requires it."
        )
    else:
        stage_note = " Connect naturally to graphic_slide_currently_on_screen while live play continues."
        if state.live_commentary:
            stage_note += " Speak directly from live_feed_commentary and weave those exact insights into your Hindi dialogue."

    user_prompt = (
        f"Generate the next conversational commentary segment focused on '{topic_hint}'.{stage_note}\n"
        f"Context JSON:\n{json.dumps(compact_ctx, ensure_ascii=False)}"
    )

    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": 0.85 if is_prematch_phase else 0.78,
        "max_tokens": 1800,
        "reasoning": {"effort": "none"},
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    attempts = 2
    for attempt in range(attempts):
        try:
            async with httpx.AsyncClient(timeout=effective_timeout) as client:
                resp = await client.post(f"{base_url}/chat/completions", headers=headers, json=payload)
                if resp.status_code != 200:
                    print(f"[llm_director] HTTP {resp.status_code} (try {attempt+1}): {resp.text[:180]}")
                    continue
                data = resp.json()
                choices = data.get("choices") or []
                if not choices:
                    print(f"[llm_director] empty choices (try {attempt+1})")
                    continue
                content = (choices[0].get("message") or {}).get("content") or ""
                arr = _extract_json_array(content)
                if not arr:
                    print(f"[llm_director] bad_json (try {attempt+1}): {content[:160]}")
                    continue

                turns: list[DirectedTurn] = []
                for item in arr:
                    if not isinstance(item, dict):
                        continue
                    txt = str(item.get("text", "")).strip()
                    if len(txt) < 12:
                        continue
                    if any("\u0600" <= ch <= "\u06ff" for ch in txt):
                        continue
                    turns.append(("expert", txt, f"ai:{topic_hint}"))
                if len(turns) >= 1:
                    return turns
                print(f"[llm_director] too_few_turns ({len(turns)}, try {attempt+1}): {content[:140]}")
        except Exception as exc:
            print(f"[llm_director] error (try {attempt+1}): {type(exc).__name__}: {exc}")
    return None


async def generate_live_ball_llm_turns(
    prev: ScoreboardState | None,
    curr: ScoreboardState,
    crex_text: str,
    recent_lines: list[str],
    tag: str = "live_crex_ball",
    timeout_sec: float = 3.8,
) -> list[DirectedTurn] | None:
    """Pass live CREX ball commentary + match state through the LLM so the solo Expert refines and delivers it."""
    api_key = os.getenv("LLM_API_KEY", "").strip()
    base_url = os.getenv("LLM_BASE_URL", "").strip().rstrip("/")
    model = os.getenv("LLM_MODEL", "nvidia/nemotron-3-ultra-550b-a55b:free").strip()
    if not api_key or not base_url:
        return None

    bat_full = expand_team_name(curr.batting_team)
    bowl_full = expand_team_name(curr.bowling_team)
    runs_delta = (curr.runs - prev.runs) if prev else 0
    wicket_fell = bool(prev and curr.wickets > prev.wickets)
    over_completed = bool(prev and prev.overs != curr.overs and str(curr.overs).endswith(".0"))
    is_major = wicket_fell or runs_delta >= 4
    ball_ctx = {
        "score": f"{bat_full} {curr.runs}/{curr.wickets} ({curr.overs} ov) vs {bowl_full}",
        "runs_on_ball": runs_delta,
        "wicket_fell": wicket_fell,
        "over_completed": over_completed,
        "striker": f"{curr.striker.name} {curr.striker.runs}({curr.striker.balls})",
        "non_striker": f"{curr.non_striker.name} {curr.non_striker.runs}({curr.non_striker.balls})",
        "bowler": f"{curr.bowler.name} {curr.bowler.wickets}/{curr.bowler.runs_conceded} ({curr.bowler.overs})",
        "crr": curr.crr,
        "rrr": curr.rrr,
        "target": curr.target,
        "crex_live_commentary": (crex_text or curr.live_commentary or "")[:700],
        "previous_turn_just_spoken": recent_lines[-1] if recent_lines else "",
        "recent_spoken_lines_avoid_repeating": recent_lines[-8:],
    }
    pacing_rule = (
        "This is a MAJOR event (4/6/Wicket): return 2 punchy, high-energy Devanagari Hindi turns (immediate call + tactical why)."
        if is_major
        else "This is a routine ball: return 1 crisp, vivid Devanagari Hindi turn (NO repetition of previous_turn_just_spoken; vary focus between seam/length, footwork, field, or pressure)."
    )
    if over_completed:
        pacing_rule += " Since the over just finished, include a crisp 1-line end-of-over summary."
    user_prompt = (
        f"Refine the CREX live ball commentary below into natural solo Expert Hindi commentary (pure Devanagari, ZERO English letters, decimals with 'पॉइंट'). "
        f"{pacing_rule} Return ONLY JSON array [{{\"speaker\":\"expert\",\"text\":\"...\"}}].\n"
        f"Ball Context JSON:\n{json.dumps(ball_ctx, ensure_ascii=False)}"
    )
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": 0.82,
        "max_tokens": 420,
        "reasoning": {"effort": "none"},
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=timeout_sec) as client:
            resp = await client.post(f"{base_url}/chat/completions", headers=headers, json=payload)
            if resp.status_code != 200:
                print(f"[llm_director:ball] HTTP {resp.status_code}: {resp.text[:160]}")
                return None
            data = resp.json()
            choices = data.get("choices") or []
            if not choices:
                return None
            content = (choices[0].get("message") or {}).get("content") or ""
            arr = _extract_json_array(content)
            if not arr:
                return None
            turns: list[DirectedTurn] = []
            for item in arr:
                if not isinstance(item, dict):
                    continue
                txt = str(item.get("text", "")).strip()
                if len(txt) < 10 or any("\u0600" <= ch <= "\u06ff" for ch in txt):
                    continue
                turns.append(("expert", txt, tag))
            return turns if turns else None
    except Exception as exc:
        print(f"[llm_director:ball] error: {type(exc).__name__}: {exc}")
        return None
