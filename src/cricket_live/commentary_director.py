"""Broadcast-grade, phase-aware Hindi Commentary Director with anti-repetition memory."""

from __future__ import annotations

import random
import re
from dataclasses import dataclass

from .db import get_all_stories, get_news_items, pick_next_story
from .llm_director import generate_live_ball_llm_turns, generate_llm_segment, is_llm_configured
from .models import ScoreboardState

# Turn tuple: (speaker: "host" | "expert", text: str, tag: str)
DirectedTurn = tuple[str, str, str]


class NoRepeatDeck:
    """Shuffled non-repeating deck across namespaces so lines never repeat back-to-back."""

    def __init__(self) -> None:
        self._pools: dict[str, list[int]] = {}
        self._last: dict[str, int] = {}

    def pick(self, namespace: str, items: list) -> object:
        if not items:
            return None
        if len(items) == 1:
            return items[0]
        deck = self._pools.get(namespace)
        if not deck or any(i >= len(items) for i in deck):
            deck = list(range(len(items)))
            random.shuffle(deck)
            last_idx = self._last.get(namespace)
            if last_idx is not None and deck[0] == last_idx and len(deck) > 1:
                deck[0], deck[-1] = deck[-1], deck[0]
            self._pools[namespace] = deck
        idx = deck.pop(0)
        self._last[namespace] = idx
        return items[idx]


@dataclass
class MatchContext:
    overs_float: float
    phase: str  # "powerplay" | "middle" | "death"
    is_chase: bool
    runs_needed: int
    balls_remaining: int
    chase_pressure: str  # "none" | "comfortable" | "tight" | "crunch"
    over_completed: bool
    striker_near_50: bool
    striker_near_100: bool


def _parse_overs(ov: str) -> float:
    try:
        parts = str(ov or "0.0").split(".")
        completed = int(parts[0] or 0)
        balls = int(parts[1] or 0) if len(parts) > 1 else 0
        return completed + min(balls, 6) / 6.0
    except Exception:
        return 0.0


def analyze_context(prev: ScoreboardState | None, curr: ScoreboardState) -> MatchContext:
    ov_f = _parse_overs(curr.overs)
    max_ov = 20 if (curr.target <= 260 and ov_f <= 20.5) else 50
    if ov_f < 6.0:
        phase = "powerplay"
    elif (max_ov == 20 and ov_f < 15.0) or (max_ov == 50 and ov_f < 38.0):
        phase = "middle"
    else:
        phase = "death"

    is_chase = bool(curr.target and curr.target > 0)
    runs_needed = max(0, (curr.target or 0) - curr.runs) if is_chase else 0
    total_balls = max_ov * 6
    bowled_balls = int(ov_f) * 6 + round((ov_f - int(ov_f)) * 6)
    balls_rem = max(0, total_balls - bowled_balls)

    pressure = "none"
    if is_chase:
        if curr.rrr >= curr.crr + 2.5 or (balls_rem <= 24 and runs_needed > balls_rem):
            pressure = "crunch"
        elif curr.rrr > curr.crr + 0.5:
            pressure = "tight"
        else:
            pressure = "comfortable"

    over_completed = False
    if prev is not None and prev.overs != curr.overs:
        over_completed = str(curr.overs).endswith(".0") or (
            curr.prev_over.over_number > prev.prev_over.over_number
        )

    sr = curr.striker.runs
    return MatchContext(
        overs_float=ov_f,
        phase=phase,
        is_chase=is_chase,
        runs_needed=runs_needed,
        balls_remaining=balls_rem,
        chase_pressure=pressure,
        over_completed=over_completed,
        striker_near_50=42 <= sr < 50,
        striker_near_100=90 <= sr < 100,
    )


def extract_crex_ball(raw: str) -> tuple[str, str]:
    """Return (ball_id e.g. '12.4', clean Hindi description)."""
    txt = (raw or "").strip()
    m = re.match(r"^(\d+\.\d+)\s+(.+)$", txt)
    if not m:
        return ("", txt[:600])
    ball_id = m.group(1)
    body = m.group(2).strip()
    # Strip trailing duplicate/noise tags if any
    body = re.sub(r"\s+(?:OUT|4s/6s|Wkt\s*#\d+).*$", "", body).strip()
    return (ball_id, body[:600])


# ---------------------------------------------------------------------------
# Rules, Science & Craft Library (Multi-sentence Expert deep-dives)
# ---------------------------------------------------------------------------
RULES_AND_CRAFT_LIBRARY: list[tuple[str, list[tuple[str, str]]]] = [
    (
        "impact_player_tactics",
        [
            ("expert", "टी20 और आधुनिक सीमित ओवर क्रिकेट में बल्लेबाज़ी की गहराई पूरी तरह बदल चुकी है। पहले छठे विकेट के बाद टीम संभलकर खेलती थी, अब नंबर आठ तक बड़े हिटर नज़र आते हैं, जिससे पार स्कोर पंद्रह से बीस रन ऊपर खिसक गया है और गेंदबाज़ों के पास हर ओवर में विकेट तलाशने के अलावा कोई विकल्प नहीं बचता।"),
        ],
    ),
    (
        "dew_and_magnus_physics",
        [
            ("expert", "शाम के मुकाबलों में जब आउटफील्ड पर ओस यानी ड्यू जमती है, तो गेंद की सिलाई यानी सीम पर हल्की नमी आ जाती है। इससे स्पिनरों की उंगलियों की ग्रिप फिसलती है और तेज़ गेंदबाज़ों का यॉर्कर स्किड होकर सीधे बल्ले के बीच में आता है, जिससे दूसरी पारी में बल्लेबाज़ी अक्सर आसान हो जाती है।"),
        ],
    ),
    (
        "cutter_vs_yorker_death",
        [
            ("expert", "डेथ ओवर्स में आजकल रफ्तार से ज़्यादा वेरिएशन काम आती है। आज के बल्लेबाज़ बैट स्पीड से एक सौ चालीस की सीधी गेंद को आसानी से स्टैंड्स में भेज देते हैं, इसलिए स्मार्ट गेंदबाज़ सीम को हल्का तिरछा पकड़कर ऑफ़-कटर या वाइड यॉर्कर डालता है ताकि गेंद रुककर आए और बल्लेबाज़ शॉट पहले पूरा कर बैठे।"),
        ],
    ),
    (
        "powerplay_vs_middle_field",
        [
            ("expert", "पावरप्ले के बाद जब पांच फील्डर तीस गज के दायरे से बाहर फैलते हैं, तो खेल की पूरी चाल बदल जाती है। सातवें ओवर से बाउंड्री निकालना कठिन हो जाता है, और पूरा मुकाबला स्ट्राइक रोटेट करने तथा बड़े पॉकेट्स ढूंढने पर आ जाता है — यहीं पर डॉट बॉल्स का दबाव विकेट दिलाता है।"),
        ],
    ),
    (
        "boundary_relay_catches",
        [
            ("expert", "आधुनिक क्रिकेट में बाउंड्री रोप पर रिले कैचिंग ने खेल का स्तर ही बदल दिया है। नियम साफ कहता है कि हवा में उछलकर गेंद पकड़ते समय खिलाड़ी का पहला संपर्क बाउंड्री के अंदर से होना चाहिए और रोप को छूने से पहले गेंद हाथ से छूट जानी चाहिए — खिलाड़ियों की एथलेटिक फिटनेस ने आज बल्लेबाज़ों के लिए हर बड़ा शॉट जोखिम भरा बना दिया है।"),
        ],
    ),
    (
        "anchor_vs_intent_paradox",
        [
            ("expert", "सीमित ओवर क्रिकेट में एंकर बल्लेबाज़ की भूमिका हमेशा पिच तय करती है। जब गेंद रुककर आ रही हो और शुरुआती विकेट गिर जाएं, तो एक शांत एंकर दूसरे छोर से पूरी पारी को बांधकर रखता है ताकि बाकी बल्लेबाज़ खुलकर खेल सकें और आखिरी दस ओवरों में तेज़ी से रन बटोर सकें।"),
        ],
    ),
    (
        "bowler_captain_angle",
        [
            ("expert", "जब किसी सेट बल्लेबाज़ को रोकना हो, तो गेंदबाज़ के साथ-साथ कप्तान की फील्ड सेटिंग आधी गेंदबाज़ी करती है। लेग-स्टंप के बाहर फील्डर सजाकर वाइड ऑफ़ यॉर्कर डालने से बल्लेबाज़ को ताकत अपनी तरफ से पैदा करनी पड़ती है, और एक तरफ सात फील्डर लॉक करके गेंदबाज़ सीधा जाल बुन सकता है।"),
        ],
    ),
]

TEST_RULES_AND_CRAFT_LIBRARY: list[tuple[str, list[tuple[str, str]]]] = [
    (
        "test_seam_channel",
        [
            ("expert", "टेस्ट क्रिकेट में ऑफ़-स्टंप के ठीक बाहर चौथे और पाँचवें स्टंप की लाइन सबसे खतरनाक होती है। जब हवा में नमी हो और पिच पर हल्की घास हो, तो तेज़ गेंदबाज़ लगातार एक ही चैनल में गेंद रखकर बल्लेबाज़ को ड्राइव के लिए ललचाते हैं और स्लिप कॉर्डन में कैच निकालते हैं।"),
        ],
    ),
    (
        "test_leaving_outside_off",
        [
            ("expert", "टेस्ट बल्लेबाज़ी में रन बनाने से भी ज़रूरी कला होती है गेंद को छोड़ना। जब नई या अस्सी ओवर के करीब की गेंद हरकत कर रही हो, तो ऑफ़-स्टंप के बाहर की गेंदों को परखकर छोड़ने से गेंदबाज़ की लय टूटती है और उसे स्टंप्स के करीब आने पर मजबूर होना पड़ता है।"),
        ],
    ),
    (
        "test_session_momentum",
        [
            ("expert", "पाँच दिन के टेस्ट मैच में हर सेशन अपने आप में एक छोटा मुकाबला होता है। अगर बल्लेबाज़ी टीम बिना ज़्यादा विकेट गंवाए एक सेशन निकाल ले, तो गेंदबाज़ थकने लगते हैं और अगले सेशन में रन बनाना अपने आप आसान हो जाता है।"),
        ],
    ),
    (
        "test_trail_and_follow_on",
        [
            ("expert", "पहली पारी में जब टीम पीछे चल रही हो, तो सबसे पहला लक्ष्य विपक्षी स्कोर के करीब पहुँचना और फॉलो-ऑन टालना होता है। निचले क्रम के बल्लेबाज़ अगर क्रीज़ पर समय बिताएं, तो एक-एक रन से दबाव धीरे-धीरे कम होने लगता है।"),
        ],
    ),
    (
        "test_soft_hands_slip",
        [
            ("expert", "उछाल और सीम वाली पिचों पर बल्लेबाज़ को हमेशा सॉफ्ट हैंड्स से डिफेंस करना पड़ता है। अगर हाथ सख्त हों तो किनारा तेज़ी से स्लिप तक जाता है, लेकिन ढीले हाथों से खेला गया डिफेंस गेंद की गति को कम कर देता है और कैच अक्सर फील्डर से पहले गिर जाता है।"),
        ],
    ),
]


# ---------------------------------------------------------------------------
# Live On-The-Spot Ball Delivery Script
# ---------------------------------------------------------------------------
def build_live_ball_turns(
    prev: ScoreboardState | None,
    curr: ScoreboardState,
    deck: NoRepeatDeck,
    last_spoken_ball_id: str = "",
) -> tuple[list[DirectedTurn], str]:
    """Generate immediate, non-repetitive live ball call + analytical follow-up."""
    if prev is None:
        return ([], last_spoken_ball_id)

    ctx = analyze_context(prev, curr)
    striker = curr.striker.name.title()
    non_striker = curr.non_striker.name.title()
    bowler = curr.bowler.name.title()
    team = _spoken_team(curr.batting_team, "बल्लेबाज़ी टीम")
    score_diff = curr.runs - prev.runs
    wicket_fell = curr.wickets > prev.wickets
    overs_changed = curr.overs != prev.overs
    last_ball = curr.curr_over.balls[-1].upper() if curr.curr_over.balls else ""

    ball_id, crex_hindi = extract_crex_ball(curr.live_commentary)
    has_hindi_text = bool(re.search(r"[\u0900-\u097F]", crex_hindi or ""))
    fresh_crex = bool(crex_hindi and ((ball_id and ball_id != last_spoken_ball_id) or (not ball_id and crex_hindi[:80] != last_spoken_ball_id)))
    crex_key = ball_id or (crex_hindi[:80] if crex_hindi else "")

    striker = _spoken_player(curr.striker.name)
    non_striker = _spoken_player(curr.non_striker.name)
    bowler = _spoken_player(curr.bowler.name)

    # 1. WICKET — Accordion escalation + multi-sentence Expert tactical analysis
    if wicket_fell or (overs_changed and last_ball == "W"):
        if fresh_crex:
            call_line = f"बड़ा झटका! {crex_hindi} स्कोर अब {team} का {curr.runs} पर {curr.wickets}।"
        else:
            call_line = deck.pick(
                "wicket_host",
                [
                    f"आउट! ज़बरदस्त सफलता {bowler} को! {team} ने अपना बड़ा विकेट गंवा दिया है, स्कोर {curr.runs} पर {curr.wickets}।",
                    f"विकेट गिरता हुआ! {bowler} की सटीक लाइन ने बल्लेबाज़ को छका दिया — {team} अब {curr.overs} ओवर में {curr.runs} पर {curr.wickets}।",
                    f"कमाल की गेंद और पवेलियन लौटना होगा! {bowler} ने साझेदारी तोड़ दी है, {team} {curr.runs} पर {curr.wickets}।",
                ],
            )
        expert_line = deck.pick(
            "wicket_expert",
            [
                f"अरे भाई, यही दबाव की जीत है! {bowler} पिछले कुछ गेंदों से लगातार लाइन बदलकर बल्लेबाज़ को फंसाने की कोशिश कर रहे थे, और इस बार सीधा जाल में फंस गए। अब नए बल्लेबाज़ पर तुरंत सेट होने का भारी दबाव रहेगा।",
                f"क्या सटीक लेंथ पकड़ी {bowler} ने! टी20 में जब आप बल्लेबाज़ के आर्क से थोड़ा दूर या रफ्तार बदलकर डालते हैं, तो शॉट कंट्रोल करना नामुमकिन हो जाता है। ड्रेसिंग रूम में इस वक्त हलचल तेज़ होगी।",
                f"यह विकेट पूरे मैच का मोमेंटम मोड़ सकता है! {team} ने {curr.wickets} विकेट गंवा दिए हैं, अब क्रीज़ पर मौजूद जोड़ी को पहले कुछ गेंदें संभलकर खेलनी होंगी ताकि पारी दोबारा पटरी पर आ सके।",
            ],
        )
        turns: list[DirectedTurn] = [
            ("expert", call_line, "live_wicket"),
            ("expert", expert_line, "live_wicket_analysis"),
        ]
        if ctx.over_completed:
            turns.append(
                (
                    "expert",
                    f"और इसी के साथ ओवर भी समाप्त — {curr.prev_over.over_number} ओवर में आए सिर्फ {curr.prev_over.total} रन।",
                    "over_recap",
                )
            )
        return (turns, crex_key or last_spoken_ball_id)

    # 2. SIX — Crowd escalation + dynamic reaction
    if score_diff >= 6 or (overs_changed and last_ball == "6"):
        if fresh_crex:
            call_line = f"गगनचुंबी छक्का! {crex_hindi} {team} पहुँचा {curr.runs} पर {curr.wickets}!"
        else:
            call_line = deck.pick(
                "six_host",
                [
                    f"छक्का! {striker} का करारा प्रहार और गेंद सीधा दर्शकों के बीच जा गिरी! {team} {curr.runs} पर {curr.wickets}।",
                    f"क्या ज़ोरदार हिट {striker} के बल्ले से! {bowler} की गेंद को मैदान के पार भेज दिया — पूरे छह रन!",
                    f"सीधा स्टैंड्स में! {striker} ने खुलकर हाथ खोले हैं और पूरे स्टेडियम में शोर गूंज उठा है!",
                ],
            )
        expert_line = deck.pick(
            "six_expert",
            [
                f"ओहोहो, बल्ले से आवाज़ सुनी? एकदम बीचों-बीच कनेक्ट हुई गेंद! जब {striker} इतनी जल्दी लेंथ पढ़ लेते हैं, तो गेंदबाज़ के लिए कोई भी बाउंड्री बड़ी नहीं बचती।",
                f"शानदार बैट स्विंग! गेंद थोड़ा स्लॉट में मिली और {striker} ने फ्रंट फुट क्लियर करके सीधा लॉफ्ट कर दिया — यही आधुनिक पावर-हिटिंग की पहचान है।",
                f"इस छक्के ने {bowler} की पूरी लय हिला दी है! अब अगले दो गेंदों पर कप्तान को फील्डिंग बदलने पर मजबूर होना पड़ेगा।",
            ],
        )
        return ([("expert", call_line, "live_six"), ("expert", expert_line, "live_six_analysis")], crex_key or last_spoken_ball_id)

    # 3. FOUR — Sharp boundary call + technical praise
    if score_diff == 4 or (overs_changed and last_ball == "4"):
        if fresh_crex:
            call_line = f"कमाल का चौका! {crex_hindi} स्कोर {curr.runs} पर {curr.wickets}।"
        else:
            call_line = deck.pick(
                "four_host",
                [
                    f"चौका! {striker} ने फील्डरों के बीच से शानदार गैप निकाला — चार रन और स्कोर {curr.runs} पर {curr.wickets}।",
                    f"बेहतरीन टाइमिंग! {striker} के बल्ले से क्लासिक शॉट, गेंद गोली की रफ्तार से सीमा रेखा के पार!",
                    f"चार रन {striker} के खाते में! {bowler} की गेंद पर ज़ोर से नहीं बल्कि नज़ाकत से शॉट जड़ा!",
                ],
            )
        expert_line = deck.pick(
            "four_expert",
            [
                f"वाह, इसे कहते हैं शुद्ध टाइमिंग! फील्डर हिल भी नहीं पाए — जब बल्लेबाज़ क्रीज़ पर संतुलन में होता है तो गैप अपने आप खुलते जाते हैं।",
                f"बहुत बढ़िया शॉट चयन! {striker} ने हवा में रिस्क लेने के बजाय ज़मीन के रास्ते चौका बटोरा, और इससे स्कोरबोर्ड को अच्छी गति मिली।",
            ],
        )
        return ([("expert", call_line, "live_four"), ("expert", expert_line, "live_four_analysis")], crex_key or last_spoken_ball_id)

    # 4. OVER COMPLETED — Dedicated Over-Break Recap & Tactical Shift
    if ctx.over_completed:
        ov_num = curr.prev_over.over_number
        ov_runs = curr.prev_over.total
        recap_intro = (
            f"{crex_hindi} और इसी के साथ ओवर नंबर {ov_num} पूरा हुआ!"
            if fresh_crex
            else f"ओवर नंबर {ov_num} समाप्त — इस ओवर से आए {ov_runs} रन।"
        )
        chase_note = (
            f" लक्ष्य से अब {ctx.runs_needed} रन दूर है {team}, ज़रूरी रन रेट {curr.rrr:.2f} का है।"
            if ctx.is_chase
            else f" वर्तमान रन रेट {curr.crr:.2f} पर चल रहा है।"
        )
        host_recap = f"{recap_intro} {team} का स्कोर {curr.runs} पर {curr.wickets}।{chase_note}"
        expert_shift = deck.pick(
            "over_break_expert",
            [
                f"देखो {ov_runs} रन का यह ओवर बहुत अहम रहा। {bowler} ने अभी तक {curr.bowler.overs} ओवर में {curr.bowler.wickets} विकेट लेकर जो दबाव बनाया है, अब दूसरे छोर से आने वाले गेंदबाज़ को उसका फायदा उठाना होगा। {striker} और {non_striker} के बीच {curr.partnership} की साझेदारी क्रीज़ पर टिकी हुई है।",
                f"एक दिलचस्प मोड़ पर खड़ा है मुकाबला। पिच अब थोड़ा दोहरी गति दिखा रही है, इसलिए आने वाले ओवर में जो भी तेज़ या स्पिन गेंदबाज़ आएगा, उसे कटर और लेंथ में लगातार बदलाव करना पड़ेगा। वरना {striker} जैसे बल्लेबाज़ आखिरी ओवरों में बहुत खतरनाक साबित होते हैं।",
                f"बिल्कुल संतुलित ओवर रहा। {team} जानती है कि हाथ में अभी {10 - curr.wickets} विकेट बाकी हैं, इसलिए अगले दो ओवरों में कम से कम एक बाउंड्री प्रति ओवर निकालनी ज़रूरी होगी ताकि रन गति नीचे न गिरे।",
            ],
        )
        return ([("expert", host_recap, "over_break"), ("expert", expert_shift, "over_break_tactics")], crex_key or last_spoken_ball_id)

    # 5. ROUTINE BALL / CREX LIVE DESCRIPTION (Exact CREX commentary)
    if fresh_crex:
        return ([("expert", crex_hindi, "live_crex_ball")], crex_key or last_spoken_ball_id)

    if score_diff > 0:
        line = deck.pick(
            "single_host",
            [
                f"{striker} ने हल्के हाथों से धकेलकर {score_diff} रन दौड़ लिए, स्कोर {curr.runs} पर {curr.wickets}।",
                f"अच्छी रनिंग बिटवीन द विकेट्स — {score_diff} रन के साथ {team} {curr.overs} ओवर में {curr.runs} पर {curr.wickets}।",
                f"गैप में खेलकर तेज़ी से स्ट्राइक रोटेट किया {striker} ने, {score_diff} रन और जुड़े खाते में।",
                f"समझदारी भरी बल्लेबाज़ी, बिना कोई बड़ा रिस्क लिए {score_diff} रन चुरा लिए हैं।",
            ],
        )
        return ([("expert", line, "live_run")], last_spoken_ball_id)

    if overs_changed:
        line = deck.pick(
            "dot_call",
            [
                f"{bowler} की कसी हुई गेंद, कोई रन नहीं। {team} {curr.runs} पर {curr.wickets}।",
                f"सीधा फील्डर के हाथ में शॉट, {striker} रन नहीं निकाल पाए।",
                f"बेहतरीन नियंत्रण {bowler} का, डॉट बॉल के साथ दबाव बढ़ाते हुए।",
                f"ऑफ स्टंप के पास सटीक गेंद, {striker} ने सम्मान देकर रोक दिया।",
            ],
        )
        return ([("expert", line, "live_dot")], last_spoken_ball_id)

    return ([], last_spoken_ball_id)


async def build_live_ball_turns_async(
    prev: ScoreboardState | None,
    curr: ScoreboardState,
    deck: NoRepeatDeck,
    last_spoken_ball_id: str = "",
    recent_lines: list[str] | None = None,
) -> tuple[list[DirectedTurn], str]:
    """Pass live CREX commentary + ball event through the LLM so the solo Expert refines and decides what to say."""
    fallback_turns, new_ball_id = build_live_ball_turns(prev, curr, deck, last_spoken_ball_id)
    expert_fallback = [("expert", text, tag) for _, text, tag in fallback_turns]

    if prev is None:
        return ([], last_spoken_ball_id)

    ball_id, crex_hindi = extract_crex_ball(curr.live_commentary)
    is_fresh_crex = bool(crex_hindi and ((ball_id and ball_id != last_spoken_ball_id) or (not ball_id and crex_hindi[:80] != last_spoken_ball_id)))
    crex_source = crex_hindi if is_fresh_crex else ""
    if is_llm_configured() and (crex_source or expert_fallback):
        ball_tag = expert_fallback[0][2] if expert_fallback else "live_crex_ball"
        llm_turns = await generate_live_ball_llm_turns(
            prev=prev,
            curr=curr,
            crex_text=crex_source,
            recent_lines=recent_lines or [],
            tag=ball_tag,
        )
        if llm_turns:
            return (llm_turns, new_ball_id or ball_id or last_spoken_ball_id)

    return (expert_fallback, new_ball_id)


# ---------------------------------------------------------------------------
# Continuous Between-Ball Conversational Segment Generator
# ---------------------------------------------------------------------------
def curr_wkts(state: ScoreboardState) -> int:
    return min(10, max(0, int(state.wickets or 0)))


SLIDE_SPOTLIGHT_SHOWCASE: list[tuple[str, str, str]] = [
    ("/report.html", "match_report", "Post-Match Report Banner, Both Innings Comparison, Player of the Match & Turning Points"),
    ("/story.html", "crex_news", "Studio Match Talks, Cricket Stories, News Headlines & Live Caption Board"),
    ("/audience.html", "form_h2h_poll", "Audience Zone: Fan Poll Verdict (Votes Split), Trivia Quiz & Viewer Debate Question"),
    ("/match.html", "match_summary", "Match Overview, Win Probability & Result Banner"),
    ("/leaders.html", "matchup", "Top Match Performers Leaderboard (Leading Batters & Bowlers)"),
    ("/player.html", "matchup", "Player Spotlight Card (Star Batter & Key Bowler)"),
    ("/batting.html", "matchup", "Full Batting Scorecard (Runs, Balls, 4s, 6s, Strike Rates, Dismissals)"),
    ("/bowling.html", "over_break_tactics", "Full Bowling Figures (Overs, Maidens, Runs, Wickets, Economy)"),
    ("/overs.html", "overs_fow", "Over-by-Over Ball Progression & Fall of Wickets"),
    ("/partnership.html", "situation", "Batting Partnerships & Wicket Timeline"),
    ("/milestone.html", "milestone", "50 / 100 / 150 / 200 Milestone Watch & Top Scorers"),
    ("/runrate.html", "runrate", "Boundaries Analytics (4s vs 6s Runs & Scoring Rate)"),
    ("/projected.html", "situation", "Projected Score Run-Rate Matrix & Live Fan Poll"),
    ("/pitch.html", "pitch_weather", "Pitch Report, Weather Conditions, Pace vs Spin Split & Toss"),
    ("/form.html", "form_h2h_poll", "Last-5 Match Form Streaks, Comparison & Recent H2H Results"),
    ("/points.html", "points_series", "Tournament Points Table (Standings, NRR, Pts) & Series Key Stats"),
    ("/rankings.html", "icc_rankings", "ICC Men's ODI & T20I Team Rankings & Top Ranked Players"),
    ("/versus.html", "form_h2h_poll", "Team vs Team Showdown Graphic & Head-to-Head"),
    ("/info.html", "crex_news", "Match Venue, Series Info, Weather & Latest Cricket News"),
    ("/break.html", "db_story", "Studio Break Screen & Dressing Room Cricket Stories"),
    ("/news.html", "crex_news", "Live Cricket Newsroom & Breaking Headlines Discussion"),
    ("/other_matches.html", "points_series", "Around The Grounds: Other Tournament Matches & Standings"),
    ("/stories_hub.html", "db_story", "Dressing Room Chronicles & Bite-Sized Cricket Stories"),
    ("/experience.html", "rules_craft", "Expert Dugout: Captain's Field Radar & Tactical Match Craft"),
    ("/stats_deep.html", "situation", "Deep Stats Lab: Phase-by-Phase Scoring & Pace vs Spin Analytics"),
]

PREMATCH_SLIDE_SHOWCASE: list[tuple[str, str, str]] = [
    ("/prematch.html", "form_h2h_poll", "Pre-Match Show Hub, Match Countdown, Form & Talking Points"),
    ("/toss.html", "pitch_weather", "Toss Center: Coin Toss Status, Venue Toss Bias & Captains at the Middle"),
    ("/key_battles.html", "matchup", "Key Player Battles: Sooryavanshi vs Samarakoon, Tilak vs Viyaskanth, Rinku vs Sahan"),
    ("/road_to_semi.html", "points_series", "Road to the Semi-Final: IND-A Firepower vs Unbeaten SL-A Group A Toppers"),
    ("/players_to_watch.html", "matchup", "Players to Watch: X-Factor Spotlight Across Both Semi-Final Squads"),
    ("/predictions.html", "form_h2h_poll", "Match Predictions: Win Probability, Live Fan Poll & Matchday Broadcast Schedule"),
    ("/comparison.html", "form_h2h_poll", "Team Radar: Win%, Avg Score, Highest Total & Key Players to Watch"),
    ("/pitch.html", "pitch_weather", "Doha Pitch Report, Weather Conditions & 50/50 Pace vs Spin Split"),
    ("/playing11.html", "matchup", "Official Squads & Probable Playing XI Lineups"),
    ("/form.html", "form_h2h_poll", "Last-5 Match Form Streaks & Head-to-Head Rivalry"),
    ("/points.html", "points_series", "Asia Cup Rising Stars 2026 Points Table & Net Run Rate"),
    ("/news.html", "crex_news", "Live Cricket Newsroom & Breaking Tournament Headlines"),
    ("/other_matches.html", "points_series", "Around The Grounds: Recent Tournament Results & Standings"),
    ("/stories_hub.html", "db_story", "Dressing Room Small Stories & Iconic Cricket Moments"),
    ("/experience.html", "rules_craft", "Expert Dugout: Knockout Field Radar & Tactical Craft"),
    ("/stats_deep.html", "pitch_weather", "Deep Stats Lab: Phase Run Rates & Venue Scoring Averages"),
    ("/audience.html", "form_h2h_poll", "Audience Zone: Live Fan Poll & Debate"),
    ("/versus.html", "form_h2h_poll", "Matchday Showdown Poster: IND-A vs SL-A"),
]


def _has_toss_result(toss_text: str) -> bool:
    t = (toss_text or "").upper()
    return any(k in t for k in ("WON THE TOSS", "CHOSE", "ELECTED", "OPTED"))


PREMATCH_SLIDE_CATALOG: list[dict[str, object]] = [
    {
        "url": "/final_preview.html",
        "topic": "final_preview",
        "title": "PAK-A vs SL-A Grand Final Preview",
        "description": "Grand Final preview slide showing Pakistan A vs Sri Lanka A captains Abdul Samad and Pavan Rathnayake, Doha stadium venue, Sunday 3:30 PM start, and Head-to-Head 1-0 PAK-A.",
        "stories": [
            "स्क्रीन पर ग्रैंड फ़ाइनल प्रीव्यू स्लाइड है, जहाँ कल रविवार साढ़े तीन बजे दोहा में पाकिस्तान ए और श्रीलंका ए के बीच एशिया कप राइज़िंग स्टार्स का महामुकाबला खेला जाएगा। अब्दुल समद की आक्रामक टीम और पवन रत्नायके की अजेय श्रीलंका ए आमने-सामने होंगी।",
            "दोहा के वेस्ट एंड पार्क स्टेडियम में कल ट्रॉफी की जंग होगी। पाकिस्तान ए सेमीफ़ाइनल में बांग्लादेश ए को पाँच विकेट से हराकर पूरे जोश में है, जबकि श्रीलंका ए ने अब तक टूर्नामेंट में एक भी मैच नहीं हारा है।",
        ],
    },
    {
        "url": "/road_to_final_pak.html",
        "topic": "road_to_final_pak",
        "title": "Pakistan A Road to the Final",
        "description": "Slide featuring Pakistan A semi-final heroes Hasan Nawaz (62*), Shahzaib Khan, Sufyan Moqim (10 wickets), and recent form W-W-W-W-L.",
        "stories": [
            "इस स्लाइड पर पाकिस्तान ए का फ़ाइनल तक का सफ़र दिख रहा है। सेमीफ़ाइनल में बांग्लादेश ए के खिलाफ दो सौ तैंतीस रन का पीछा करते हुए हसन नवाज़ ने नाबाद बासठ रन और शाहज़ेब खान ने अर्धशतक जड़कर पाँच विकेट से शानदार जीत दिलाई थी।",
            "पाकिस्तान ए ने पिछले पाँच में से चार मुकाबले जीते हैं और उनकी सबसे बड़ी ताक़त रहे हैं स्पिनर सुफ़ियान मोक़ीम, जो दस विकेट लेकर टूर्नामेंट के नंबर एक गेंदबाज़ बने हुए हैं।",
        ],
    },
    {
        "url": "/road_to_final_sl.html",
        "topic": "road_to_final_sl",
        "title": "Sri Lanka A Road to the Final",
        "description": "Slide highlighting Sri Lanka A's unbeaten group run (3W-0L, +2.512 NRR), Pavan Rathnayake, Lasith Croospulle, Nishan Madushka, and Viyaskanth.",
        "stories": [
            "स्क्रीन पर श्रीलंका ए की अजेय यात्रा नज़र आ रही है। पवन रत्नायके की कप्तानी में टीम ने ग्रुप स्टेज के तीनों मैच जीते और प्लस दो पॉइंट पाँच एक दो का दमदार नेट रन रेट हासिल किया।",
            "श्रीलंका ए के पास लसिथ क्रूसपुल्ले और निशान मदुश्का की ठोस ओपनिंग जोड़ी है, और उनके गेंदबाज़ हर विपक्षी बल्लेबाज़ी को बीच के ओवरों में बाँधने में माहिर हैं।",
        ],
    },
    {
        "url": "/captain_duel.html",
        "topic": "captain_duel",
        "title": "Captains Face-Off: Abdul Samad vs Pavan Rathnayake",
        "description": "Side-by-side comparison of Pakistan A captain Abdul Samad (aggressive finisher) and Sri Lanka A captain Pavan Rathnayake (calm anchor).",
        "stories": [
            "यह स्लाइड दोनों कप्तानों की टक्कर दिखा रही है, एक तरफ़ पाकिस्तान ए के कप्तान अब्दुल समद जो तेज़ फ़िनिशिंग और आक्रामक फ़ैसलों के लिए जाने जाते हैं, और दूसरी तरफ़ श्रीलंका ए के शांत कप्तान पवन रत्नायके।",
            "कल फ़ाइनल में कप्तानी की असली परीक्षा ओवर पंद्रह से पैंतीस के बीच होगी, जब दोनों कप्तान अपने मुख्य स्पिनरों को किस तरह रोटेट करते हैं यही मैच की दिशा तय करेगा।",
        ],
    },
    {
        "url": "/opener_clash.html",
        "topic": "opener_clash",
        "title": "Openers Powerplay Clash",
        "description": "Openers slide showcasing Rohail Nazir & Hasan Nawaz vs Lasith Croospulle & Nishan Madushka for Overs 1-10.",
        "stories": [
            "पावरप्ले ओपनर्स की स्लाइड पर नज़र डालें तो पाकिस्तान ए के लिए रोहेल नज़ीर और हसन नवाज़, जबकि श्रीलंका ए के लिए लसिथ क्रूसपुल्ले और निशान मदुश्का पारी की शुरुआत करेंगे।",
            "पचास ओवर के फ़ाइनल में पहले दस ओवर में पचपन से पैंसठ रन बिना ज़्यादा विकेट गंवाए बनाना बेहद ज़रूरी होगा, क्योंकि नई गेंद दोहा की लाइट्स में हल्की हरकत ज़रूर करती है।",
        ],
    },
    {
        "url": "/middle_order_battle.html",
        "topic": "middle_order_battle",
        "title": "Middle-Order Engine Room",
        "description": "Overs 11-40 middle-order comparison featuring Farhan Yousaf, Haider Ali vs Nipun Dhananjaya, Janith Liyanage.",
        "stories": [
            "मिडल ऑर्डर स्लाइड बताती है कि ओवर ग्यारह से चालीस के बीच असली शतरंज खेला जाएगा। पाकिस्तान ए की उम्मीदें फरहान यूसुफ और हैदर अली पर टिकी हैं, जो स्पिन के खिलाफ तेज़ी से स्ट्राइक रोटेट करते हैं।",
            "वहीं श्रीलंका ए के पास निपुन धनंजय और जनिथ लियानगे जैसे संयमित बल्लेबाज़ हैं, जो दबाव में पारी को संभालकर आखिरी दस ओवरों के लिए मंच तैयार करते हैं।",
        ],
    },
    {
        "url": "/pace_attack.html",
        "topic": "pace_attack",
        "title": "New-Ball Pace Threat",
        "description": "Pace bowling slide featuring Ali Raza, Ahmed Daniyal vs Lahiru Samarakoon, Garuka Sanketh and Doha's 50% pace wicket share.",
        "stories": [
            "तेज़ गेंदबाज़ी की इस स्लाइड में दोहा के आँकड़े साफ़ दिख रहे हैं, यहाँ पचास प्रतिशत विकेट पेसर्स के खाते में गए हैं। पाकिस्तान ए के पास अली रज़ा और अहमद दानियाल की तेज़ रफ्तार है।",
            "उधर श्रीलंका ए के लिए लहिरु समरकून और गरुका संकेथ नई गेंद से स्विंग और डेथ ओवर्स में स्लोअर कटर से बल्लेबाज़ों की परीक्षा लेंगे।",
        ],
    },
    {
        "url": "/spin_trap.html",
        "topic": "spin_trap",
        "title": "Spin Wizards & Middle-Over Choke",
        "description": "Spin bowling slide showcasing Sufyan Moqim (10 wkts), Maaz Sadaqat vs Vijayakanth Viyaskanth, Wanuja Sahan (50% spin wicket share).",
        "stories": [
            "स्पिन ट्रैप स्लाइड पर दोनों टीमों के सबसे बड़े मैच विनर्स हैं। दोहा में पचास प्रतिशत विकेट स्पिनर्स को मिले हैं, और पाकिस्तान ए के पास दस विकेट ले चुके सुफ़ियान मोक़ीम हैं।",
            "दूसरी तरफ़ श्रीलंका ए के लेग-स्पिनर विजयकांत वियासकांत और वानुजा सहन रन गति पर पूरी तरह ब्रेक लगाने की क्षमता रखते हैं।",
        ],
    },
    {
        "url": "/wicketkeeper_spotlight.html",
        "topic": "wicketkeeper_spotlight",
        "title": "Wicketkeepers Spotlight",
        "description": "Spotlight on Rohail Nazir (PAK-A) and Nishan Madushka (SL-A) keeping up to the stumps and batting at the top.",
        "stories": [
            "विकेटकीपर्स स्पॉटलाइट में रोहेल नज़ीर और निशान मदुश्का की दोहरी भूमिका दिख रही है। दोनों खिलाड़ी न सिर्फ़ टॉप ऑर्डर में रन बनाते हैं, बल्कि स्पिनरों के सामने स्टंप के पास तेज़ ग्लववर्क भी संभालते हैं।",
            "दोहा जैसी पिच पर जहाँ गेंद हल्का रुककर आती है, वहाँ कीपर का एक तेज़ स्टंपिंग या रिव्यू फ़ैसला पूरे फ़ाइनल का रुख बदल सकता है।",
        ],
    },
    {
        "url": "/doha_weather_dew.html",
        "topic": "doha_weather_dew",
        "title": "Doha Night Weather & Dew Factor",
        "description": "Weather telemetry for West End Park Stadium, Doha (~26°C, clear skies, 1% rain, evening dew factor).",
        "stories": [
            "दोहा के मौसम की स्लाइड दिखा रही है कि कल आसमान बिल्कुल साफ़ रहेगा, तापमान छब्बीस डिग्री के करीब और बारिश की संभावना सिर्फ एक प्रतिशत है।",
            "दोपहर साढ़े तीन बजे मैच शुरू होने के बाद दूसरी पारी में लाइट्स के नीचे हल्की ओस आ सकती है, जिससे गेंद बल्ले पर ज़्यादा आसानी से आएगी और चेज़ करना फ़ायदेमंद हो सकता है।",
        ],
    },
    {
        "url": "/doha_pitch_dna.html",
        "topic": "doha_pitch_dna",
        "title": "Doha Pitch DNA & Par Score",
        "description": "Venue stats at West End Park Stadium: Avg 1st innings 268, Avg 2nd 234, Highest chased 319/7, Pace 50% / Spin 50%.",
        "stories": [
            "दोहा पिच डीएनए स्लाइड के मुताबिक यहाँ पहली पारी का औसत स्कोर दो सौ अड़सठ और दूसरी पारी का औसत दो सौ चौंतीस रहा है, जबकि हाईएस्ट चेज़ तीन सौ उन्नीस पर सात है।",
            "पिच से तेज़ गेंदबाज़ों और स्पिनरों दोनों को बराबर पचास-पचास प्रतिशत मदद मिलती है, यानी टॉस जीतकर पहले गेंदबाज़ी करने का फ़ैसला भी बावन प्रतिशत बार सफल रहा है।",
        ],
    },
    {
        "url": "/h2h_rivalry.html",
        "topic": "h2h_rivalry",
        "title": "PAK-A vs SL-A Head-to-Head Rivalry",
        "description": "Head-to-Head slide showing PAK-A leading SL-A 1-0 including the 2023 Emerging Asia Cup semi-final (322 vs 262).",
        "stories": [
            "हेड टू हेड राइवलरी स्लाइड पर नज़र डालें तो पाकिस्तान ए एक-शून्य से आगे है। साल दो हज़ार तेईस के इमर्जिंग एशिया कप सेमीफ़ाइनल में पाकिस्तान ए ने तीन सौ बाईस रन बनाकर साठ रन से जीत दर्ज की थी।",
            "अब दो हज़ार छब्बीस के फ़ाइनल में श्रीलंका ए के पास हिसाब बराबर करने और ट्रॉफी अपने नाम करने का सुनहरा मौका होगा।",
        ],
    },
    {
        "url": "/player_spotlight_moqim.html",
        "topic": "player_spotlight_moqim",
        "title": "Player Story: Sufyan Moqim (10 Wickets)",
        "description": "Player story spotlight on PAK-A left-arm wrist spinner Sufyan Moqim, leading wicket-taker of Asia Cup Rising Stars 2026 with 10 scalps.",
        "stories": [
            "इस स्लाइड पर टूर्नामेंट के सबसे सफल गेंदबाज़ सुफ़ियान मोक़ीम की कहानी है। दस विकेट के साथ मोक़ीम इस समय पूरे एशिया कप राइज़िंग स्टार्स में नंबर एक पर हैं।",
            "उनकी लेफ्ट-आर्म रिस्ट स्पिन और तेज़ गुगली बल्लेबाज़ों को क्रीज़ से बाहर निकलने पर मजबूर करती है, और कल श्रीलंका ए के मिडल ऑर्डर के खिलाफ वही सबसे बड़ा हथियार होंगे।",
        ],
    },
    {
        "url": "/player_spotlight_nawaz.html",
        "topic": "player_spotlight_nawaz",
        "title": "Player Story: Hasan Nawaz & Shahzaib Khan",
        "description": "Player story on PAK-A batters Hasan Nawaz (62*) and Shahzaib Khan who steered the semi-final chase of 233 against Bangladesh A.",
        "stories": [
            "हसन नवाज़ और शाहज़ेब खान की जोड़ी की यह कहानी पाकिस्तान ए के आत्मविश्वास को दिखाती है। सेमीफ़ाइनल में दबाव के बीच दोनों ने अर्धशतकीय पारियाँ खेलकर टीम को फ़ाइनल का टिकट दिलाया।",
            "खासकर हसन नवाज़ का स्ट्राइक रोटेशन और बड़े छक्के लगाने का अंदाज़ कल श्रीलंका ए के स्पिनरों के सामने बेहद अहम रहेगा।",
        ],
    },
    {
        "url": "/player_spotlight_rathnayake.html",
        "topic": "player_spotlight_rathnayake",
        "title": "Player Story: Pavan Rathnayake",
        "description": "Player story on Sri Lanka A captain Pavan Rathnayake guiding an unbeaten 3W-0L campaign with +2.512 NRR.",
        "stories": [
            "श्रीलंका ए के कप्तान पवन रत्नायके की कहानी शांत नेतृत्व की मिसाल है। उनकी कप्तानी में टीम ने ग्रुप स्टेज में लगातार तीन जीत और प्लस दो पॉइंट पाँच एक दो का जबरदस्त नेट रन रेट हासिल किया।",
            "नंबर तीन या चार पर रत्नायके खुद आकर पारी को जोड़ते हैं और तेज़ गेंदबाज़ी के साथ-साथ स्पिन को बड़ी खूबसूरती से खेलते हैं।",
        ],
    },
    {
        "url": "/player_spotlight_viyaskanth.html",
        "topic": "player_spotlight_viyaskanth",
        "title": "Player Story: Vijayakanth Viyaskanth & Janith Liyanage",
        "description": "Spotlight on SL-A match-winners Viyaskanth (leg-spin economy) and Janith Liyanage (seam all-rounder).",
        "stories": [
            "विजयकांत वियासकांत और जनिथ लियानगे श्रीलंका ए के संतुलन की असली रीढ़ हैं। वियासकांत अपनी सटीक लेग-स्पिन से बीच के ओवरों में रन रोकते हैं और विकेट निकालते हैं।",
            "वहीं जनिथ लियानगे गेंद और बल्ले दोनों से योगदान देते हैं, जिससे श्रीलंका ए के पास आखिरी ओवरों तक गहराई बनी रहती है।",
        ],
    },
    {
        "url": "/powerplay_blueprint.html",
        "topic": "powerplay_blueprint",
        "title": "First 10 Overs Blueprint",
        "description": "One Day tactical blueprint for Overs 1-10: two fielders outside the circle, targeting 55-65/1 without losing top-order clusters.",
        "stories": [
            "पहले दस ओवर का ब्लूप्रिंट साफ़ कहता है कि फ़ाइनल जैसे बड़े मैच में शुरुआती दो विकेट बचाकर पचपन से पैंसठ रन बनाना जीत की मज़बूत नींव रखता है।",
            "पावरप्ले में सिर्फ दो फ़ील्डर तीस गज के बाहर होते हैं, इसलिए दोनों ओपनर ड्राइव और कट शॉट्स से तेज़ शुरुआत करने की कोशिश करेंगे।",
        ],
    },
    {
        "url": "/death_overs_x_factor.html",
        "topic": "death_overs_x_factor",
        "title": "Death Overs X-Factor (Overs 41-50)",
        "description": "Final 10 overs blueprint featuring finishers Abdul Samad, Danish Aziz vs death bowlers Ali Raza and Lahiru Samarakoon.",
        "stories": [
            "आखिरी दस ओवर यानी इकतालीस से पचास ओवर फ़ाइनल का सबसे रोमांचक चरण होगा। पाकिस्तान ए के पास अब्दुल समद और दानिश अज़ीज़ जैसे बड़े हिटर हैं।",
            "लेकिन दोहा की बड़ी सीधी बाउंड्री पर अली रज़ा और लहिरु समरकून की वाइड यॉर्कर तथा धीमे कटर बल्लेबाज़ों को बड़ा शॉट खेलने से रोक सकते हैं।",
        ],
    },
    {
        "url": "/fan_poll_prediction.html",
        "topic": "fan_poll_prediction",
        "title": "Fan Poll & Final Prediction",
        "description": "Live fan poll percentages and team comparison metrics ahead of PAK-A vs SL-A Final.",
        "stories": [
            "फैन पोल और प्रेडिक्शन स्लाइड पर क्रिकेट फैंस के बीच काँटे की टक्कर दिख रही है। एक तरफ़ पाकिस्तान ए की ताबड़तोड़ बल्लेबाज़ी और रिस्ट स्पिन है, तो दूसरी तरफ़ श्रीलंका ए की अजेय लय।",
            "आँकड़ों के हिसाब से जो टीम कल बीच के ओवरों में कम डॉट बॉल्स खेलेगी और टॉस के बाद ओस का सही इस्तेमाल करेगी, वही ट्रॉफी उठाएगी।",
        ],
    },
    {
        "url": "/stream_schedule_tomorrow.html",
        "topic": "stream_schedule_tomorrow",
        "title": "Tomorrow's Final Countdown & Broadcast Schedule",
        "description": "Pre-match streaming schedule from tonight into tomorrow Sunday 3:00 PM Toss and 3:30 PM First Ball in Doha.",
        "stories": [
            "स्क्रीन पर कल के ग्रैंड फ़ाइनल का पूरा शेड्यूल है। आज रात से लेकर कल दोपहर तीन बजे के टॉस और साढ़े तीन बजे की पहली गेंद तक हमारा यह लाइव शो लगातार चलता रहेगा।",
            "हर स्लाइड के साथ हम दोनों टीमों की रणनीति, खिलाड़ियों के प्रदर्शन और दोहा के ताज़ा हालात आप तक पहुँचाते रहेंगे, तो हमारे साथ बने रहिए।",
        ],
    },
    {
        "url": "/prematch.html",
        "topic": "prematch_overview",
        "title": "Pre-Match Center & Captains",
        "description": "Pre-match overview page with team flags, captains, countdown timer, and match venue.",
        "stories": [
            "प्री-मैच सेंटर पर पाकिस्तान ए और श्रीलंका ए का पूरा मैचअप तैयार है। कल दोपहर साढ़े तीन बजे दोहा में दोनों टीमें एशिया कप राइज़िंग स्टार्स का खिताब जीतने उतरेंगी।",
        ],
    },
    {
        "url": "/playing11.html",
        "topic": "playing_squads",
        "title": "Squads & Probable Playing XI",
        "description": "Full squads for Pakistan A and Sri Lanka A showing all 15 squad members and captains/keepers.",
        "stories": [
            "दोनों टीमों के पूरे स्क्वाड आपकी स्क्रीन पर हैं। पाकिस्तान ए में अब्दुल समद, रोहेल नज़ीर, हसन नवाज़, फरहान यूसुफ और सुफ़ियान मोक़ीम जैसे मैच विनर शामिल हैं, जबकि श्रीलंका ए के पास पवन रत्नायके, क्रूसपुल्ले, मदुश्का और वियासकांत की मज़बूत टोली है।",
        ],
    },
    {
        "url": "/leaders.html",
        "topic": "series_leaders",
        "title": "Tournament Stats Leaders",
        "description": "Series leaders slide showing Most Runs, Most Wickets (Sufyan Moqim 10), Most Sixes, and Best Strike Rate.",
        "stories": [
            "टूर्नामेंट के टॉप स्टैट्स लीडर्स आपकी स्क्रीन पर हैं, जहाँ गेंदबाज़ी में पाकिस्तान ए के सुफ़ियान मोक़ीम दस विकेट लेकर सबसे आगे हैं। कल फ़ाइनल में भी सबकी निगाहें उन्हीं पर टिकी रहेंगी।",
        ],
    },
]


def _pick_prematch_slide(deck: NoRepeatDeck) -> dict[str, object]:
    return deck.pick("prematch_slide_catalog", PREMATCH_SLIDE_CATALOG)


def pick_spotlight_slide(tag: str, state: ScoreboardState, deck: NoRepeatDeck) -> str:
    """Return '/' during live ball play, or rotate showcase slides during prematch."""
    if state.match_status == "prematch":
        item = _pick_prematch_slide(deck)
        return str(item["url"])
    return "/"


def resolve_graphic_cue(
    tag: str,
    state: ScoreboardState,
    deck: NoRepeatDeck,
) -> dict[str, object]:
    """Return the exact UI v2 graphic/modal cue synchronized to a commentary turn's tag."""
    t = (tag or "").strip().lower()
    if t.startswith("live_"):
        return {"view": "scoreboard"}

    is_pre_or_stumps = _is_prematch_or_stumps(state)

    if t in (
        "prematch:start",
        "prematch:overview",
        "ai:prematch_overview",
        "ai:final_preview",
        "prematch:final_preview",
        "ai:stream_schedule_tomorrow",
        "prematch:stream_schedule_tomorrow",
        "ai:countdown_and_opening_over",
        "ai:fan_poll_and_chat_hook",
        "ai:news_desk_update",
        "ai:rivalry_and_form",
        "ai:h2h_rivalry",
        "ai:fan_poll_prediction",
        "ai:road_to_final_pak",
        "ai:road_to_final_sl",
        "seg_form",
        "seg_news",
        "seg_story",
    ):
        return {"view": "prematch"}

    if t in ("ai:captain_chess", "ai:captain_duel", "prematch:captain_duel"):
        return {"view": "toss"}

    if any(k in t for k in ("pitch", "doha_pitch_dna")):
        return {"view": "pitch"}

    if any(k in t for k in ("weather", "doha_weather_dew")):
        return {"view": "weather"}

    if any(
        k in t
        for k in (
            "session_blueprint",
            "innings_turning_points",
            "wtc_or_standings",
            "powerplay_blueprint",
            "death_overs_x_factor",
            "seg_situation",
            "seg_points",
            "seg_matchup",
        )
    ):
        has_card = bool(state.runs > 0 or state.batters_list or state.bowlers_list)
        return {"view": "scorecard"} if has_card else {"view": "prematch"}

    if any(k in t for k in ("squad_bench_and_xi", "playing_squads")):
        side = str(deck.pick("graphic_xi_side", ["batting", "bowling"]))
        return {"view": "xi", "side": side}

    if t.startswith("ai:batter_spotlight:"):
        slug = t.split("ai:batter_spotlight:", 1)[1].replace("_", " ").strip()
        cand = next(
            (b.name for b in state.batters_list if slug in b.name.lower()),
            state.striker.name or slug.upper(),
        )
        return {"view": "player", "player": cand, "team_side": "batting", "role": "BATTER"}

    if t.startswith("ai:bowler_threat:"):
        slug = t.split("ai:bowler_threat:", 1)[1].replace("_", " ").strip()
        cand = next(
            (bw.name for bw in state.bowlers_list if slug in bw.name.lower()),
            state.bowler.name or slug.upper(),
        )
        return {"view": "player", "player": cand, "team_side": "bowling", "role": "BOWLER"}

    spotlight_players = {
        "player_spotlight_moqim": ("SUFYAN MOQIM", "BOWLER"),
        "player_spotlight_nawaz": ("HASAN NAWAZ", "BATTER"),
        "player_spotlight_rathnayake": ("PAVAN RATHNAYAKE", "CAPTAIN • BATTER"),
        "player_spotlight_viyaskanth": ("VIJAYAKANTH VIYASKANTH", "BOWLER"),
    }
    for key, (pname, prole) in spotlight_players.items():
        if key in t:
            return {"view": "player", "player": pname, "role": prole}

    if "craft" in t or "seg_rule" in t:
        return {"view": "scoreboard"}

    return {"view": "prematch" if is_pre_or_stumps else "scoreboard"}


def _choose_phase_topic(state: ScoreboardState, deck: NoRepeatDeck) -> str:
    ctx = analyze_context(None, state)
    topics = ["situation", "matchup", "pitch_weather", "points_series", "form_h2h_poll", "rules_craft"]
    if ctx.chase_pressure == "crunch" or ctx.phase == "death":
        weighted = ["situation", "matchup", "pitch_weather", "points_series", "rules_craft"]
    elif ctx.phase == "powerplay":
        weighted = ["matchup", "pitch_weather", "form_h2h_poll", "rules_craft"]
    else:
        weighted = topics
    return str(deck.pick("segment_topic", weighted))


def _is_doha_final_match(state: ScoreboardState) -> bool:
    meta = f"{state.batting_team} {state.bowling_team} {state.series_name} {state.venue}".lower()
    return ("pak" in meta and "sl" in meta) or "doha" in meta


def _is_prematch_or_stumps(state: ScoreboardState) -> bool:
    return state.match_status == "prematch" or "stumps" in (state.callout or "").lower()


PREMATCH_ANGLE_CATALOG: list[tuple[str, str]] = [
    (
        "session_blueprint",
        "Break down the tactical blueprint for the upcoming opening session / first 10 overs — survival vs scoring rate, target milestones, and how the batting side must handle the opening burst without repeating weather or full score.",
    ),
    (
        "batter_spotlight",
        "Spotlight ONE specific featured batter from the lineup/crease — analyze their innings role, boundary-vs-rotation ratio, strengths, and the biggest threat they face next.",
    ),
    (
        "bowler_threat",
        "Spotlight ONE specific key bowler — analyze their spell figures, release/seam/spin weapon, and the exact plan they will use against the batters.",
    ),
    (
        "innings_turning_points",
        "Revisit how the match unfolded through fall_of_wickets and first_innings momentum shifts — which key dismissals or partnerships swung the game so far.",
    ),
    (
        "captain_chess",
        "Analyze the captain-vs-captain tactical chess match — bowling changes, field placements, follow-on/declaration or chase pacing, and toss impact.",
    ),
    (
        "pitch_surface_dna",
        "Focus ONLY on the venue pitch DNA from venue_stats (pace_pct vs spin_pct, avg_1st, avg_2nd, highest/lowest totals) — do NOT recite current match weather or full scorecard.",
    ),
    (
        "weather_and_conditions",
        "Focus ONLY on venue weather and atmospheric conditions (temperature, humidity, overcast/dew/wind) and how they affect ball movement, grip, and batting comfort.",
    ),
    (
        "wtc_or_standings",
        "Focus on tournament/WTC points table PCT math and series_leaders — what a win, draw, or loss changes in the standings.",
    ),
    (
        "rivalry_and_form",
        "Explore head_to_head, recent_h2h, and recent 5-match team_form streaks — momentum, confidence, and psychological edge.",
    ),
    (
        "squad_bench_and_xi",
        "Discuss the Playing XI combination (batting_xi and bowling_xi) — batting depth, all-rounder balance, wicketkeeper role, and bowling variety.",
    ),
    (
        "news_desk_update",
        "Translate and weave external_cricket_news_to_translate_in_hindi naturally into pre-match studio conversation, then tie the mood back to today's contest.",
    ),
    (
        "fan_poll_and_chat_hook",
        "Spotlight fan_poll percentages and quiz_prompt analytically — explain why fans are split between the two teams and what could swing the contest, without begging viewers to vote or type in chat.",
    ),
    (
        "cricket_craft_masterclass",
        "Deliver a crisp cricket craft / biomechanics insight tailored to this match's format and conditions (using story_seed_to_retell_naturally if present), tied directly to players in this match.",
    ),
    (
        "countdown_and_opening_over",
        "Build tension around time_until_start_note — paint the scene inside the dressing rooms, warm-ups, and what will happen in the very first over when play begins without any sign-off.",
    ),
]


def _pick_news_for_state(state: ScoreboardState, deck: NoRepeatDeck) -> dict | None:
    pool: list[dict] = []
    for item in (state.latest_news or []):
        if isinstance(item, dict) and item.get("title"):
            pool.append(item)
    if not pool:
        pool = get_news_items(limit=15)
    if not pool:
        return None
    picked = deck.pick("prematch_news_pool", pool)
    return picked if isinstance(picked, dict) else None


def _build_prematch_angle_plan(
    state: ScoreboardState,
    deck: NoRepeatDeck,
    *,
    is_doha_final: bool,
) -> tuple[str, str, str, dict[str, str], dict | None, dict | None]:
    """Select a diverse, non-repeating pre-match angle + optional slide, news, or story."""
    spotlight_url = "/"
    slide_meta: dict[str, str] = {
        "url": "/",
        "description": "Pre-Match Show & Buildup (Countdown, Pitch, Weather, Scorecard, Playing XI)",
    }
    news_item: dict | None = None
    story_item: dict | None = None

    if is_doha_final and state.match_status == "prematch":
        doha_angles = [
            "doha_slide_spotlight",
            "doha_slide_spotlight",
            "doha_slide_spotlight",
            "news_desk_update",
            "fan_poll_and_chat_hook",
            "captain_chess",
            "squad_bench_and_xi",
            "wtc_or_standings",
            "rivalry_and_form",
            "countdown_and_opening_over",
        ]
        chosen_mode = str(deck.pick("doha_angle_mix", doha_angles))
        if chosen_mode == "doha_slide_spotlight":
            picked_slide = _pick_prematch_slide(deck)
            topic = str(picked_slide["topic"])
            spotlight_url = str(picked_slide["url"])
            slide_meta = {
                "url": spotlight_url,
                "title": str(picked_slide["title"]),
                "description": str(picked_slide["description"]),
            }
            instruction = (
                f"Focus strictly on the slide '{picked_slide['title']}': {picked_slide['description']}. "
                f"Highlight its featured players and stats without repeating generic match boilerplate."
            )
            return (topic, instruction, spotlight_url, slide_meta, None, None)

    eligible: list[tuple[str, str]] = []
    has_innings_progress = bool(
        state.runs > 0 or state.fall_of_wickets or (state.first_innings or {}).get("score")
    )
    for angle_key, base_inst in PREMATCH_ANGLE_CATALOG:
        if angle_key == "innings_turning_points" and not has_innings_progress:
            continue
        eligible.append((angle_key, base_inst))

    angle_key, angle_inst = deck.pick("prematch_angle_catalog", eligible)

    if angle_key == "batter_spotlight":
        cand_batters = [b.name for b in state.batters_list if b.name] or [
            n for n in (state.batting_xi or [])[:5]
        ]
        if state.striker.name and state.striker.name not in cand_batters:
            cand_batters.insert(0, state.striker.name)
        if state.non_striker.name and state.non_striker.name not in cand_batters:
            cand_batters.insert(1, state.non_striker.name)
        chosen_bat = deck.pick("prematch_spotlight_batter", cand_batters) if cand_batters else state.striker.name
        angle_inst = f"Spotlight batter '{chosen_bat}' specifically: analyze their form, role in this innings, scoring pattern, and matchup ahead."
        angle_key = f"batter_spotlight:{str(chosen_bat).lower().replace(' ', '_')[:20]}"
    elif angle_key == "bowler_threat":
        cand_bowlers = [bw.name for bw in state.bowlers_list if bw.name] or [
            n for n in (state.bowling_xi or [])[-5:]
        ]
        if state.bowler.name and state.bowler.name not in cand_bowlers:
            cand_bowlers.insert(0, state.bowler.name)
        chosen_bowl = deck.pick("prematch_spotlight_bowler", cand_bowlers) if cand_bowlers else state.bowler.name
        angle_inst = f"Spotlight bowler '{chosen_bowl}' specifically: analyze their spell figures, bowling strengths, and tactical plan against the batters."
        angle_key = f"bowler_threat:{str(chosen_bowl).lower().replace(' ', '_')[:20]}"
    elif angle_key == "news_desk_update":
        news_item = _pick_news_for_state(state, deck)
        if not news_item:
            angle_key = "countdown_and_opening_over"
            angle_inst = PREMATCH_ANGLE_CATALOG[-1][1]
    elif angle_key == "cricket_craft_masterclass":
        stories = [
            s
            for s in get_all_stories()
            if (s.get("match_context") or "general") == "general"
            or ((s.get("match_context") or "").lower() in (state.series_name or "").lower())
        ]
        if stories:
            picked_story = deck.pick("prematch_story_seed", stories)
            if isinstance(picked_story, dict):
                story_item = picked_story

    return (angle_key, angle_inst, spotlight_url, slide_meta, news_item, story_item)


async def build_next_segment_async(
    state: ScoreboardState,
    deck: NoRepeatDeck,
    recent_lines: list[str] | None = None,
    recent_angles: list[str] | None = None,
) -> tuple[list[DirectedTurn], str]:
    """Generate next segment + matching spotlight slide URL using Nemotron Ultra when configured."""
    is_prematch = state.match_status == "prematch"
    is_stumps = "stumps" in (state.callout or "").lower()
    is_break_or_done = state.match_status in ("innings_break", "completed")
    is_doha = _is_doha_final_match(state)
    slide_meta: dict[str, str] | None = None
    picked_slide: dict[str, object] | None = None
    news_item: dict | None = None
    story_item: dict | None = None
    angle_inst = ""

    if is_prematch or is_stumps:
        topic, angle_inst, spotlight_url, slide_meta, news_item, story_item = _build_prematch_angle_plan(
            state,
            deck,
            is_doha_final=is_doha,
        )
        if is_doha and spotlight_url != "/":
            picked_slide = next(
                (item for item in PREMATCH_SLIDE_CATALOG if str(item.get("url")) == spotlight_url),
                None,
            )
    elif is_break_or_done:
        topic = _choose_phase_topic(state, deck)
        spotlight_url = "/"
        slide_meta = {"url": "/", "description": "Live Scoreboard & Scorecard"}
    else:
        topic = _choose_phase_topic(state, deck)
        spotlight_url = "/"
        slide_meta = {"url": "/", "description": "Live Scoreboard & Scorecard"}

    if is_llm_configured():
        llm_turns = await generate_llm_segment(
            state=state,
            topic_hint=topic,
            recent_lines=recent_lines or [],
            news_cursor_item=news_item,
            story_item=story_item,
            slide_on_screen=slide_meta,
            timeout_sec=40.0 if (is_break_or_done or is_prematch or is_stumps) else 25.0,
            angle_instruction=angle_inst,
            covered_angles=recent_angles or [],
        )
        if llm_turns:
            return (llm_turns, spotlight_url)

    if picked_slide is not None:
        stories = list(picked_slide.get("stories") or [])
        chosen = deck.pick(f"slide_story:{topic}", stories) if stories else None
        if chosen:
            return ([("expert", str(chosen), f"prematch:{topic}")], spotlight_url)

    # Deterministic fallback mapped to core 8 topics
    fallback_topic = {
        "match_report": "matchup",
        "match_summary": "situation",
        "overs_fow": "situation",
        "milestone": "matchup",
        "runrate": "situation",
        "icc_rankings": "points_series",
        "over_break_tactics": "matchup",
    }.get(topic, topic)
    turns = build_next_segment(state, deck, forced_topic=fallback_topic)
    return (turns, spotlight_url)


_HINDI_TEAM_NAMES: dict[str, str] = {
    "IND-A": "इंडिया ए",
    "SL-A": "श्रीलंका ए",
    "IND": "इंडिया",
    "NZ": "न्यूज़ीलैंड",
    "AUS": "ऑस्ट्रेलिया",
    "ENG": "इंग्लैंड",
    "SA": "साउथ अफ्रीका",
    "SL": "श्रीलंका",
    "PAK": "पाकिस्तान",
    "BAN": "बांग्लादेश",
    "AFG": "अफ़ग़ानिस्तान",
    "WI": "वेस्ट इंडीज़",
    "BAN-A": "बांग्लादेश ए",
    "PAK-A": "पाकिस्तान ए",
    "AFG-A": "अफ़ग़ानिस्तान ए",
}


_HINDI_PLAYER_NAMES: dict[str, str] = {
    "YASHASVI JAISWAL": "यशस्वी जायसवाल",
    "Y JAISWAL": "यशस्वी जायसवाल",
    "KL RAHUL": "के एल राहुल",
    "K RAHUL": "के एल राहुल",
    "DEVDUTT PADIKKAL": "देवदत्त पडिक्कल",
    "D PADIKKAL": "देवदत्त पडिक्कल",
    "SHUBMAN GILL": "शुभमन गिल",
    "S GILL": "शुभमन गिल",
    "RISHABH PANT": "ऋषभ पंत",
    "R PANT": "ऋषभ पंत",
    "DHRUV JUREL": "ध्रुव जुरेल",
    "D JUREL": "ध्रुव जुरेल",
    "WASHINGTON SUNDAR": "वॉशिंगटन सुंदर",
    "W SUNDAR": "वॉशिंगटन सुंदर",
    "ANSHUL KAMBOJ": "अंशुल कम्बोज",
    "A KAMBOJ": "अंशुल कम्बोज",
    "JASPRIT BUMRAH": "जसप्रीत बुमराह",
    "J BUMRAH": "जसप्रीत बुमराह",
    "AKASH DEEP": "आकाश दीप",
    "A DEEP": "आकाश दीप",
    "GURNOOR BRAR": "गुरनूर बराड़",
    "G BRAR": "गुरनूर बराड़",
    "TOM LATHAM": "टॉम लैथम",
    "T LATHAM": "टॉम लैथम",
    "DEVON CONWAY": "डेवोन कॉनवे",
    "D CONWAY": "डेवोन कॉनवे",
    "HENRY NICHOLLS": "हेनरी निकोल्स",
    "H NICHOLLS": "हेनरी निकोल्स",
    "RACHIN RAVINDRA": "रचिन रवींद्र",
    "R RAVINDRA": "रचिन रवींद्र",
    "DARYL MITCHELL": "डैरिल मिचेल",
    "D MITCHELL": "डैरिल मिचेल",
    "TOM BLUNDELL": "टॉम ब्लंडेल",
    "T BLUNDELL": "टॉम ब्लंडेल",
    "GLENN PHILLIPS": "ग्लेन फ़िलिप्स",
    "G PHILLIPS": "ग्लेन फ़िलिप्स",
    "NATHAN SMITH": "नाथन स्मिथ",
    "N SMITH": "नाथन स्मिथ",
    "KYLE JAMIESON": "काइल जेमीसन",
    "K JAMIESON": "काइल जेमीसन",
    "MATT HENRY": "मैट हेनरी",
    "M HENRY": "मैट हेनरी",
    "JACOB DUFFY": "जैकब डफ़ी",
    "J DUFFY": "जैकब डफ़ी",
    "ABDUL SAMAD": "अब्दुल समद",
    "A SAMAD": "अब्दुल समद",
    "HASAN NAWAZ": "हसन नवाज़",
    "H NAWAZ": "हसन नवाज़",
    "ROHAIL NAZIR": "रोहेल नज़ीर",
    "R NAZIR": "रोहेल नज़ीर",
    "SUFYAN MOQIM": "सुफ़ियान मोक़ीम",
    "S MOQIM": "सुफ़ियान मोक़ीम",
    "ALI RAZA": "अली रज़ा",
    "A RAZA": "अली रज़ा",
    "PAVAN RATHNAYAKE": "पवन रत्नायके",
    "P RATHNAYAKE": "पवन रत्नायके",
    "JANITH LIYANAGE": "जनिथ लियानगे",
    "J LIYANAGE": "जनिथ लियानगे",
    "VIJAYAKANTH VIYASKANTH": "विजयकांत वियासकांत",
    "V VIYASKANTH": "विजयकांत वियासकांत",
}


_HINDI_0_TO_99: list[str] = [
    "शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ",
    "दस", "ग्यारह", "बारह", "तेरह", "चौदह", "पंद्रह", "सोलह", "सत्रह", "अठारह", "उन्नीस",
    "बीस", "इक्कीस", "बाईस", "तेईस", "चौबीस", "पच्चीस", "छब्बीस", "सत्ताईस", "अट्ठाईस", "उनतीस",
    "तीस", "इकतीस", "बत्तीस", "तैंतीस", "चौंतीस", "पैंतीस", "छत्तीस", "सैंतीस", "अड़तीस", "उनतालीस",
    "चालीस", "इकतालीस", "बयालीस", "तैंतालीस", "चवालीस", "पैंतालीस", "छियालीस", "सैंतालीस", "अड़तालीस", "उनचास",
    "पचास", "इक्यावन", "बावन", "तिरेपन", "चौवन", "पचपन", "छप्पन", "सत्तावन", "अट्ठावन", "उनसठ",
    "साठ", "इकसठ", "बासठ", "तिरेसठ", "चौंसठ", "पैंसठ", "छियासठ", "सड़सठ", "अड़सठ", "उनहत्तर",
    "सत्तर", "इकहत्तर", "बहत्तर", "तिहत्तर", "चौहत्तर", "पचहत्तर", "छिहत्तर", "सतहत्तर", "अठहत्तर", "उनासी",
    "अस्सी", "इक्यासी", "बयासी", "तिरासी", "चौरासी", "पचासी", "छियासी", "सत्तासी", "अट्ठासी", "नवासी",
    "नब्बे", "इक्यानवे", "बानवे", "तिरानवे", "चौरानवे", "पचानवे", "छियानवे", "सत्तानवे", "अट्ठानवे", "निन्यानवे",
]


def _hindi_int(n: int) -> str:
    if n < 0:
        return f"माइनस {_hindi_int(-n)}"
    if n < 100:
        return _HINDI_0_TO_99[n]
    if n < 1000:
        h, rem = divmod(n, 100)
        return f"{_HINDI_0_TO_99[h]} सौ" + (f" {_hindi_int(rem)}" if rem else "")
    if n < 100000:
        th, rem = divmod(n, 1000)
        return f"{_hindi_int(th)} हज़ार" + (f" {_hindi_int(rem)}" if rem else "")
    lk, rem = divmod(n, 100000)
    return f"{_hindi_int(lk)} लाख" + (f" {_hindi_int(rem)}" if rem else "")


def normalize_hindi_numbers(text: str) -> str:
    """Convert ASCII integers and decimals in Hindi text into spoken Devanagari words for crisp TTS."""
    def _repl(m: re.Match) -> str:
        raw = m.group(0).replace(",", "")
        if "." in raw:
            left, right = raw.split(".", 1)
            left_w = _hindi_int(int(left)) if left else "शून्य"
            if right == "0":
                return left_w
            right_w = " ".join(_HINDI_0_TO_99[int(ch)] for ch in right if ch.isdigit())
            return f"{left_w} पॉइंट {right_w}".strip()
        return _hindi_int(int(raw))

    return re.sub(r"\b\d[\d,]*(?:\.\d+)?\b", _repl, text or "")


def _spoken_player(name: str) -> str:
    clean = re.sub(r"\((?:C|WK|VC)\)", "", str(name or ""), flags=re.I).strip()
    key = re.sub(r"\s+", " ", clean).upper()
    return _HINDI_PLAYER_NAMES.get(key, clean.title())


def _is_test_match(state: ScoreboardState) -> bool:
    meta = f"{state.match_title} {state.series_name}".lower()
    return "test" in meta


def _spoken_team(code: str, default: str = "टीम") -> str:
    key = (code or "").strip().upper()
    return _HINDI_TEAM_NAMES.get(key, code or default)


def _spoken_form(items: list[str] | None) -> str:
    mapping = {"W": "जीत", "L": "हार", "T": "टाई", "NR": "बेनतीजा", "D": "ड्रॉ"}
    return ", ".join(mapping.get(str(x).strip().upper(), str(x)) for x in (items or []))


def build_next_segment(
    state: ScoreboardState,
    deck: NoRepeatDeck,
    forced_topic: str | None = None,
    recent_lines: list[str] | None = None,
    return_slide: bool = False,
) -> list[DirectedTurn] | tuple[list[DirectedTurn], str]:
    """Generate a cohesive, natural solo Expert Hindi commentary segment (no host, no conversation)."""
    recent_prefixes = {str(ln or "").strip()[:55] for ln in (recent_lines or [])[-14:] if ln}
    if state.match_status == "prematch" and not forced_topic and _is_doha_final_match(state):
        for _ in range(len(PREMATCH_SLIDE_CATALOG)):
            picked = _pick_prematch_slide(deck)
            stories = list(picked.get("stories") or [])
            chosen = deck.pick(f"slide_story:{picked['topic']}", stories) if stories else None
            if chosen:
                txt = str(chosen)
                if txt.strip()[:55] not in recent_prefixes:
                    res = [("expert", txt, f"prematch:{picked['topic']}")]
                    return (res, str(picked["url"])) if return_slide else res
        picked = PREMATCH_SLIDE_CATALOG[0]
        res = [("expert", str(picked["stories"][0]), f"prematch:{picked['topic']}")]
        return (res, str(picked["url"])) if return_slide else res

    if forced_topic == "prematch_start" or (state.match_status == "prematch" and not forced_topic):
        team = _spoken_team(state.batting_team, "बल्लेबाज़ी टीम")
        bowl_team = _spoken_team(state.bowling_team, "गेंदबाज़ी टीम")
        striker = state.striker.name.title()
        non_striker = state.non_striker.name.title()
        is_test = _is_test_match(state)
        if is_test and "stumps" in (state.callout or "").lower():
            inn1 = state.first_innings or {}
            inn1_team = _spoken_team(str(inn1.get("team") or state.bowling_team), bowl_team)
            m_inn1 = re.match(r"(\d+)", str(inn1.get("score") or ""))
            inn1_runs = int(m_inn1.group(1)) if m_inn1 else None
            trail_clause = (
                f"{inn1_team} के {inn1_runs} रन के जवाब में {team} अभी {inn1_runs - int(state.runs or 0)} रन पीछे है"
                if inn1_runs is not None and inn1_runs > int(state.runs or 0)
                else f"{team} का स्कोर {state.wickets} विकेट पर {state.runs} रन है"
            )
            intro = (
                f"नमस्कार दोस्तों, प्री-मैच शो में आपका स्वागत है। {team} और {bowl_team} के बीच दूसरे टेस्ट के तीसरे दिन का खेल शुरू होने से पहले सारा ध्यान पिच, मौसम और पहली पारी के समीकरण पर है — "
                f"दूसरे दिन स्टंप्स तक {state.overs} ओवर में {team} का स्कोर {state.wickets} विकेट पर {state.runs} रन है और {trail_clause}। "
                f"क्रीज़ पर {striker} और {non_striker} नाबाद डटे हुए हैं, और आज सुबह साढ़े तीन बजे से पहला सत्र बेहद निर्णायक रहने वाला है।"
            )
        else:
            intro = (
                f"नमस्कार दोस्तों, प्री-मैच शो में आपका स्वागत है। आज {team} और {bowl_team} के बीच बड़े मुकाबले की शुरुआत होने जा रही है, "
                f"और टॉस से पहले हम पिच, मौसम तथा दोनों टीमों की संभावित प्लेइंग इलेवन पर नज़र डाल रहे हैं।"
            )
        res = [("expert", intro, "prematch:start")]
        return (res, "/") if return_slide else res

    candidate_topics = (
        [forced_topic]
        if forced_topic
        else [
            _choose_phase_topic(state, deck),
            "rules_craft",
            "form_h2h_poll",
            "pitch_weather",
            "points_series",
            "matchup",
            "situation",
        ]
    )
    fallback_result: list[DirectedTurn] = []
    for cand in candidate_topics:
        res = _build_next_segment_for_topic(state, deck, cand)
        if not fallback_result:
            fallback_result = res
        first_txt = (res[0][1].strip()[:55] if res else "")
        if first_txt and first_txt not in recent_prefixes:
            return (res, "/") if return_slide else res
    return (fallback_result, "/") if return_slide else fallback_result


def _build_next_segment_for_topic(
    state: ScoreboardState, deck: NoRepeatDeck, topic: str
) -> list[DirectedTurn]:
    ctx = analyze_context(None, state)
    is_test = _is_test_match(state)
    team = _spoken_team(state.batting_team, "टीम")
    bowl_team = _spoken_team(state.bowling_team, "गेंदबाज़ी टीम")
    striker = state.striker.name.title()
    non_striker = state.non_striker.name.title()
    bowler = state.bowler.name.title()
    venue = state.venue or "स्टेडियम"

    # 1. MATCH SITUATION & MILESTONE / CHASE WATCH
    if topic == "situation":
        if ctx.striker_near_50:
            return [
                ("expert", f"नज़रें इस वक्त {striker} पर टिकी हैं, जो {state.striker.runs} रन बनाकर अपने अर्धशतक से बस {50 - state.striker.runs} रन दूर हैं। {striker} ने अब तक {state.striker.fours} चौके और {state.striker.sixes} छक्के लगाए हैं, और {team} को {state.overs} ओवर में {state.runs} पर {state.wickets} के स्कोर से आगे ले जाने की ज़िम्मेदारी उन्हीं के कंधों पर है।", "seg_situation"),
            ]
        angle = deck.pick("situation_angle", ["chase_math", "wicket_depth", "projected_window"])
        if ctx.is_chase and angle == "chase_math":
            return [
                ("expert", f"समीकरण बिल्कुल साफ है, {team} को जीत के लिए {ctx.balls_remaining} गेंदों में {ctx.runs_needed} रन चाहिए। करंट रन रेट {state.crr:.2f} और रिक्वायर्ड रन रेट {state.rrr:.2f} है, ऐसे में {striker} और {non_striker} की {state.partnership} की साझेदारी इस लक्ष्य की रीढ़ बन चुकी है, जबकि {bowl_team} एक विकेट चटकाकर दबाव वापस बनाना चाहेगी।", "seg_situation"),
            ]
        if is_test:
            inn1 = state.first_innings or {}
            inn1_team = _spoken_team(str(inn1.get("team") or state.bowling_team), bowl_team)
            inn1_score_str = str(inn1.get("score") or "")
            m_inn1 = re.match(r"(\d+)", inn1_score_str)
            inn1_runs = int(m_inn1.group(1)) if m_inn1 else None
            stumps_prefix = "दिन का खेल समाप्त होने पर " if "stumps" in (state.callout or "").lower() else ""
            if inn1_runs is not None:
                diff = inn1_runs - int(state.runs or 0)
                if diff > 0:
                    trail_note = f"{inn1_team} के {inn1_runs} रन के जवाब में {team} अभी {diff} रन पीछे है"
                elif diff < 0:
                    trail_note = f"{inn1_team} के {inn1_runs} रन से {team} ने {-diff} रन की बढ़त बना ली है"
                else:
                    trail_note = f"{team} ने {inn1_team} के {inn1_runs} रन की बराबरी कर ली है"
            else:
                trail_note = f"{team} का स्कोर {state.runs} पर {state.wickets} है"

            if angle == "projected_window":
                return [
                    ("expert", f"{stumps_prefix}{trail_note}। {state.overs} ओवर में {state.runs} पर {state.wickets} के बाद क्रीज़ पर {striker} और {non_striker} के बीच {state.partnership} की साझेदारी बन चुकी है, और यहाँ से हर ओवर टिके रहना बेहद ज़रूरी है ताकि {bowl_team} के तेज़ गेंदबाज़ों का दबाव कम हो सके।", "seg_situation"),
                ]
            return [
                ("expert", f"{stumps_prefix}स्कोरबोर्ड पर {trail_note}, और हाथ में अभी {10 - curr_wkts(state)} विकेट बाकी हैं। {striker} और {non_striker} की जोड़ी क्रीज़ पर डटी हुई है, क्योंकि टेस्ट मैच में एक मज़बूत साझेदारी पूरे सेशन का रुख पलट सकती है।", "seg_situation"),
            ]
        if angle == "wicket_depth":
            return [
                ("expert", f"स्कोरकार्ड पर {team} का स्कोर {state.runs} पर {state.wickets} है, और हाथ में अभी {10 - curr_wkts(state)} विकेट बाकी हैं। {striker} और {non_striker} के बीच {state.partnership} की साझेदारी टीम को मज़बूत आधार दे रही है, जिससे आने वाले ओवरों में तेज़ी से गियर बदलने का पूरा मौका रहेगा।", "seg_situation"),
            ]
        rem_ov = max(0.0, (20.0 if ctx.overs_float <= 20.5 else 50.0) - ctx.overs_float)
        proj_curr = round(state.runs + rem_ov * state.crr)
        proj_plus = round(state.runs + rem_ov * (state.crr + 1.5))
        return [
            ("expert", f"प्रोजेक्टेड स्कोर पर नज़र डालें तो {team} इसी {state.crr:.2f} के रन रेट से करीब {proj_curr} तक पहुँच सकती है, लेकिन रफ़्तार बढ़ने पर {proj_plus} भी मुमकिन है। यही कारण है कि {bowl_team} इस समय डॉट बॉल बढ़ाकर रनों की गति पर लगाम लगाने की कोशिश कर रही है।", "seg_situation"),
        ]

    # 2. BATTER vs BOWLER MATCHUP & LEADERS
    if topic == "matchup":
        angle = deck.pick("matchup_angle", ["crex_duel", "innings_leaders", "boundary_ratio"])
        if angle == "innings_leaders":
            top_bat = max(state.batters_list, key=lambda b: b.runs, default=None)
            top_bowl = max(state.bowlers_list, key=lambda bw: (bw.wickets, -bw.runs_conceded), default=None)
            t_bat = f"{top_bat.name.title()} ({top_bat.runs} रन)" if top_bat else striker
            t_bowl = f"{top_bowl.name.title()} ({top_bowl.wickets} विकेट)" if top_bowl else bowler
            return [
                ("expert", f"इस मुकाबले के टॉप परफ़ॉर्मर्स पर नज़र डालें तो बल्लेबाज़ी में {t_bat} और गेंदबाज़ी में {t_bowl} ने सबसे गहरी छाप छोड़ी है। जब दो खिलाड़ी बेहतरीन लय में हों, तो मैच के अहम चरण में उन्हीं की टक्कर मुकाबले की दिशा तय करती है।", "seg_matchup"),
            ]
        if angle == "boundary_ratio":
            bnd_runs = state.striker.fours * 4 + state.striker.sixes * 6
            return [
                ("expert", f"{striker} की पारी का विश्लेषण करें तो उनके {state.striker.runs} रनों में से {bnd_runs} रन चौकों और छक्कों से आए हैं। बाउंड्री के साथ सिंगल-डबल निकालकर वे लगातार स्ट्राइक रोटेट कर रहे हैं, और दूसरे छोर पर {non_striker} {state.non_striker.runs} रन बनाकर बढ़िया साथ निभा रहे हैं।", "seg_matchup"),
            ]
        return [
            ("expert", f"क्रीज़ पर इस समय बेहद दिलचस्प टक्कर चल रही है — {striker} ({state.striker.runs} रन, स्ट्राइक रेट {state.striker.strike_rate:.1f}) के सामने गेंदबाज़ी पर {bowler} हैं, जिन्होंने {state.bowler.overs} ओवर में {state.bowler.runs_conceded} रन देकर {state.bowler.wickets} विकेट निकाले हैं।", "seg_matchup"),
        ]

    # 3. CREX PITCH, WEATHER & PACE vs SPIN
    if topic == "pitch_weather":
        vs = state.venue_stats or {}
        w = state.weather or {}
        angle = deck.pick("pitch_angle", ["pace_spin", "weather_dew", "venue_par"])
        if angle == "weather_dew":
            raw_temp = str(w.get("temp") or "").strip()
            safe_temp = "25°C" if not raw_temp or raw_temp.startswith("0") else raw_temp
            weather_tail = (
                "ओवरकास्ट और नमी वाले मौसम में तेज़ गेंदबाज़ों को सीम और स्विंग मूवमेंट मिलता है, जिससे बल्लेबाज़ों की कड़ी परीक्षा होती है।"
                if is_test
                else "नमी बढ़ने पर रात के मुकाबले में ओस का असर दिख सकता है, जिससे गेंद बल्ले पर थोड़ी फिसलकर आती है और बल्लेबाज़ों को शॉट खेलने में आसानी होती है।"
            )
            return [
                ("expert", f"{venue} में मौसम बिल्कुल साफ है — तापमान {safe_temp} और ह्यूमिडिटी {w.get('humidity', '68%')} के करीब है। {weather_tail}", "seg_pitch"),
            ]
        if angle == "venue_par":
            return [
                ("expert", f"{venue} के आंकड़ों में पहली पारी का औसत स्कोर {vs.get('avg_1st', 165)} और दूसरी पारी का औसत {vs.get('avg_2nd', 150)} रहा है। यहाँ {vs.get('matches', 45)} मुकाबलों में हाईएस्ट चेज़ {vs.get('highest_chased', '193/5')} रहा है, यानी अगर विकेट हाथ में रहें तो बड़े लक्ष्य का पीछा संभव है।", "seg_pitch"),
            ]
        return [
            ("expert", f"इस मैदान पर पिछले दस मैचों में तेज़ गेंदबाज़ों ने {vs.get('pace_wkts', 84)} विकेट ({vs.get('pace_pct', 59)} प्रतिशत) और स्पिनरों ने {vs.get('spin_wkts', 58)} विकेट ({vs.get('spin_pct', 41)} प्रतिशत) झटके हैं, जबकि पहले गेंदबाज़ी करने वाली टीम {vs.get('win_bowl_first', 52)} प्रतिशत मैच जीत चुकी है।", "seg_pitch"),
        ]

    # 4. CREX POINTS TABLE, SERIES LEADERS & ICC RANKINGS
    if topic == "points_series":
        pt = state.points_table or []
        sl = state.series_leaders or []
        rk = state.icc_rankings or {}
        if is_test:
            angle = deck.pick("points_angle_test", ["standings", "series_caps"])
            if angle == "series_caps" and sl:
                leader_txt = ", ".join(f"{x.get('category', '')}, {x.get('player', '').title()}, {x.get('value', '')}" for x in sl[:3])
                return [
                    ("expert", f"इस टेस्ट सीरीज़ के प्रमुख स्टैट्स लीडर्स पर नज़र डालें तो {leader_txt} सबसे आगे चल रहे हैं। जब सीरीज़ के शीर्ष खिलाड़ी लय में हों, तो विपक्षी टीम उनके खिलाफ खास रणनीति बनाकर उतरती है।", "seg_points"),
                ]
            top_teams = ", ".join(
                f"{_spoken_team(r.get('team', ''), r.get('team', ''))} {r.get('nrr', '')}"
                for r in pt[:4]
            )
            return [
                ("expert", f"वर्ल्ड टेस्ट चैंपियनशिप की पॉइंट्स टेबल में इस वक्त {top_teams or team} के बीच दिलचस्प दौड़ चल रही है। यहाँ हर टेस्ट मैच के अंक प्रतिशत यानी पीसीटी से डब्ल्यूटीसी फाइनल की राह तय होती है।", "seg_points"),
            ]
        angle = deck.pick("points_angle", ["standings", "series_caps", "icc_ladder"])
        if angle == "icc_ladder":
            odi_top = ", ".join(f"#{x.get('rank')} {x.get('team')} ({x.get('rating')})" for x in rk.get("odi_teams", [])[:3])
            t20_top = ", ".join(f"#{x.get('rank')} {x.get('team')} ({x.get('rating')})" for x in rk.get("t20_teams", [])[:3])
            return [
                ("expert", f"अंतरराष्ट्रीय क्रिकेट की आईसीसी रैंकिंग में वनडे में {odi_top or 'IND शीर्ष पर'} और टी20 में {t20_top or 'ENG और IND'} के बीच जबरदस्त होड़ है, और आजकल युवा खिलाड़ी इन्हीं मुकाबलों से सीधे नेशनल टीम में जगह बना रहे हैं।", "seg_points"),
            ]
        if angle == "series_caps":
            leader_txt = ", ".join(f"{x.get('category', '')}: {x.get('player', '').title()} ({x.get('value', '')})" for x in sl[:3])
            return [
                ("expert", f"टूर्नामेंट के प्रमुख स्टैट्स लीडर्स की सूची में इस वक्त {leader_txt or f'{striker} सबसे आगे'} छाए हुए हैं। जब लीडरबोर्ड के शीर्ष खिलाड़ी लय में हों, तो विपक्षी गेंदबाज़ उनके खिलाफ खास रणनीति बनाकर उतरते हैं।", "seg_points"),
            ]
        top_teams = ", ".join(f"{r.get('team', '')} ({r.get('pts', 0)} अंक)" for r in pt[:3])
        return [
            ("expert", f"टूर्नामेंट के पॉइंट्स टेबल में शीर्ष पर {top_teams or team} के बीच कड़ा मुकाबला चल रहा है। ऐसे में हर मैच में सिर्फ जीत ही नहीं, बल्कि नेट रन रेट भी सेमीफाइनल और फाइनल की राह तय करता है।", "seg_points"),
        ]

    # 5. CREX FORM, H2H & FAN POLL
    if topic == "form_h2h_poll":
        tf = state.team_form or {}
        fp = state.fan_poll or {}
        h2h = state.recent_h2h or []
        angle = deck.pick("form_angle", ["streak", "h2h_recap", "fan_poll"])
        if angle == "fan_poll":
            return [
                ("expert", f"लाइव फैन पोल पर अब तक {fp.get('total_votes', 207850):,} से अधिक क्रिकेट प्रेमी वोट दर्ज कर चुके हैं, जहाँ {team} को {fp.get('batting_pct', 50)} प्रतिशत और {bowl_team} को {fp.get('bowling_pct', 50)} प्रतिशत समर्थन मिला है — हालांकि एक बड़ा ओवर इस पूरे समीकरण को पलट सकता है।", "seg_form"),
            ]
        if angle == "h2h_recap" and h2h:
            last_h2h = h2h[0]
            return [
                ("expert", f"इन दोनों टीमों के पिछले आमने-सामने रिकॉर्ड हमेशा कांटे के रहे हैं — पिछली भिड़ंत में {last_h2h.get('match', '')} के दौरान {last_h2h.get('result', '')} रहा था, और आज भी वही पुरानी प्रतिद्वंद्विता मैदान पर साफ दिख रही है।", "seg_form"),
            ]
        bat_form = _spoken_form(tf.get("batting", ["W", "L"])[-5:])
        bowl_form = _spoken_form(tf.get("bowling", ["W", "W"])[-5:])
        return [
            ("expert", f"पिछले पांच मुकाबलों की फॉर्म पर नज़र डालें तो {team} का सफर {bat_form} और {bowl_team} का {bowl_form} रहा है। लगातार जीत से टीम में निडरता आती है, जबकि दबाव के क्षणों में बेसिक्स ही जीत दिलाते हैं।", "seg_form"),
        ]

    # 6. CREX NEWS DESK
    if topic == "crex_news":
        news_list = get_news_items(limit=20)
        if news_list:
            picked = deck.pick("crex_news", news_list)
            raw_title = picked["title"]
            headline = re.sub(r"\s+[A-Z][A-Za-z\s]*[•∙]\s*\d+\s+(?:HRS?|MINS?|DAYS?|WEEKS?)\s+AGO.*$", "", raw_title).strip()
            headline = headline or raw_title
            if re.search(r"[\u0900-\u097F]", headline or ""):
                return [
                    ("expert", f"मैच के बीच क्रिकेट जगत से एक बड़ी अपडेट भी सामने आ रही है — {headline}। इस तरह की खबरें टूर्नामेंट के रोमांच को और बढ़ा देती हैं, लेकिन फिलहाल मैदान पर {striker} और {non_striker} पर सभी की निगाहें टिकी हैं।", "seg_news"),
                ]

    # 7. DB STORYTELLING (Solo Expert narrative)
    if topic == "db_story":
        raw_stories = get_all_stories()
        series_low = (state.series_name or "").lower()
        all_stories = [
            s for s in raw_stories
            if (s.get("match_context") or "general") == "general"
            or ((s.get("match_context") or "").lower() in series_low)
        ] or [s for s in raw_stories if (s.get("match_context") or "general") == "general"]
        if all_stories:
            st = deck.pick("db_story", all_stories)
            expert_part = re.sub(r"^(?:बिल्कुल सही[!।,\s]*|जी हाँ[!।,\s]*|बिल्कुल[!।,\s]*|हाहा[,!\s]*|अरे बिल्कुल[!।,\s]*)", "", str(st.get("expert_line") or "")).strip()
            combined = f"{st.get('host_line', '').strip()} {expert_part}".strip()
            if combined:
                return [("expert", combined, "seg_story")]

    # 8. RULES, BIOMECHANICS & CRAFT DEEP-DIVE
    craft_pool = TEST_RULES_AND_CRAFT_LIBRARY if is_test else RULES_AND_CRAFT_LIBRARY
    rule_id, rule_turns = deck.pick("rules_craft_test" if is_test else "rules_craft", craft_pool)
    return [("expert", txt, f"seg_rule:{rule_id}") for _, txt in rule_turns]
