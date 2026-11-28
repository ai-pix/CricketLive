const pageType = document.body.dataset.page;

(function setupEmbedAndObsMode() {
  const params = new URLSearchParams(location.search);
  const isEmbed = params.get("embed") === "1" || params.get("obs") === "1" || Boolean(window.obsstudio) || window.innerWidth >= 1400;
  if (!isEmbed) return;
  document.body.classList.add("embed-mode");
  const updateScale = () => {
    const s = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    document.documentElement.style.setProperty("--embed-scale", String(s));
  };
  updateScale();
  window.addEventListener("resize", updateScale);
  document.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() === "c" && !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
      document.body.classList.toggle("embed-mode");
      updateScale();
    }
  });
})();

// Inject colorful animated graphics into the 16:9 slide frame
const frameEl = document.querySelector(".page-frame");
if (frameEl && pageType !== "versus") {
  const bgMap = {
    batting: "/assets/stadium_bg.jpg",
    bowling: "/assets/stadium_bg.jpg",
    overs: "/assets/stadium_bg.jpg",
    match: "/assets/stadium_bg.jpg",
    playing11: "/assets/stadium_bg.jpg",
    info: "/assets/stadium_bg.jpg",
    partnership: "/assets/stadium_bg.jpg",
    player: "/assets/trophy_bg.jpg",
    break: "/assets/trophy_bg.jpg",
    leaders: "/assets/trophy_bg.jpg",
    toss: "/assets/trophy_bg.jpg",
    players_to_watch: "/assets/trophy_bg.jpg",
    key_battles: "/assets/stadium_bg.jpg",
    road_to_semi: "/assets/stadium_bg.jpg",
    predictions: "/assets/stadium_bg.jpg",
  };
  const bgImg = document.createElement("img");
  bgImg.className = "slide-bg-art";
  bgImg.src = bgMap[pageType] || "/assets/stadium_bg.jpg";
  bgImg.alt = "";
  frameEl.prepend(bgImg);

  if (["player", "bowling", "overs", "partnership", "break"].includes(pageType)) {
    const heroImg = document.createElement("img");
    heroImg.className = "slide-hero-art";
    heroImg.src = "/assets/cricket_action.jpg";
    heroImg.alt = "";
    frameEl.appendChild(heroImg);
  }
}

function updateHeader(data) {
  const teamEl = document.getElementById("pillTeam");
  const scoreEl = document.getElementById("pillScore");
  const oversEl = document.getElementById("pillOvers");
  if (teamEl) teamEl.textContent = `${data.batting_team} vs ${data.bowling_team}`;
  if (data.match_status === "prematch" && Number(data.runs) === 0 && String(data.overs) === "0.0") {
    if (scoreEl) scoreEl.textContent = (pageType === "toss") ? "TOSS" : "PRE-MATCH";
    if (oversEl) oversEl.textContent = data.match_date || "LIVE COVERAGE";
    return;
  }
  if (scoreEl) scoreEl.textContent = `${data.runs}/${data.wickets}`;
  if (oversEl) oversEl.textContent = `OVERS ${data.overs}`;
}

let PLAYER_IMAGE_DB = {};
let __latestPageData = null;

const PLAYER_PHOTO_MAP = {
  "AFIF HOSSAIN": "/assets/players/real/afif_hossain.png?v=58",
  "A HOSSAIN": "/assets/players/real/afif_hossain.png?v=58",
  "MAHMUDUL HASAN JOY": "/assets/players/real/mahmudul_hasan_joy.png?v=58",
  "M H JOY": "/assets/players/real/mahmudul_hasan_joy.png?v=58",
  "SABBIR RAHMAN": "/assets/players/real/sabbir_rahman.png?v=58",
  "S RAHMAN": "/assets/players/real/sabbir_rahman.png?v=58",
  "MAHIDUL ISLAM ANKON": "/assets/players/real/mahidul_islam_ankon.png?v=58",
  "M I ANKON": "/assets/players/real/mahidul_islam_ankon.png?v=58",
  "RAKIBUL HASAN": "/assets/players/real/rakibul_hasan.png?v=58",
  "R HASAN": "/assets/players/real/rakibul_hasan.png?v=58",
  "IQBAL HOSSAIN EMON": "/assets/players/real/iqbal_hossain_emon.png?v=58",
  "I H EMMON": "/assets/players/real/iqbal_hossain_emon.png?v=58",
  "ROHAIL NAZIR": "/assets/players/real/rohail_nazir.png?v=58",
  "R NAZIR": "/assets/players/real/rohail_nazir.png?v=58",
  "FARHAN YOUSAF": "/assets/players/real/farhan_yousaf.png?v=58",
  "F YOUSAF": "/assets/players/real/farhan_yousaf.png?v=58",
  "ALI RAZA": "/assets/players/real/ali_raza.png?v=58",
  "A RAZA": "/assets/players/real/ali_raza.png?v=58",
  "ABDUL SAMAD": "/assets/players/real/abdul_samad.png?v=58",
  "A SAMAD": "/assets/players/real/abdul_samad.png?v=58",
  "HASAN NAWAZ": "/assets/players/real/hasan_nawaz.png?v=58",
  "H NAWAZ": "/assets/players/real/hasan_nawaz.png?v=58",
  "HAIDER ALI": "/assets/players/real/haider_ali.png?v=58",
  "H ALI": "/assets/players/real/haider_ali.png?v=58",
  "SHAMYL HUSSAIN": "/assets/players/real/shamyl_hussain.png?v=58",
  "S HUSSAIN": "/assets/players/real/shamyl_hussain.png?v=58",
  "SHAHZAIB KHAN": "/assets/players/real/shahzaib_khan.png?v=58",
  "S KHAN": "/assets/players/real/shahzaib_khan.png?v=58",
  "MAAZ SADAQAT": "/assets/players/real/maaz_sadaqat.png?v=58",
  "M SADAQAT": "/assets/players/real/maaz_sadaqat.png?v=58",
  "MUHAMMAD IMRAN RANDHAWA": "/assets/players/real/mohammad_imran_randhawa.png?v=58",
  "M I RANDHAWA": "/assets/players/real/mohammad_imran_randhawa.png?v=58",
  "DANISH AZIZ": "/assets/players/real/danish_aziz.png?v=58",
  "D AZIZ": "/assets/players/real/danish_aziz.png?v=58",
  "SAAD MASOOD": "/assets/players/real/saad_masood.png?v=58",
  "S MASOOD": "/assets/players/real/saad_masood.png?v=58",
  "SUFYAN MOQIM": "/assets/players/real/sufyan_moqim.png?v=58",
  "S MOQIM": "/assets/players/real/sufyan_moqim.png?v=58",
  "AHMED DANIYAL": "/assets/players/real/ahmed_daniyal.png?v=58",
  "A DANIYAL": "/assets/players/real/ahmed_daniyal.png?v=58",
  "LASITH CROOSPULLE": "/assets/players/real/lasith_croospulle.png?v=65",
  "L CROOSPULLE": "/assets/players/real/lasith_croospulle.png?v=65",
  "NISHAN MADUSHKA": "/assets/players/real/nishan_madushka.png?v=65",
  "N MADUSHKA": "/assets/players/real/nishan_madushka.png?v=65",
  "PAVAN RATHNAYAKE": "/assets/players/real/pavan_rathnayake.png?v=65",
  "P RATHNAYAKE": "/assets/players/real/pavan_rathnayake.png?v=65",
  "SINETH JAYAWARDENA": "/assets/players/real/sineth_jayawardena.png?v=65",
  "S JAYAWARDENA": "/assets/players/real/sineth_jayawardena.png?v=65",
  "NIPUN DHANANJAYA": "/assets/players/real/nipun_dhananjaya.png?v=65",
  "N DHANANJAYA": "/assets/players/real/nipun_dhananjaya.png?v=65",
  "JANITH LIYANAGE": "/assets/players/real/janith_liyanage.png?v=66",
  "J LIYANAGE": "/assets/players/real/janith_liyanage.png?v=66",
  "RAVINDU FERNANDO": "/assets/players/real/ravindu_fernando.png?v=65",
  "R FERNANDO": "/assets/players/real/ravindu_fernando.png?v=65",
  "WANUJA SAHAN": "/assets/players/real/wanuja_sahan.png?v=65",
  "W SAHAN": "/assets/players/real/wanuja_sahan.png?v=65",
  "LAHIRU SAMARAKOON": "/assets/players/real/lahiru_samarakoon.png?v=65",
  "L SAMARAKOON": "/assets/players/real/lahiru_samarakoon.png?v=65",
  "VIJAYAKANTH VIYASKANTH": "/assets/players/real/vijayakanth_viyaskanth.png?v=65",
  "V VIYASKANTH": "/assets/players/real/vijayakanth_viyaskanth.png?v=65",
  "GARUKA SANKETH": "/assets/players/real/garuka_sanketh.png?v=65",
  "G SANKETH": "/assets/players/real/garuka_sanketh.png?v=65",
  "TOM LATHAM": "/assets/players/real/tom_latham.png?v=58",
  "T LATHAM": "/assets/players/real/tom_latham.png?v=58",
  "LATHAM": "/assets/players/real/tom_latham.png?v=58",
  "DEVON CONWAY": "/assets/players/real/devon_conway.png?v=58",
  "D CONWAY": "/assets/players/real/devon_conway.png?v=58",
  "CONWAY": "/assets/players/real/devon_conway.png?v=58",
  "HENRY NICHOLLS": "/assets/players/real/henry_nicholls.png?v=58",
  "H NICHOLLS": "/assets/players/real/henry_nicholls.png?v=58",
  "NICHOLLS": "/assets/players/real/henry_nicholls.png?v=58",
  "RACHIN RAVINDRA": "/assets/players/real/rachin_ravindra.png?v=58",
  "R RAVINDRA": "/assets/players/real/rachin_ravindra.png?v=58",
  "RAVINDRA": "/assets/players/real/rachin_ravindra.png?v=58",
  "DARYL MITCHELL": "/assets/players/real/daryl_mitchell.png?v=58",
  "D MITCHELL": "/assets/players/real/daryl_mitchell.png?v=58",
  "MITCHELL": "/assets/players/real/daryl_mitchell.png?v=58",
  "TOM BLUNDELL": "/assets/players/real/tom_blundell.png?v=58",
  "T BLUNDELL": "/assets/players/real/tom_blundell.png?v=58",
  "BLUNDELL": "/assets/players/real/tom_blundell.png?v=58",
  "GLENN PHILLIPS": "/assets/players/real/glenn_phillips.png?v=58",
  "G PHILLIPS": "/assets/players/real/glenn_phillips.png?v=58",
  "PHILLIPS": "/assets/players/real/glenn_phillips.png?v=58",
  "NATHAN SMITH": "/assets/players/real/nathan_smith.png?v=58",
  "N SMITH": "/assets/players/real/nathan_smith.png?v=58",
  "SMITH": "/assets/players/real/nathan_smith.png?v=58",
  "KYLE JAMIESON": "/assets/players/real/kyle_jamieson.png?v=58",
  "K JAMIESON": "/assets/players/real/kyle_jamieson.png?v=58",
  "JAMIESON": "/assets/players/real/kyle_jamieson.png?v=58",
  "MATT HENRY": "/assets/players/real/matt_henry.png?v=58",
  "M HENRY": "/assets/players/real/matt_henry.png?v=58",
  "HENRY": "/assets/players/real/matt_henry.png?v=58",
  "JACOB DUFFY": "/assets/players/real/jacob_duffy.png?v=58",
  "J DUFFY": "/assets/players/real/jacob_duffy.png?v=58",
  "DUFFY": "/assets/players/real/jacob_duffy.png?v=58",
  "YASHASVI JAISWAL": "/assets/players/real/yashasvi_jaiswal.png?v=58",
  "Y JAISWAL": "/assets/players/real/yashasvi_jaiswal.png?v=58",
  "JAISWAL": "/assets/players/real/yashasvi_jaiswal.png?v=58",
  "KL RAHUL": "/assets/players/real/kl_rahul.png?v=58",
  "K RAHUL": "/assets/players/real/kl_rahul.png?v=58",
  "RAHUL": "/assets/players/real/kl_rahul.png?v=58",
  "DEVDUTT PADIKKAL": "/assets/players/real/devdutt_padikkal.png?v=58",
  "D PADIKKAL": "/assets/players/real/devdutt_padikkal.png?v=58",
  "PADIKKAL": "/assets/players/real/devdutt_padikkal.png?v=58",
  "SHUBMAN GILL": "/assets/players/real/shubman_gill.png?v=58",
  "S GILL": "/assets/players/real/shubman_gill.png?v=58",
  "GILL": "/assets/players/real/shubman_gill.png?v=58",
  "RISHABH PANT": "/assets/players/real/rishabh_pant.png?v=58",
  "R PANT": "/assets/players/real/rishabh_pant.png?v=58",
  "PANT": "/assets/players/real/rishabh_pant.png?v=58",
  "DHRUV JUREL": "/assets/players/real/dhruv_jurel.png?v=58",
  "D JUREL": "/assets/players/real/dhruv_jurel.png?v=58",
  "JUREL": "/assets/players/real/dhruv_jurel.png?v=58",
  "WASHINGTON SUNDAR": "/assets/players/real/washington_sundar.png?v=58",
  "W SUNDAR": "/assets/players/real/washington_sundar.png?v=58",
  "SUNDAR": "/assets/players/real/washington_sundar.png?v=58",
  "ANSHUL KAMBOJ": "/assets/players/real/anshul_kamboj.png?v=58",
  "A KAMBOJ": "/assets/players/real/anshul_kamboj.png?v=58",
  "KAMBOJ": "/assets/players/real/anshul_kamboj.png?v=58",
  "JASPRIT BUMRAH": "/assets/players/real/jasprit_bumrah.png?v=58",
  "J BUMRAH": "/assets/players/real/jasprit_bumrah.png?v=58",
  "BUMRAH": "/assets/players/real/jasprit_bumrah.png?v=58",
  "AKASH DEEP": "/assets/players/real/akash_deep.png?v=58",
  "A DEEP": "/assets/players/real/akash_deep.png?v=58",
  "DEEP": "/assets/players/real/akash_deep.png?v=58",
  "GURNOOR BRAR": "/assets/players/real/gurnoor_brar.png?v=58",
  "G BRAR": "/assets/players/real/gurnoor_brar.png?v=58",
  "BRAR": "/assets/players/real/gurnoor_brar.png?v=58",
  "SOORYAVANSHI": "/assets/players/real/vaibhav_sooryavanshi.jpg",
  "TILAK": "/assets/players/real/tilak_varma.jpg",
  "RINKU": "/assets/players/real/rinku_singh.png",
  "ABHISHEK": "/assets/players/real/abhishek_sharma.jpg",
  "HARSHIT": "/assets/players/real/harshit_rana.jpg",
};

const CARTOON_PHOTO_MAP = {
  "ROHAIL NAZIR": "/assets/players/rohail_nazir__18U.png",
  "R NAZIR": "/assets/players/rohail_nazir__18U.png",
  "FARHAN YOUSAF": "/assets/players/farhan_yousaf__9LW.png",
  "F YOUSAF": "/assets/players/farhan_yousaf__9LW.png",
  "ALI RAZA": "/assets/players/ali_raza__DA7.png",
  "A RAZA": "/assets/players/ali_raza__DA7.png",
  "ABDUL SAMAD": "/assets/players/abdul_samad__CMY.png",
  "A SAMAD": "/assets/players/abdul_samad__CMY.png",
  "HASAN NAWAZ": "/assets/players/hasan_nawaz__4NA.png",
  "H NAWAZ": "/assets/players/hasan_nawaz__4NA.png",
  "HAIDER ALI": "/assets/players/haider_ali__17L.png",
  "H ALI": "/assets/players/haider_ali__17L.png",
  "SHAMYL HUSSAIN": "/assets/players/shamyl_hussain__9MH.png",
  "S HUSSAIN": "/assets/players/shamyl_hussain__9MH.png",
  "SHAHZAIB KHAN": "/assets/players/shahzaib_khan__9N2.png",
  "S KHAN": "/assets/players/shahzaib_khan__9N2.png",
  "MAAZ SADAQAT": "/assets/players/maaz_sadaqat__7MY.png",
  "M SADAQAT": "/assets/players/maaz_sadaqat__7MY.png",
  "MUHAMMAD IMRAN RANDHAWA": "/assets/players/muhammad_imran_randhawa__6C7.png",
  "M I RANDHAWA": "/assets/players/muhammad_imran_randhawa__6C7.png",
  "DANISH AZIZ": "/assets/players/danish_aziz__3EL.png",
  "D AZIZ": "/assets/players/danish_aziz__3EL.png",
  "SAAD MASOOD": "/assets/players/saad_masood__9MG.png",
  "S MASOOD": "/assets/players/saad_masood__9MG.png",
  "SUFYAN MOQIM": "/assets/players/sufyan_moqim__AZ8.png",
  "S MOQIM": "/assets/players/sufyan_moqim__AZ8.png",
  "AHMED DANIYAL": "/assets/players/ahmed_daniyal__5ZZ.png",
  "A DANIYAL": "/assets/players/ahmed_daniyal__5ZZ.png",
  "LASITH CROOSPULLE": "/assets/players/lasith_croospulle__6UP.png",
  "L CROOSPULLE": "/assets/players/lasith_croospulle__6UP.png",
  "NISHAN MADUSHKA": "/assets/players/nishan_madushka__4XU.png",
  "N MADUSHKA": "/assets/players/nishan_madushka__4XU.png",
  "PAVAN RATHNAYAKE": "/assets/players/pavan_rathnayake__6UY.png",
  "P RATHNAYAKE": "/assets/players/pavan_rathnayake__6UY.png",
  "SINETH JAYAWARDENA": "/assets/players/sineth_jayawardena__D1N.png",
  "S JAYAWARDENA": "/assets/players/sineth_jayawardena__D1N.png",
  "NIPUN DHANANJAYA": "/assets/players/nipun_dhananjaya__179.png",
  "N DHANANJAYA": "/assets/players/nipun_dhananjaya__179.png",
  "JANITH LIYANAGE": "/assets/players/janith_liyanage__7NM.png",
  "J LIYANAGE": "/assets/players/janith_liyanage__7NM.png",
  "RAVINDU FERNANDO": "/assets/players/ravindu_fernando__7NT.png",
  "R FERNANDO": "/assets/players/ravindu_fernando__7NT.png",
  "WANUJA SAHAN": "/assets/players/wanuja_sahan__7XV.png",
  "W SAHAN": "/assets/players/wanuja_sahan__7XV.png",
  "LAHIRU SAMARAKOON": "/assets/players/lahiru_samarakoon__4XW.png",
  "L SAMARAKOON": "/assets/players/lahiru_samarakoon__4XW.png",
  "VIJAYAKANTH VIYASKANTH": "/assets/players/vijayakanth_viyaskanth__5G5.png",
  "V VIYASKANTH": "/assets/players/vijayakanth_viyaskanth__5G5.png",
  "GARUKA SANKETH": "/assets/players/garuka_sanketh__D1V.png",
  "G SANKETH": "/assets/players/garuka_sanketh__D1V.png",
};

function lookupPhotoDict(dict, clean, parts) {
  if (dict[clean]) return dict[clean];
  if (parts.length >= 2) {
    const alias = `${parts[0][0]} ${parts[parts.length - 1]}`;
    if (dict[alias]) return dict[alias];
    if (dict[parts[parts.length - 1]]) return dict[parts[parts.length - 1]];
  }
  for (const [key, src] of Object.entries(dict)) {
    if (clean.includes(key)) return src;
  }
  return "";
}

function withPageAssetVer(url) {
  const u = String(url || "");
  return u.startsWith("/assets/players/") ? `${u.split("?")[0]}?v=65` : u;
}

function playerPhoto(name, fallback = "/assets/batting_hero.jpg") {
  const clean = String(name || "").replace(/\((?:c|wk|vc)\)/gi, "").replace(/[^a-z0-9\s]/gi, " ").trim().toUpperCase().replace(/\s+/g, " ");
  if (clean) {
    const parts = clean.split(" ");
    if (pageType === "player") {
      return withPageAssetVer(
        lookupPhotoDict(PLAYER_PHOTO_MAP, clean, parts)
        || lookupPhotoDict(CARTOON_PHOTO_MAP, clean, parts)
        || lookupPhotoDict(PLAYER_IMAGE_DB, clean, parts)
        || fallback
      );
    }
    return withPageAssetVer(
      lookupPhotoDict(CARTOON_PHOTO_MAP, clean, parts)
      || lookupPhotoDict(PLAYER_IMAGE_DB, clean, parts)
      || lookupPhotoDict(PLAYER_PHOTO_MAP, clean, parts)
      || fallback
    );
  }
  return fallback;
}

fetch("/api/player-images")
  .then((r) => (r.ok ? r.json() : null))
  .then((d) => {
    if (d && d.images) {
      PLAYER_IMAGE_DB = d.images;
      Object.keys(sectionCache).forEach((k) => delete sectionCache[k]);
      if (__latestPageData) renderPage(__latestPageData);
    }
  })
  .catch(() => {});

function formatCountdown(targetDate) {
  const diff = Math.max(0, Math.floor((targetDate - new Date()) / 1000));
  if (diff <= 0) return null;
  const h = String(Math.floor(diff / 3600)).padStart(2, "0");
  const m = String(Math.floor((diff % 3600) / 60)).padStart(2, "0");
  const s = String(diff % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function getIstTarget(hour, minute) {
  const now = new Date();
  const target = new Date(now);
  target.setHours(hour, minute, 0, 0);
  return target;
}

const STATE_CACHE_KEY = "cricket_live_state_v1";
const sectionCache = {};

function renderIfChanged(key, slice, fn) {
  const sig = JSON.stringify(slice);
  if (sectionCache[key] === sig) return;
  sectionCache[key] = sig;
  fn();
}

const FLAG_IMG_MAP = [
  [/^IND|INDIA/, "/assets/flags/ind.png"],
  [/^NZ|NEW ZEALAND/, "/assets/flags/nz.png"],
  [/^AUS|AUSTRALIA/, "/assets/flags/aus.png"],
  [/^ENG|ENGLAND/, "/assets/flags/eng.png"],
  [/^SA\b|SOUTH AFRICA/, "/assets/flags/sa.png"],
  [/^PAK|PAKISTAN/, "/assets/flags/pak.png"],
  [/^SL|SRI LANKA/, "/assets/flags/sl.png"],
  [/^BAN|BANGLADESH/, "/assets/flags/ban.jpg"],
  [/^AFG|AFGHANISTAN/, "/assets/flags/afg.png"],
  [/^NEP|NEPAL/, "/assets/flags/nep.png"],
  [/^NED|NETHERLANDS/, "/assets/flags/ned.png"],
];

function flagSvg(teamName) {
  const t = (teamName || "").trim().toUpperCase();
  for (const [rx, imgSrc] of FLAG_IMG_MAP) {
    if (rx.test(t)) {
      return `<img class="v2-flag-img" src="${imgSrc}" alt="${t}" />`;
    }
  }
  return `<svg viewBox="0 0 60 40" preserveAspectRatio="none"><rect width="60" height="40" fill="#1e293b"/><text x="30" y="25" text-anchor="middle" fill="#ffd426" font-size="14" font-weight="bold" font-family="sans-serif">${t.slice(0, 3)}</text></svg>`;
}

function renderPage(data) {
  if (!data) return;
  __latestPageData = data;
  try { localStorage.setItem(STATE_CACHE_KEY, JSON.stringify(data)); } catch {}
  renderIfChanged("header", [data.batting_team, data.bowling_team, data.runs, data.wickets, data.overs], () => updateHeader(data));

  if (pageType === "batting") {
    renderIfChanged("batting", [data.striker, data.batters_list], () => {
      const hName = document.getElementById("batHeroName");
      const hStat = document.getElementById("batHeroStat");
      const hImg = document.querySelector("#batHeroCard img");
      if (hName) hName.textContent = data.striker.name;
      if (hStat) hStat.textContent = `${data.striker.runs} (${data.striker.balls})`;
      if (hImg) {
        hImg.src = playerPhoto(data.striker.name, "/assets/batting_hero.jpg");
        hImg.style.objectPosition = "top center";
      }

      const tbody = document.querySelector("#battingFullTable tbody");
      if (!tbody) return;
      const list = (data.batters_list && data.batters_list.length)
        ? data.batters_list
        : [data.striker, data.non_striker];
      const maxRuns = Math.max(25, ...list.map((b) => b.runs || 0));
      tbody.innerHTML = list.map((b, idx) => {
        const pct = Math.max(4, Math.round(((b.runs || 0) / maxRuns) * 100));
        return `
        <tr class="${b.on_strike ? "active-row" : ""}" style="animation-delay:${idx * 45}ms">
          <td><div style="display:flex;align-items:center;gap:8px"><img src="${playerPhoto(b.name, "/assets/batting_hero.jpg")}" onerror="this.src='/assets/batting_hero.jpg'" alt="${b.name}" style="width:28px;height:28px;border-radius:50%;object-fit:cover;object-position:top center;border:1px solid rgba(255,255,255,0.2)" /><span>${b.name}${b.on_strike ? " ★" : ""}</span></div></td>
          <td style="color:#cbd5e1;font-size:12px">${b.dismissal || (b.on_strike ? "batting" : "")}</td>
          <td><strong>${b.runs}</strong><span class="meter-track"><span class="meter-fill" style="width:${pct}%"></span></span></td>
          <td>${b.balls}</td>
          <td>${b.fours}</td>
          <td>${b.sixes}</td>
          <td>${Number(b.strike_rate).toFixed(2)}</td>
        </tr>
      `;
      }).join("");
    });
  }

  if (pageType === "bowling") {
    renderIfChanged("bowling", [data.bowler, data.bowlers_list, data.match_status], () => {
      const hName = document.getElementById("bowlHeroName");
      const hStat = document.getElementById("bowlHeroStat");
      const hImg = document.querySelector("#bowlHeroCard img");
      const heroBowler = (data.match_status === "completed" && Array.isArray(data.bowlers_list) && data.bowlers_list.length)
        ? [...data.bowlers_list].sort((a, b) => (b.wickets - a.wickets) || (a.runs_conceded - b.runs_conceded))[0]
        : data.bowler;
      if (hName) hName.textContent = heroBowler.name;
      if (hStat) hStat.textContent = `${heroBowler.wickets}-${heroBowler.runs_conceded} (${heroBowler.overs})`;
      if (hImg) {
        hImg.src = playerPhoto(heroBowler.name, "/assets/bowling_hero.jpg");
        hImg.style.objectPosition = "top center";
      }

      const tbody = document.querySelector("#bowlingFullTable tbody");
      if (!tbody) return;
      const list = (data.bowlers_list && data.bowlers_list.length)
        ? data.bowlers_list
        : [data.bowler];
      const maxRuns = Math.max(30, ...list.map((bw) => bw.runs_conceded || 0));
      tbody.innerHTML = list.map((bw, idx) => {
        const pct = Math.max(8, Math.round(((bw.runs_conceded || 0) / maxRuns) * 100));
        return `
        <tr class="${bw.name === data.bowler.name ? "active-row" : ""}" style="animation-delay:${idx * 45}ms">
          <td><div style="display:flex;align-items:center;gap:8px"><img src="${playerPhoto(bw.name, "/assets/bowling_hero.jpg")}" onerror="this.src='/assets/bowling_hero.jpg'" alt="${bw.name}" style="width:28px;height:28px;border-radius:50%;object-fit:cover;object-position:top center;border:1px solid rgba(255,255,255,0.2)" /><span>${bw.name}${bw.name === data.bowler.name ? " ●" : ""}</span></div></td>
          <td>${bw.overs}</td>
          <td>${bw.maidens ?? 0}</td>
          <td>${bw.runs_conceded}<span class="meter-track"><span class="meter-fill meter-fill-blue" style="width:${pct}%"></span></span></td>
          <td style="color:var(--gold);font-size:18px;font-weight:800">${bw.wickets}</td>
          <td>${Number(bw.economy).toFixed(2)}</td>
        </tr>
      `;
      }).join("");
    });
  }

  if (pageType === "overs") {
    const chart = document.getElementById("oversChart");
    if (chart) {
      const overs = (data.recent_overs && data.recent_overs.length)
        ? data.recent_overs
        : [data.prev_over, data.curr_over];
      const maxR = Math.max(12, ...overs.map((o) => o.total || 0));
      chart.innerHTML = overs.map((ov) => {
        const pct = Math.max(12, Math.round(((ov.total || 0) / maxR) * 100));
        return `
          <div class="bar-col">
            <span class="bar-val">${ov.total}</span>
            <div class="bar-fill" style="height:${pct}%"></div>
            <span class="bar-lbl">OV ${ov.over_number}</span>
          </div>
        `;
      }).join("");
    }
    const fowBox = document.getElementById("fowGrid");
    if (fowBox) {
      const fows = (data.fall_of_wickets && data.fall_of_wickets.length)
        ? data.fall_of_wickets
        : [`LAST WKT: ${data.last_wicket}`];
      fowBox.innerHTML = fows.map((f) => `<div class="fow-pill">${f}</div>`).join("");
    }
  }

  if (pageType === "match") {
    const titleEl = document.getElementById("matchTitle");
    if (titleEl) titleEl.textContent = data.match_title || `${data.batting_team} vs ${data.bowling_team}`;

    const cards = document.getElementById("matchCards");
    if (cards) {
      cards.innerHTML = `
        <div class="metric-card"><div class="metric-lbl">CURRENT RUN RATE</div><div class="metric-val">${Number(data.crr).toFixed(2)}</div></div>
        <div class="metric-card"><div class="metric-lbl">PARTNERSHIP</div><div class="metric-val">${data.partnership}</div></div>
        <div class="metric-card"><div class="metric-lbl">LAST 5 OVERS</div><div class="metric-val">${data.last_5_ov}</div></div>
        <div class="metric-card"><div class="metric-lbl">LAST WICKET</div><div class="metric-val" style="font-size:18px">${data.last_wicket}</div></div>
      `;
    }

    const winWrap = document.getElementById("winWrap");
    if (winWrap) {
      const batPct = Math.max(5, Math.min(95, Number(data.win_prob_batting || 50)));
      const bowlPct = 100 - batPct;
      winWrap.innerHTML = `
      <div class="win-labels">
          <span style="color:#f87171">${data.batting_team} ${batPct}%</span>
          <span style="color:#60a5fa">${data.bowling_team} ${bowlPct}%</span>
        </div>
        <div class="win-track">
          <div class="win-left" style="width:${batPct}%"></div>
          <div class="win-right" style="width:${bowlPct}%"></div>
        </div>
      `;
    }
  }

  if (pageType === "playing11") {
    const isPre = data.match_status === "prematch";
    const batTitle = document.getElementById("xiBatTitle");
    const bowlTitle = document.getElementById("xiBowlTitle");
    const batList = (data.batting_xi && data.batting_xi.length) ? data.batting_xi : [data.striker.name, data.non_striker.name];
    const bowlList = (data.bowling_xi && data.bowling_xi.length) ? data.bowling_xi : [data.bowler.name];
    if (batTitle) batTitle.textContent = `${data.batting_team} — ${isPre ? `SQUAD (${batList.length})` : "PLAYING XI"}`;
    if (bowlTitle) bowlTitle.textContent = `${data.bowling_team} — ${isPre ? `SQUAD (${bowlList.length})` : "PLAYING XI"}`;
    const batEl = document.getElementById("xiBatList");
    const bowlEl = document.getElementById("xiBowlList");
    const padXI = (arr) => {
      if (isPre && arr.length > 2) return arr.slice(0, 15);
      const copy = [...arr];
      while (copy.length < 11) copy.push(`PLAYER ${copy.length + 1}`);
      return copy.slice(0, 11);
    };
    const batXI = padXI(batList);
    const bowlXI = padXI(bowlList);

    if (batEl) {
      batEl.className = "xi-list xi-list-2col";
      batEl.innerHTML = batXI.map((n, i) => `
        <div class="xi-item" style="animation-delay:${i * 35}ms">
          <div class="xi-left">
            <div class="xi-avatar"><img src="${playerPhoto(n, "/assets/batting_hero.jpg")}" onerror="this.src='/assets/batting_hero.jpg'" alt="${n}" /></div>
            <span class="xi-pname"><span class="xi-num">${i + 1}.</span>${n}</span>
          </div>
          <span style="color:var(--gold);font-size:10px">${n === data.striker.name ? "★" : ""}</span>
        </div>
      `).join("");
    }
    if (bowlEl) {
      bowlEl.className = "xi-list xi-list-2col";
      bowlEl.innerHTML = bowlXI.map((n, i) => `
        <div class="xi-item" style="animation-delay:${i * 35}ms">
          <div class="xi-left">
            <div class="xi-avatar"><img src="${playerPhoto(n, "/assets/bowling_hero.jpg")}" onerror="this.src='/assets/bowling_hero.jpg'" alt="${n}" /></div>
            <span class="xi-pname"><span class="xi-num">${i + 1}.</span>${n}</span>
          </div>
          <span style="color:#60a5fa;font-size:10px">${n === data.bowler.name ? "●" : ""}</span>
        </div>
      `).join("");
    }
  }

  if (pageType === "player") {
    const box = document.getElementById("spotlightBox");
    if (box) {
      const batters = Array.isArray(data.batters_list) && data.batters_list.length ? data.batters_list : [];
      const p = (data.match_status === "completed" && batters.length)
        ? [...batters].sort((a, b) => b.runs - a.runs)[0]
        : data.striker;
      const parts = (p.name || "").trim().split(/\s+/).filter(Boolean);
      const init = parts.length > 1 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : (p.name || "--").slice(0, 2).toUpperCase();
      const milestone = data.match_status === "completed"
        ? (data.potm && data.potm.name ? `TOP SCORER • POTM: ${data.potm.name.split(" ").slice(-1)[0]}` : "TOP SCORER")
        : (p.runs >= 100 ? "CENTURY" : (p.runs >= 50 ? "HALF-CENTURY" : "AT THE CREASE"));
      box.innerHTML = `
        <div class="spotlight-photo-frame">
          <img src="${playerPhoto(p.name, "/assets/batting_hero.jpg")}" onerror="this.src='/assets/batting_hero.jpg'" alt="${p.name}" />
        </div>
        <div>
          <div class="page-kicker">${data.batting_team} • ${milestone}</div>
          <div class="spotlight-name">${p.name}</div>
          <div class="spotlight-score">${p.runs} <span style="font-size:38px;color:#cbd5e1">(${p.balls})</span></div>
          <div class="spotlight-stats">
            <div class="sp-stat"><span>FOURS</span><strong>${p.fours}</strong></div>
            <div class="sp-stat"><span>SIXES</span><strong>${p.sixes}</strong></div>
            <div class="sp-stat"><span>STRIKE RATE</span><strong>${Number(p.strike_rate).toFixed(2)}</strong></div>
          </div>
        </div>
      `;
    }
  }

  if (pageType === "info") {
    const grid = document.getElementById("infoCards");
    if (grid) {
      grid.innerHTML = `
        <div class="metric-card"><div class="metric-lbl">SERIES</div><div class="metric-val" style="font-size:22px">${data.series_name || "LIVE SERIES"}</div></div>
        <div class="metric-card"><div class="metric-lbl">VENUE</div><div class="metric-val" style="font-size:22px">${data.venue || "STADIUM"}</div></div>
        <div class="metric-card"><div class="metric-lbl">DATE / TIME</div><div class="metric-val" style="font-size:20px">${data.match_date || "LIVE NOW"}</div></div>
        <div class="metric-card"><div class="metric-lbl">HEAD TO HEAD</div><div class="metric-val" style="font-size:22px">${data.head_to_head || `${data.batting_team} vs ${data.bowling_team}`}</div></div>
      `;
    }
  }

  if (pageType === "partnership") {
    const photos = document.getElementById("pshipPhotos");
    if (photos) {
      photos.innerHTML = `
        <div class="pship-card">
          <img src="${playerPhoto(data.striker.name, "/assets/batting_hero.jpg")}" onerror="this.src='/assets/batting_hero.jpg'" alt="${data.striker.name}" />
          <div class="pship-card-overlay">
            <div>
              <div class="photo-card-tag">STRIKER</div>
              <div class="photo-card-title">${data.striker.name}</div>
            </div>
            <div class="photo-card-stat">${data.striker.runs} (${data.striker.balls})</div>
          </div>
        </div>
        <div class="pship-card">
          <img src="${playerPhoto(data.non_striker.name, "/assets/cricket_action.jpg")}" onerror="this.src='/assets/cricket_action.jpg'" alt="${data.non_striker.name}" />
          <div class="pship-card-overlay">
            <div>
              <div class="photo-card-tag">NON-STRIKER</div>
              <div class="photo-card-title">${data.non_striker.name}</div>
            </div>
            <div class="photo-card-stat">${data.non_striker.runs} (${data.non_striker.balls})</div>
          </div>
        </div>
      `;
    }
    const wrap = document.getElementById("pshipWrap");
    if (wrap) {
      const r1 = data.striker.runs || 0;
      const r2 = data.non_striker.runs || 0;
      const tot = Math.max(1, r1 + r2);
      const p1 = Math.round((r1 / tot) * 100);
      const p2 = 100 - p1;
      wrap.innerHTML = `
        <div class="win-labels" style="font-size:24px">
          <span style="color:#fb923c">${data.striker.name}: ${r1} (${data.striker.balls})</span>
          <span style="color:#facc15">${data.non_striker.name}: ${r2} (${data.non_striker.balls})</span>
        </div>
        <div class="win-track">
          <div class="win-left" style="width:${p1}%;background:linear-gradient(90deg,#ea580c,#fb923c)"></div>
          <div class="win-right" style="width:${p2}%;background:linear-gradient(90deg,#ca8a04,#facc15)"></div>
        </div>
        <div style="font-family:var(--font-ui);font-size:14px;color:#cbd5e1;text-align:center">
          Active Partnership: <strong style="color:var(--gold)">${data.partnership}</strong> • Combined Boundaries: <strong>${data.striker.fours + data.non_striker.fours} Fours, ${data.striker.sixes + data.non_striker.sixes} Sixes</strong>
        </div>
      `;
    }
  }

  if (pageType === "break") {
    const sub = document.getElementById("breakSub");
    if (sub) {
      sub.textContent = `${data.batting_team} ${data.runs}/${data.wickets} (${data.overs} ov) • ${data.callout}`;
    }
  }

  if (pageType === "leaders") {
    const topBat = document.getElementById("leadersBat");
    const topBowl = document.getElementById("leadersBowl");
    const bats = [...((data.batters_list && data.batters_list.length) ? data.batters_list : [data.striker, data.non_striker])]
      .sort((a, b) => b.runs - a.runs).slice(0, 5);
    const bowls = [...((data.bowlers_list && data.bowlers_list.length) ? data.bowlers_list : [data.bowler])]
      .sort((a, b) => b.wickets - a.wickets || a.runs_conceded - b.runs_conceded).slice(0, 5);
    if (topBat) {
      topBat.innerHTML = bats.map((b, i) => `
        <div class="xi-item" style="animation-delay:${i * 50}ms">
          <div class="xi-left">
            <div class="leader-avatar"><img src="${playerPhoto(b.name, "/assets/batting_hero.jpg")}" onerror="this.src='/assets/batting_hero.jpg'" alt="${b.name}" style="object-position:top center" /></div>
            <span class="xi-pname"><span class="xi-num">#${i + 1}</span>${b.name}</span>
          </div>
          <strong style="color:var(--gold);font-size:15px">${b.runs} (${b.balls})</strong>
        </div>
      `).join("");
    }
    if (topBowl) {
      topBowl.innerHTML = bowls.map((bw, i) => `
        <div class="xi-item" style="animation-delay:${i * 50}ms">
          <div class="xi-left">
            <div class="leader-avatar"><img src="${playerPhoto(bw.name, "/assets/bowling_hero.jpg")}" onerror="this.src='/assets/bowling_hero.jpg'" alt="${bw.name}" style="object-position:top center" /></div>
            <span class="xi-pname"><span class="xi-num">#${i + 1}</span>${bw.name}</span>
          </div>
          <strong style="color:#60a5fa;font-size:15px">${bw.wickets}-${bw.runs_conceded} (${bw.overs})</strong>
        </div>
      `).join("");
    }
  }

  if (pageType === "milestone") {
    const box = document.getElementById("milestoneBox");
    if (box) {
      const pool = (data.match_status === "completed" && Array.isArray(data.batters_list) && data.batters_list.length)
        ? [...data.batters_list]
        : [data.striker, data.non_striker];
      const bats = pool.sort((a, b) => b.runs - a.runs);
      const star = bats[0] || data.striker;
      const nextTarget = [50, 100, 150, 200, 250, 300].find((m) => star.runs < m) || 300;
      const prevTarget = Math.max(0, nextTarget - 50);
      const pct = Math.min(100, Math.max(5, Math.round(((star.runs - prevTarget) / 50) * 100)));
      const achieved = [300, 250, 200, 150, 100, 50].find((m) => star.runs >= m);
      const badgeLabel = achieved === 200 ? "DOUBLE CENTURY" : (achieved === 100 ? "CENTURY" : (achieved === 50 ? "HALF CENTURY" : (achieved ? `${achieved} RUNS` : `${nextTarget - star.runs} TO ${nextTarget}`)));
      box.innerHTML = `
        <div class="spotlight-photo-frame"><img src="${playerPhoto(star.name, "/assets/batting_hero.jpg")}" onerror="this.src='/assets/batting_hero.jpg'" alt="${star.name}" /></div>
        <div>
          <div class="page-kicker">${data.batting_team} • ${badgeLabel}</div>
          <div class="spotlight-name">${star.name}</div>
          <div class="spotlight-score">${star.runs} <span style="font-size:38px;color:#cbd5e1">(${star.balls})</span></div>
          <div style="margin-bottom:14px">
            <div style="font-family:var(--font-ui);font-size:11px;font-weight:800;color:var(--gold);margin-bottom:6px;">
              PROGRESS TO ${nextTarget}: ${star.runs}/${nextTarget} (${pct}%)
            </div>
            <div class="win-track" style="height:16px"><div class="win-left" style="width:${pct}%;background:linear-gradient(90deg,#f59e0b,#fde047)"></div></div>
          </div>
          <div class="spotlight-stats">
            <div class="sp-stat"><span>4s</span><strong>${star.fours}</strong></div>
            <div class="sp-stat"><span>6s</span><strong>${star.sixes}</strong></div>
            <div class="sp-stat"><span>SR</span><strong>${Number(star.strike_rate).toFixed(2)}</strong></div>
          </div>
        </div>
      `;
    }
  }

  if (pageType === "runrate") {
    const list = (data.batters_list && data.batters_list.length) ? data.batters_list : [data.striker, data.non_striker];
    const total4s = list.reduce((s, b) => s + (b.fours || 0), 0);
    const total6s = list.reduce((s, b) => s + (b.sixes || 0), 0);
    const boundRuns = total4s * 4 + total6s * 6;
    const otherRuns = Math.max(0, (data.runs || 0) - boundRuns);
    const total = Math.max(1, boundRuns + otherRuns);
    const bPct = Math.round((boundRuns / total) * 100);
    const oPct = 100 - bPct;
    const cards = document.getElementById("runrateCards");
    if (cards) {
      cards.innerHTML = `
        <div class="metric-card"><div class="metric-lbl">TOTAL FOURS</div><div class="metric-val">${total4s} <span style="font-size:14px;color:#94a3b8">(${total4s * 4}r)</span></div></div>
        <div class="metric-card"><div class="metric-lbl">TOTAL SIXES</div><div class="metric-val">${total6s} <span style="font-size:14px;color:#94a3b8">(${total6s * 6}r)</span></div></div>
        <div class="metric-card"><div class="metric-lbl">BOUNDARY RUNS</div><div class="metric-val">${boundRuns} <span style="font-size:14px;color:var(--gold)">(${bPct}%)</span></div></div>
        <div class="metric-card"><div class="metric-lbl">CURRENT RUN RATE</div><div class="metric-val">${Number(data.crr).toFixed(2)}</div></div>
      `;
    }
    const split = document.getElementById("boundarySplit");
    if (split) {
      split.innerHTML = `
        <div class="win-labels" style="font-size:24px">
          <span style="color:#fde047">BOUNDARIES ${boundRuns} (${bPct}%)</span>
          <span style="color:#34d399">RUNNING / EXTRAS ${otherRuns} (${oPct}%)</span>
        </div>
        <div class="win-track">
          <div class="win-left" style="width:${bPct}%;background:linear-gradient(90deg,#ca8a04,#fde047)"></div>
          <div class="win-right" style="width:${oPct}%;background:linear-gradient(90deg,#059669,#34d399)"></div>
        </div>
      `;
    }
  }

function getTeamColors(teamName) {
  const t = (teamName || "").toUpperCase();
  if (t === "BAN" || t.includes("BANGLADESH") || t === "PAK" || t.includes("PAKISTAN")) {
    return ["#047857", "#03261c"];
  }
  if (t === "SA" || t.includes("SOUTH AFRICA")) {
    return ["#b45309", "#172554"];
  }
  if (t.startsWith("SL") || t.includes("SRI LANKA")) {
    return ["#eab308", "#1e1b4b"];
  }
  if (t.startsWith("IND") || t.includes("INDIA")) {
    return ["#1d4ed8", "#07163d"];
  }
  if (t === "AUS" || t.includes("AUSTRALIA")) {
    return ["#ca8a04", "#3b2504"];
  }
  if (t === "ENG" || t.includes("ENGLAND") || t === "UAE" || t.includes("EMIRATES")) {
    return ["#b91c1c", "#33060a"];
  }
  if (t === "NZ" || t.includes("NEW ZEALAND")) {
    return ["#334155", "#090d16"];
  }
  return ["#7c3aed", "#1e1038"];
}

function svgRing(pct, valText, subText, label, color = "#ffd426") {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const offset = +(283 - (283 * clamped) / 100).toFixed(1);
  return `
    <div class="ring-card anim-card">
      <div class="ring-wrap">
        <svg class="ring-svg" viewBox="0 0 100 100">
          <circle class="ring-bg" cx="50" cy="50" r="45"></circle>
          <circle class="ring-fg" cx="50" cy="50" r="45" stroke="${color}" style="stroke-dashoffset:${offset};"></circle>
        </svg>
        <div class="ring-center">
          <div class="ring-val">${valText}</div>
          ${subText ? `<div class="ring-sub">${subText}</div>` : ""}
        </div>
      </div>
      <div class="ring-lbl">${label}</div>
    </div>`;
}

if (pageType === "projected") {
    renderIfChanged("projected", [data.runs, data.wickets, data.overs, data.crr, data.rrr, data.target, data.fan_poll, data.batting_team, data.bowling_team, data.match_title], () => {
      const mBox = document.getElementById("projectedMatrixBox");
      const fBox = document.getElementById("fanPollBox");
      const oversParts = String(data.overs || "0.0").split(".");
      const ovCompleted = (parseInt(oversParts[0] || "0", 10) || 0) + ((parseInt(oversParts[1] || "0", 10) || 0) / 6);
      const isTest = /\bTEST\b/i.test(data.match_title || "");
      const isT20 = !isTest && ovCompleted <= 20 && (!data.target || data.target <= 260);
      const maxOv = isTest ? Math.max(105, Math.ceil((ovCompleted + 15) / 15) * 15) : (isT20 ? 20 : 50);
      const crr = Number(data.crr || 0);
      const rates = isTest
        ? [crr, +(crr + 0.35).toFixed(2), +(crr + 0.75).toFixed(2), +(crr + 1.25).toFixed(2)]
        : [crr, +(crr + 0.5).toFixed(2), +(crr + 1.5).toFixed(2), +(crr + 2.5).toFixed(2)];
      const remOv = Math.max(0, maxOv - ovCompleted);
      const finals = rates.map((r) => Math.round(data.runs + remOv * r));
      const maxVal = Math.max(...finals, 1);

      if (mBox) {
        mBox.innerHTML = `
          <div class="crex-subhead">${isTest ? `PROJECTED ${maxOv}-OVER INNINGS TOTAL` : `PROJECTED ${maxOv}-OVER SCORE CHART`}</div>
          <div class="vchart">
            ${finals.map((score, i) => {
              const hPct = Math.max(22, Math.round((score / maxVal) * 100));
              return `
                <div class="vbar-col">
                  <div class="vbar-num">${score}</div>
                  <div class="vbar-track"><div class="vbar-fill ${i === 0 ? "alt" : ""}" style="height:${hPct}%"></div></div>
                  <div class="vbar-lbl">${rates[i].toFixed(2)}${i === 0 ? "*" : ""} RR</div>
                </div>`;
            }).join("")}
          </div>
          <div class="stat-grid-2">
            <div class="stat-box anim-card"><div class="stat-lbl">CURRENT RR</div><div class="stat-val" style="color:#38bdf8">${crr.toFixed(2)}</div></div>
            <div class="stat-box anim-card"><div class="stat-lbl">${data.target ? `TARGET ${data.target}` : "PROJECTED"}</div><div class="stat-val" style="color:var(--gold)">${data.target || finals[0]}</div></div>
          </div>`;
      }
      if (fBox) {
        const poll = data.fan_poll || { total_votes: 145288, batting_pct: data.win_prob_batting || 50, bowling_pct: 100 - (data.win_prob_batting || 50) };
        const bPct = poll.batting_pct ?? 50;
        const oPct = poll.bowling_pct ?? (100 - bPct);
        fBox.innerHTML = `
          <div class="crex-subhead">LIVE FAN POLL • ${Number(poll.total_votes || 0).toLocaleString()} VOTES</div>
          <div class="rings-row">
            ${svgRing(bPct, `${bPct}%`, data.batting_team, `${data.batting_team} EDGE`, "#38bdf8")}
            ${svgRing(oPct, `${oPct}%`, data.bowling_team, `${data.bowling_team} EDGE`, "#f59e0b")}
          </div>
          <div class="split-wrap">
            <div class="split-bar">
              <div class="split-fill-a" style="width:${bPct}%"></div>
              <div class="split-fill-b" style="width:${oPct}%"></div>
            </div>
          </div>`;
      }
    });
  }

  if (pageType === "pitch") {
    renderIfChanged("pitch", [data.venue, data.weather, data.venue_stats, data.toss], () => {
      const pw = document.getElementById("pitchWeatherBox");
      const vs = document.getElementById("venueStatsBox");
      const w = data.weather || {};
      const st = data.venue_stats || {};
      if (pw) {
        pw.innerHTML = `
          <div class="crex-subhead">CONDITIONS • ${data.venue || "STADIUM"}</div>
          <div class="weather-grid">
            <div class="weather-tile anim-card"><div class="wt-val">${w.temp || "25.5°C"}</div><div class="wt-lbl">TEMP</div></div>
            <div class="weather-tile anim-card"><div class="wt-val">${w.condition || "Clear"}</div><div class="wt-lbl">SKY</div></div>
            <div class="weather-tile anim-card"><div class="wt-val">${w.humidity || "68%"}</div><div class="wt-lbl">HUMIDITY</div></div>
            <div class="weather-tile anim-card"><div class="wt-val">${w.rain_chance || "0%"}</div><div class="wt-lbl">RAIN</div></div>
          </div>
          <div class="crex-subhead">PACE VS SPIN WICKET SHARE</div>
          <div class="rings-row">
            ${svgRing(st.pace_pct || 59, `${st.pace_pct || 59}%`, `${st.pace_wkts || 84} WKTS`, "PACE", "#38bdf8")}
            ${svgRing(st.spin_pct || 41, `${st.spin_pct || 41}%`, `${st.spin_wkts || 58} WKTS`, "SPIN", "#f59e0b")}
          </div>`;
      }
      if (vs) {
        vs.innerHTML = `
          <div class="crex-subhead">VENUE BIAS (${st.matches || 45} MATCHES)</div>
          <div class="rings-row">
            ${svgRing(st.win_bat_first || 48, `${st.win_bat_first || 48}%`, "BAT 1ST", "WIN BAT FIRST", "#22c55e")}
            ${svgRing(st.win_bowl_first || 52, `${st.win_bowl_first || 52}%`, "BOWL 1ST", "WIN CHASING", "#ffd426")}
          </div>
          <div class="stat-grid-2">
            <div class="stat-box anim-card"><div class="stat-lbl">AVG 1ST / 2ND</div><div class="stat-val">${st.avg_1st || 158} / ${st.avg_2nd || 146}</div></div>
            <div class="stat-box anim-card"><div class="stat-lbl">HIGHEST CHASED</div><div class="stat-val" style="color:#38bdf8">${st.highest_chased || "193-5"}</div></div>
            <div class="stat-box anim-card"><div class="stat-lbl">HIGHEST TOTAL</div><div class="stat-val" style="color:var(--gold)">${st.highest_total || "217-4"}</div></div>
            <div class="stat-box anim-card"><div class="stat-lbl">LOWEST TOTAL</div><div class="stat-val">${st.lowest_total || "90-10"}</div></div>
          </div>`;
      }
    });
  }

  if (pageType === "form") {
    renderIfChanged("form", [data.batting_team, data.bowling_team, data.team_form, data.team_comparison, data.recent_h2h], () => {
      const fBox = document.getElementById("teamFormBox");
      const cBox = document.getElementById("teamCompBox");
      const tf = data.team_form || { batting: ["W", "W", "L", "W", "W"], bowling: ["W", "L", "W", "W", "L"] };
      const tc = data.team_comparison || { batting: {}, bowling: {} };
      const renderBadges = (arr) => (arr || []).map((r) => {
        const cls = r === "W" ? "form-win" : r === "L" ? "form-loss" : "form-nr";
        return `<span class="form-badge ${cls}">${r}</span>`;
      }).join("");
      if (fBox) {
        fBox.innerHTML = `
          <div class="crex-subhead">LAST 5 MATCHES FORM</div>
          <div class="form-team-row anim-card">
            <span class="form-team-name">${data.batting_team}</span>
            <div class="form-badges">${renderBadges(tf.batting)}</div>
          </div>
          <div class="form-team-row anim-card">
            <span class="form-team-name">${data.bowling_team}</span>
            <div class="form-badges">${renderBadges(tf.bowling)}</div>
          </div>
          <div class="crex-subhead" style="margin-top:12px;">RECENT H2H CLASHES</div>
          ${(data.recent_h2h || []).slice(0, 3).map((h) => `
            <div class="h2h-card anim-card">
              <div><div class="h2h-match">${h.match}</div><div class="h2h-scores" style="font-size:14px;">${h.score_a} vs ${h.score_b}</div></div>
              <div class="h2h-res">${h.result}</div>
            </div>`).join("")}`;
      }
      if (cBox) {
        const a = tc.batting || {};
        const b = tc.bowling || {};
        cBox.innerHTML = `
          <div class="crex-subhead">TEAM POWER METERS</div>
          <div class="rings-row">
            ${svgRing(a.win_pct ?? 70, `${a.win_pct ?? 70}%`, data.batting_team, "WIN RATE", "#22c55e")}
            ${svgRing(b.win_pct ?? 60, `${b.win_pct ?? 60}%`, data.bowling_team, "WIN RATE", "#38bdf8")}
          </div>
          <div class="meter-row">
            <div class="meter-head"><span>AVG SCORE (${data.batting_team} ${a.avg_score ?? 150} vs ${data.bowling_team} ${b.avg_score ?? 158})</span></div>
            <div class="split-bar"><div class="split-fill-a" style="width:${Math.round(((a.avg_score ?? 150) / ((a.avg_score ?? 150) + (b.avg_score ?? 158))) * 100)}%"></div><div class="split-fill-b" style="width:${Math.round(((b.avg_score ?? 158) / ((a.avg_score ?? 150) + (b.avg_score ?? 158))) * 100)}%"></div></div>
          </div>
          <div class="stat-grid-2" style="margin-top:12px;">
            <div class="stat-box anim-card"><div class="stat-lbl">${data.batting_team} HIGH / LOW</div><div class="stat-val" style="color:var(--gold)">${a.high_score ?? 196} / ${a.low_score ?? 108}</div></div>
            <div class="stat-box anim-card"><div class="stat-lbl">${data.bowling_team} HIGH / LOW</div><div class="stat-val" style="color:#38bdf8">${b.high_score ?? 233} / ${b.low_score ?? 116}</div></div>
          </div>`;
      }
    });
  }

  if (pageType === "points") {
    renderIfChanged("points", [data.points_table, data.series_leaders, data.series_name, data.match_title], () => {
      const pBox = document.getElementById("pointsTableBox");
      const sBox = document.getElementById("seriesLeadersBox");
      const isTest = /\bTEST\b/i.test(data.match_title || "");
      const wtcFallback = [
        { team: "SOUTH AFRICA", w: 7, l: 2, nr: 0, nrr: "77.78%", pts: 84 },
        { team: "AUSTRALIA", w: 9, l: 4, nr: 0, nrr: "69.23%", pts: 108 },
        { team: "NEW ZEALAND", w: 4, l: 1, nr: 2, nrr: "66.67%", pts: 56 },
        { team: "INDIA", w: 5, l: 4, nr: 3, nrr: "50.00%", pts: 72 },
        { team: "ENGLAND", w: 7, l: 8, nr: 1, nrr: "38.54%", pts: 74 },
        { team: "BANGLADESH", w: 3, l: 5, nr: 2, nrr: "36.67%", pts: 44 },
      ];
      const nzLeadersFallback = [
        { category: "MOST RUNS", player: "H NICHOLLS", team: "NZ", value: "222 Runs" },
        { category: "MOST WICKETS", player: "AKASH DEEP", team: "IND", value: "5 Wkts" },
        { category: "MOST SIXES", player: "RISHABH PANT", team: "IND", value: "6 Sixes" },
        { category: "BEST STRIKE RATE", player: "DHRUV JUREL", team: "IND", value: "98.73 SR" },
      ];
      if (pBox) {
        const hasAus = Array.isArray(data.points_table) && data.points_table.some((r) => /PAKISTAN|AUSTRALIA/i.test(r.team)) && data.points_table.length === 6 && !String(data.points_table[0]?.nrr || "").includes("%");
        const rows = (Array.isArray(data.points_table) && data.points_table.length && !(isTest && hasAus)) ? data.points_table.slice(0, 6) : wtcFallback;
        const maxPts = Math.max(...rows.map((r) => Number(r.pts || 0)), 1);
        pBox.innerHTML = `
          <div class="crex-subhead">${isTest ? "ICC WTC 2025-27 STANDINGS" : `STANDINGS • ${(data.series_name || "SERIES").toUpperCase()}`}</div>
          ${rows.map((r, i) => `
            <div class="meter-row anim-card">
              <div class="meter-head">
                <span><span class="rank-pill" style="margin-right:6px;">${i + 1}</span> ${r.team} (${r.w}W-${r.l}L${r.nr ? `-${r.nr}D` : ""})</span>
                <span style="color:var(--gold)">${r.pts} PTS • ${r.nrr}</span>
              </div>
              <div class="meter-track"><div class="meter-fill" style="width:${Math.max(12, Math.round((Number(r.pts || 0) / maxPts) * 100))}%;${i >= 4 ? "background:#475569;" : ""}"></div></div>
            </div>`).join("")}`;
      }
      if (sBox) {
        const rawLdrs = data.series_leaders || [];
        const hasAusLdr = rawLdrs.some((l) => /MAXWELL|KOHLI/i.test(l.player || "")) && isTest;
        const ldrs = (rawLdrs.length && !hasAusLdr) ? rawLdrs : nzLeadersFallback;
        sBox.innerHTML = `
          <div class="crex-subhead">IND VS NZ 2026 • TOUR LEADERS</div>
          <div class="stat-grid-2">
            ${ldrs.map((l) => `
              <div class="stat-box anim-card">
                <div class="stat-lbl">${l.category} • ${l.team}</div>
                <div style="font-size:21px;font-weight:800;color:#fff;margin:4px 0;">${l.player}</div>
                <div class="stat-val" style="color:var(--gold);font-size:24px;">${l.value}</div>
              </div>`).join("")}
          </div>`;
      }
    });
  }

  if (pageType === "rankings") {
    renderIfChanged("rankings", [data.icc_rankings], () => {
      const tBox = document.getElementById("iccTeamsBox");
      const pBox = document.getElementById("iccPlayersBox");
      const rk = data.icc_rankings || {};
      if (tBox) {
        const odi = rk.odi_teams || [];
        const maxR = Math.max(...odi.map((t) => Number(t.rating || 0)), 1);
        tBox.innerHTML = `
          <div class="crex-subhead">ICC ODI TEAM RATINGS</div>
          ${odi.map((t) => `
            <div class="meter-row anim-card">
              <div class="meter-head"><span><span class="rank-pill" style="margin-right:6px;">#${t.rank}</span> ${t.team}</span><span style="color:var(--gold)">${t.rating}</span></div>
              <div class="meter-track"><div class="meter-fill" style="width:${Math.round((Number(t.rating || 0) / maxR) * 100)}%"></div></div>
            </div>`).join("")}`;
      }
      if (pBox) {
        pBox.innerHTML = `
          <div class="crex-subhead">ICC TOP PLAYERS</div>
          <div class="stat-grid-2" style="margin-bottom:14px;">
            ${(rk.top_players || []).map((pl) => `
              <div class="stat-box anim-card">
                <div class="stat-lbl">${pl.role} • ${pl.team}</div>
                <div style="font-size:20px;font-weight:800;color:#fff;margin:4px 0;">${pl.name}</div>
                <div class="stat-val" style="color:#38bdf8;font-size:24px;">${pl.rating}</div>
              </div>`).join("")}
          </div>
          <div class="crex-subhead">ICC T20I TOP TEAMS</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${(rk.t20_teams || []).map((t) => `<span class="nav-link" style="cursor:default;">#${t.rank} ${t.team} • <strong style="color:var(--gold)">${t.rating}</strong></span>`).join("")}
          </div>`;
      }
    });
  }

  function _pickCap(xi, fb) {
    if (Array.isArray(xi) && xi.length) {
      const c = xi.find((x) => /\(C\)/i.test(x));
      return c || `${xi[0]} (C)`;
    }
    return fb;
  }

  if (pageType === "prematch") {
    renderIfChanged("prematch", [data.batting_team, data.bowling_team, data.match_title, data.match_date, data.venue, data.weather, data.venue_stats, data.team_form, data.team_comparison, data.head_to_head], () => {
      const heroBox = document.getElementById("prematchHeroBox");
      const briefBox = document.getElementById("prematchBriefBox");
      const kicker = document.getElementById("prematchKicker");
      if (kicker) kicker.textContent = `MATCHDAY SHOW • ${(data.match_title || data.series_name || "IND VS NZ 2026").toUpperCase()}`;
      const w = data.weather || {};
      const vs = data.venue_stats || {};
      const cmp = data.team_comparison || {};
      const t1 = data.batting_team || "NZ";
      const t2 = data.bowling_team || "IND";
      const formA = (data.team_form && data.team_form.batting) ? data.team_form.batting : ["D", "W", "W", "L", "W"];
      const formB = (data.team_form && data.team_form.bowling) ? data.team_form.bowling : ["D", "D", "W", "W", "L"];

      if (heroBox) {
        heroBox.innerHTML = `
          <div class="crex-subhead">${(data.series_name || "IND vs NZ 2026").toUpperCase()} • ${data.match_date || "FRIDAY, 27 NOV • 3:30 AM"}</div>
          <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:14px;padding:14px;border-radius:14px;background:rgba(15,23,42,0.72);border:1px solid rgba(255,255,255,0.1)">
            <div style="display:flex;align-items:center;gap:12px">
              <div style="width:64px;height:42px;border-radius:8px;overflow:hidden;border:1px solid rgba(255,255,255,0.2)">${flagSvg(t1)}</div>
              <div>
                <div style="font-family:'Barlow Condensed',sans-serif;font-size:38px;font-weight:800;line-height:1">${t1}</div>
                <div style="font-size:11px;color:#94a3b8;margin-top:4px">${formA.map((r) => `<span style="display:inline-block;padding:1px 5px;border-radius:4px;margin-right:2px;font-weight:800;background:${r === "W" ? "rgba(34,197,94,0.2)" : (r === "L" ? "rgba(239,68,68,0.2)" : "rgba(148,163,184,0.24)")};color:${r === "W" ? "#4ade80" : (r === "L" ? "#f87171" : "#cbd5e1")}">${r}</span>`).join("")}</div>
              </div>
            </div>
            <div style="text-align:center">
              <div style="font-family:'Barlow Condensed',sans-serif;font-size:28px;font-weight:800;color:var(--gold)">VS</div>
              <div style="font-size:11px;color:#cbd5e1;font-weight:700">${data.head_to_head || "NZ 6 - 2 IND"}</div>
            </div>
            <div style="display:flex;align-items:center;justify-content:flex-end;gap:12px;text-align:right">
              <div>
                <div style="font-family:'Barlow Condensed',sans-serif;font-size:38px;font-weight:800;line-height:1">${t2}</div>
                <div style="font-size:11px;color:#94a3b8;margin-top:4px">${formB.map((r) => `<span style="display:inline-block;padding:1px 5px;border-radius:4px;margin-right:2px;font-weight:800;background:${r === "W" ? "rgba(34,197,94,0.2)" : (r === "L" ? "rgba(239,68,68,0.2)" : "rgba(148,163,184,0.24)")};color:${r === "W" ? "#4ade80" : (r === "L" ? "#f87171" : "#cbd5e1")}">${r}</span>`).join("")}</div>
              </div>
              <div style="width:64px;height:42px;border-radius:8px;overflow:hidden;border:1px solid rgba(255,255,255,0.2)">${flagSvg(t2)}</div>
            </div>
          </div>
          <div style="margin-top:12px;padding:14px 16px;border-radius:14px;background:linear-gradient(135deg,rgba(245,158,11,0.16),rgba(59,130,246,0.16));border:1px solid rgba(245,158,11,0.35);display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:16px">
            <div>
              <div style="font-size:11px;letter-spacing:1.4px;color:#fcd34d;font-weight:800">MATCH CENTER &amp; VENUE</div>
              <div style="font-size:13px;color:#e2e8f0;margin-top:2px">${data.venue || "Hagley Oval, Christchurch"}</div>
            </div>
            <div style="text-align:right">
              <div style="font-size:10px;letter-spacing:1.2px;color:#93c5fd;font-weight:800">SCORE</div>
              <div style="font-family:'Barlow Condensed',sans-serif;font-size:30px;font-weight:800;color:#fde047;letter-spacing:1px">${t1} ${data.runs}/${data.wickets}</div>
            </div>
            <div style="text-align:right;padding-left:14px;border-left:1px solid rgba(255,255,255,0.16)">
              <div style="font-size:10px;letter-spacing:1.2px;color:#93c5fd;font-weight:800">OVERS</div>
              <div style="font-family:'Barlow Condensed',sans-serif;font-size:30px;font-weight:800;color:#fff;letter-spacing:1px">${data.overs}</div>
            </div>
          </div>
          <div class="weather-grid" style="margin-top:12px">
            <div class="weather-tile anim-card"><div class="wt-val">${w.temp || "12.2°C"}</div><div class="wt-lbl">TEMP</div></div>
            <div class="weather-tile anim-card"><div class="wt-val">${w.condition || "Clear"}</div><div class="wt-lbl">SKY</div></div>
            <div class="weather-tile anim-card"><div class="wt-val">${w.humidity || "62%"}</div><div class="wt-lbl">HUMIDITY</div></div>
            <div class="weather-tile anim-card"><div class="wt-val">${w.rain_chance || "16%"}</div><div class="wt-lbl">RAIN</div></div>
          </div>`;
      }
      if (briefBox) {
        const bcast = cmp.broadcast || "Sony Sports TEN Network, Sony LIV, DD Sports";
        const cap1 = _pickCap(data.batting_xi, t1.includes("NZ") ? "TOM LATHAM (C)" : "SHUBMAN GILL (C)");
        const cap2 = _pickCap(data.bowling_xi, t2.includes("IND") ? "SHUBMAN GILL (C)" : "TOM LATHAM (C)");
        briefBox.innerHTML = `
          <div class="crex-subhead">TEST MATCH TALKING POINTS &amp; BROADCAST</div>
          <div class="info-list" style="display:grid;gap:10px">
            <div class="tp-card anim-card"><span class="tp-tag">TOUR</span><div><strong>India Tour of New Zealand 2026</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">IND won T20Is 3-2 &amp; ODIs 3-1 • 1st Test in Wellington Drawn • 2nd Test Series Decider at Christchurch.</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">PITCH</span><div><strong>${vs.pace_pct ?? 88}% Pace vs ${vs.spin_pct ?? 12}% Spin at ${data.venue || "Hagley Oval"}</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Seamers dominate with ${vs.pace_wkts ?? 267} wickets (${vs.pace_pct ?? 88}%). Avg 1st/2nd innings: ${vs.avg_1st ?? 269}/${vs.avg_2nd ?? 280}.</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">LEADERS</span><div><strong>${cap1} vs ${cap2}</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">${data.toss || "IND WON THE TOSS AND CHOSE TO BOWL"} • Gurnoor Brar makes Test debut for India.</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">LIVE TV</span><div><strong>${bcast}</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">${data.match_date || "03:30 AM IST • 11:00 AM Local"} • Live Ball-by-Ball Coverage</div></div></div>
          </div>`;
      }
    });
  }

  if (pageType === "toss") {
    renderIfChanged("toss", [data.batting_team, data.bowling_team, data.toss, data.venue, data.venue_stats, data.weather, data.umpires, data.series_name, data.batting_xi, data.bowling_xi], () => {
      const heroBox = document.getElementById("tossHeroBox");
      const impactBox = document.getElementById("tossImpactBox");
      const kicker = document.getElementById("tossKicker");
      const titleEl = document.getElementById("tossTitle");
      if (kicker) kicker.textContent = `COIN TOSS • ${(data.match_title || data.series_name || "IND VS NZ 2026").toUpperCase()}`;

      const t1 = data.batting_team || "NZ";
      const t2 = data.bowling_team || "IND";
      const tossText = String(data.toss || "IND WON THE TOSS AND CHOSE TO BOWL").trim();
      const tossUpper = tossText.toUpperCase();
      const hasResult = tossUpper.includes("WON THE TOSS") || tossUpper.includes("CHOSE") || tossUpper.includes("ELECTED") || tossUpper.includes("OPTED");
      const batFirst = tossUpper.includes("BAT");
      const vs = data.venue_stats || {};
      const batPct = Number(vs.win_bat_first ?? 13);
      const bowlPct = Number(vs.win_bowl_first ?? 39);
      const w = data.weather || {};
      const ump = data.umpires || {};

      if (titleEl) titleEl.textContent = hasResult ? "TOSS RESULT & TACTICAL CALL" : "TOSS CENTER & PITCH DECISION";

      if (heroBox) {
        const capA = _pickCap(data.batting_xi, t1.includes("IND") ? "SHUBMAN GILL (C)" : "TOM LATHAM (C)");
        const capB = _pickCap(data.bowling_xi, t2.includes("IND") ? "SHUBMAN GILL (C)" : "TOM LATHAM (C)");
        const bannerHtml = hasResult
          ? `<div class="toss-winner-banner anim-card">
               <div style="font-size:11px;letter-spacing:1.4px;color:#fde047;font-weight:800">OFFICIAL TOSS UPDATE</div>
               <div style="font-family:'Barlow Condensed',sans-serif;font-size:32px;font-weight:800;color:#fff;line-height:1.08;margin-top:4px">${tossUpper}</div>
               <span class="toss-decision-badge">${batFirst ? "BATTING FIRST • SETTING A FIRST-INNINGS TOTAL" : "BOWLING FIRST • EXPLOITING GREEN SEAM EARLY"}</span>
             </div>`
          : `<div class="toss-coin-stage anim-card">
               <div class="toss-coin">TOSS</div>
               <div style="flex:1">
                 <div style="font-size:11px;letter-spacing:1.4px;color:#fde047;font-weight:800">OFFICIAL COIN TOSS</div>
                 <div style="font-family:'Barlow Condensed',sans-serif;font-size:30px;font-weight:800;color:#fff;line-height:1.05;margin-top:2px">${tossUpper}</div>
                 <div style="font-size:12px;color:#cbd5e1;margin-top:4px">${data.venue || "Hagley Oval, Christchurch"}</div>
               </div>
             </div>`;

        heroBox.innerHTML = `
          <div class="crex-subhead">CAPTAINS AT THE MIDDLE • ${t1} VS ${t2}</div>
          ${bannerHtml}
          <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;margin-top:12px;padding:12px 14px;border-radius:12px;background:rgba(15,23,42,0.72);border:1px solid rgba(255,255,255,0.1)">
            <div style="display:flex;align-items:center;gap:10px">
              <div style="width:52px;height:34px;border-radius:6px;overflow:hidden;border:1px solid rgba(255,255,255,0.2)">${flagSvg(t1)}</div>
              <div>
                <div style="font-family:'Barlow Condensed',sans-serif;font-size:26px;font-weight:800;line-height:1">${t1}</div>
                <div style="font-size:11px;color:#93c5fd;font-weight:700">${capA}</div>
              </div>
            </div>
            <div style="font-family:'Barlow Condensed',sans-serif;font-size:22px;font-weight:800;color:var(--gold)">VS</div>
            <div style="display:flex;align-items:center;justify-content:flex-end;gap:10px;text-align:right">
              <div>
                <div style="font-family:'Barlow Condensed',sans-serif;font-size:26px;font-weight:800;line-height:1">${t2}</div>
                <div style="font-size:11px;color:#fde047;font-weight:700">${capB}</div>
              </div>
              <div style="width:52px;height:34px;border-radius:6px;overflow:hidden;border:1px solid rgba(255,255,255,0.2)">${flagSvg(t2)}</div>
            </div>
          </div>
          <div class="weather-grid" style="margin-top:12px">
            <div class="weather-tile anim-card"><div class="wt-val">${w.temp || "12.2°C"}</div><div class="wt-lbl">TEMP</div></div>
            <div class="weather-tile anim-card"><div class="wt-val">${w.humidity || "62%"}</div><div class="wt-lbl">HUMIDITY</div></div>
            <div class="weather-tile anim-card"><div class="wt-val">${vs.avg_1st || 269}</div><div class="wt-lbl">AVG 1ST INN</div></div>
            <div class="weather-tile anim-card"><div class="wt-val">${vs.highest_total || "659-6"}</div><div class="wt-lbl">HIGHEST TOTAL</div></div>
          </div>`;
      }

      if (impactBox) {
        const sumPct = Math.max(1, batPct + bowlPct);
        const batNorm = Math.round((batPct / sumPct) * 100);
        const bowlNorm = 100 - batNorm;
        impactBox.innerHTML = `
          <div class="crex-subhead">${(data.venue || "HAGLEY OVAL").toUpperCase()} TOSS BIAS &amp; IMPACT</div>
          <div class="anim-card" style="padding:12px 14px;border-radius:12px;background:rgba(15,23,42,0.7);border:1px solid rgba(255,255,255,0.1);margin-bottom:10px">
            <div style="display:flex;justify-content:space-between;font-weight:800;font-size:14px;margin-bottom:6px">
              <span style="color:#60a5fa">BAT FIRST WIN: ${batPct}%</span>
              <span style="color:#fde047">BOWL FIRST WIN: ${bowlPct}%</span>
            </div>
            <div class="split-bar" style="height:12px">
              <div class="split-fill-a" style="width:${batNorm}%"></div>
              <div class="split-fill-b" style="width:${bowlNorm}%"></div>
            </div>
            <div style="font-size:12px;color:#cbd5e1;margin-top:6px">Last ${vs.matches || 23} matches at venue • Pace ${vs.pace_pct ?? 88}% vs Spin ${vs.spin_pct ?? 12}%</div>
          </div>
          <div class="info-list" style="display:grid;gap:9px">
            <div class="tp-card anim-card"><span class="tp-tag">SEAM</span><div><strong>Day 1 Seam &amp; Bounce Advantage</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Bowling first holds a ${bowlPct}% vs ${batPct}% edge here as seamers take ${vs.pace_pct ?? 88}% of wickets.</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">PITCH</span><div><strong>1st vs 2nd Innings Avg: ${vs.avg_1st || 269} vs ${vs.avg_2nd || 280}</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Surface flattens out once the new-ball lacquer wears off — highest total ${vs.highest_total || "659-6"}.</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">OFFICIALS</span><div><strong>Match Officials on Duty</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Umpires: ${ump.on_field || "Paul Reiffel, Richard Illingworth"} • Third: ${ump.third || "Kumar Dharmasena"} • Referee: ${ump.referee || "Ranjan Madugalle"}</div></div></div>
          </div>`;
      }
    });
  }

  if (pageType === "key_battles") {
    renderIfChanged("key_battles", [data.batting_team, data.bowling_team, data.striker, data.non_striker, data.bowler, data.batters_list, data.bowlers_list, data.series_name], () => {
      const kicker = document.getElementById("battlesKicker");
      if (kicker) kicker.textContent = `HEAD-TO-HEAD MATCHUPS • ${(data.match_title || data.series_name || "IND VS NZ 2026").toUpperCase()}`;
      const leftBox = document.getElementById("battlesLeftBox");
      const rightBox = document.getElementById("battlesRightBox");
      const t1 = data.batting_team || "NZ";
      const t2 = data.bowling_team || "IND";
      const isIndNz = /IND|NZ/i.test(t1) && /IND|NZ/i.test(t2);
      const battlesA = isIndNz ? [
        { title: "DAY 1 RESISTANCE VS PACE", p1: "TOM BLUNDELL", r1: `${data.striker?.name === "TOM BLUNDELL" ? `${data.striker.runs}* (${data.striker.balls})` : "53* (117)"} • Counter-Attacking WK`, p2: "AKASH DEEP", r2: "2-52 (21.0) • Top-Order Strikes", pct: 54 },
        { title: "CAPTAINS' TACTICAL CLASH", p1: "TOM LATHAM", r1: "59 (128) • NZ WTC Runs Record", p2: "JASPRIT BUMRAH", r2: "0-37 (19.0) • 1.95 Econ Seam Spearhead", pct: 52 },
      ] : [
        { title: "TOP ORDER VS STRIKE BOWLER", p1: data.striker?.name || "STRIKER", r1: `${data.striker?.runs ?? 0} (${data.striker?.balls ?? 0})`, p2: data.bowler?.name || "BOWLER", r2: `${data.bowler?.wickets ?? 0}-${data.bowler?.runs_conceded ?? 0} (${data.bowler?.overs || "0.0"})`, pct: 55 },
        { title: "PARTNERSHIP ANCHOR", p1: data.non_striker?.name || "NON-STRIKER", r1: `${data.non_striker?.runs ?? 0} (${data.non_striker?.balls ?? 0})`, p2: (data.bowlers_list?.[0]?.name) || "PACE ATTACK", r2: "New-Ball Pressure", pct: 52 },
      ];
      const battlesB = isIndNz ? [
        { title: "LATE-DAY COUNTER-PUNCH", p1: "GLENN PHILLIPS", r1: `${data.non_striker?.name === "GLENN PHILLIPS" ? `${data.non_striker.runs}* (${data.non_striker.balls})` : "36* (64)"} • Aggressive Middle Order`, p2: "WASHINGTON SUNDAR", r2: "1-36 (9.0) • Dismissed Daryl Mitchell", pct: 56 },
        { title: "UPCOMING 2ND INNINGS DUEL", p1: "SHUBMAN GILL", r1: "India Captain • Double-Ton Form", p2: "KYLE JAMIESON", r2: "Steep Christchurch Bounce", pct: 55 },
      ] : [
        { title: "MIDDLE-OVERS CONTROL", p1: (data.batters_list?.[2]?.name) || data.striker?.name || "BATTER", r1: "Key Middle Order", p2: (data.bowlers_list?.[1]?.name) || data.bowler?.name || "SPINNER", r2: "Economy & Control", pct: 50 },
        { title: "FINISHING DUEL", p1: (data.batters_list?.[3]?.name) || data.non_striker?.name || "FINISHER", r1: "Power Hitter", p2: (data.bowlers_list?.[2]?.name) || data.bowler?.name || "DEATH BOWLER", r2: "Yorkers & Variations", pct: 53 },
      ];
      const renderBattleList = (heading, items) => `
        <div class="crex-subhead">${heading}</div>
        <div style="display:grid;gap:12px;margin-top:8px">
          ${items.map((b, idx) => `
            <div class="battle-card anim-card" style="animation-delay:${idx * 70}ms">
              <div style="font-size:10px;letter-spacing:1.3px;color:var(--gold);font-weight:800;margin-bottom:6px">${b.title}</div>
              <div class="battle-vs-row">
                <div style="display:flex;align-items:center;gap:10px">
                  <img src="${playerPhoto(b.p1, "/assets/batting_hero.jpg")}" onerror="this.src='/assets/batting_hero.jpg'" alt="${b.p1}" style="width:48px;height:48px;border-radius:50%;object-fit:cover;object-position:top center;border:1.5px solid #60a5fa;flex-shrink:0" />
                  <div>
                    <div style="font-family:'Barlow Condensed',sans-serif;font-size:24px;font-weight:800;color:#93c5fd;line-height:1">${b.p1}</div>
                    <div style="font-size:11px;color:#cbd5e1;margin-top:2px">${b.r1}</div>
                  </div>
                </div>
                <div style="font-family:'Barlow Condensed',sans-serif;font-size:20px;font-weight:800;color:var(--gold);padding:4px 10px;border-radius:999px;background:rgba(255,212,38,0.12);border:1px solid rgba(255,212,38,0.35)">VS</div>
                <div style="display:flex;align-items:center;justify-content:flex-end;gap:10px;text-align:right">
                  <div>
                    <div style="font-family:'Barlow Condensed',sans-serif;font-size:24px;font-weight:800;color:#fde047;line-height:1">${b.p2}</div>
                    <div style="font-size:11px;color:#cbd5e1;margin-top:2px">${b.r2}</div>
                  </div>
                  <img src="${playerPhoto(b.p2, "/assets/bowling_hero.jpg")}" onerror="this.src='/assets/bowling_hero.jpg'" alt="${b.p2}" style="width:48px;height:48px;border-radius:50%;object-fit:cover;object-position:top center;border:1.5px solid #fde047;flex-shrink:0" />
                </div>
              </div>
              <div class="split-bar" style="height:8px;margin-top:10px">
                <div class="split-fill-a" style="width:${b.pct}%"></div>
                <div class="split-fill-b" style="width:${100 - b.pct}%"></div>
              </div>
            </div>`).join("")}
        </div>`;
      if (leftBox) leftBox.innerHTML = renderBattleList(`${t1} BATTING VS ${t2} BOWLING`, battlesA);
      if (rightBox) rightBox.innerHTML = renderBattleList(`KEY CONTESTS &amp; UPCOMING DUELS`, battlesB);
    });
  }

  if (pageType === "road_to_semi") {
    renderIfChanged("road_to_semi", [data.batting_team, data.bowling_team, data.team_form, data.points_table, data.series_leaders, data.series_name, data.head_to_head], () => {
      const kicker = document.getElementById("roadKicker");
      const titleEl = document.querySelector(".page-title");
      if (kicker) kicker.textContent = `TOUR TRACKER • ${(data.series_name || "INDIA TOUR OF NEW ZEALAND 2026").toUpperCase()}`;
      if (titleEl) titleEl.textContent = "SERIES TRACKER & WTC RACE";
      const boxA = document.getElementById("roadTeamABox");
      const boxB = document.getElementById("roadTeamBBox");
      const t1 = data.batting_team || "NZ";
      const t2 = data.bowling_team || "IND";
      const formA = (data.team_form && data.team_form.batting) ? data.team_form.batting : ["D", "W", "W", "L", "W"];
      const formB = (data.team_form && data.team_form.bowling) ? data.team_form.bowling : ["D", "D", "W", "W", "L"];

      if (boxA) {
        boxA.innerHTML = `
          <div class="crex-subhead">${t1} • HOME TEST RECORD &amp; WTC PUSH</div>
          <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-radius:12px;background:rgba(37,99,235,0.16);border:1px solid rgba(96,165,250,0.35);margin-bottom:10px">
            <div style="display:flex;align-items:center;gap:10px">
              <div style="width:52px;height:34px;border-radius:6px;overflow:hidden">${flagSvg(t1)}</div>
              <div>
                <div style="font-family:'Barlow Condensed',sans-serif;font-size:28px;font-weight:800;line-height:1">${t1}</div>
                <div style="font-size:11px;color:#93c5fd;font-weight:700">WTC 66.67% PCT • H2H ${data.head_to_head || "NZ 6 - 2 IND"}</div>
              </div>
            </div>
            <div>${formA.map((r) => `<span style="display:inline-block;padding:2px 6px;border-radius:4px;margin-left:3px;font-weight:800;font-size:11px;background:${r === "W" ? "rgba(34,197,94,0.22)" : (r === "L" ? "rgba(239,68,68,0.22)" : "rgba(148,163,184,0.24)")};color:${r === "W" ? "#4ade80" : (r === "L" ? "#f87171" : "#cbd5e1")}">${r}</span>`).join("")}</div>
          </div>
          <div style="display:grid;gap:9px">
            <div class="tp-card anim-card"><span class="tp-tag">1ST TEST</span><div><strong>Wellington Draw (368 &amp; 239/5)</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Batted out Day 5 against India's 720/9d to keep the 2-Test series level 0-0.</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">LEAD</span><div><strong>Tom Latham &amp; Tom Blundell Half-Centuries</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Latham (59) &amp; Blundell (53*) guided NZ to 246/5 at Day 1 Stumps in Christchurch.</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">PACE</span><div><strong>4-Pronged Kiwi Pace Attack</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Matt Henry, Kyle Jamieson, Nathan Smith &amp; Jacob Duffy ready for Day 2-3 seam.</div></div></div>
          </div>`;
      }

      if (boxB) {
        boxB.innerHTML = `
          <div class="crex-subhead">${t2} • WHITE-BALL DOMINANCE &amp; TEST BID</div>
          <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-radius:12px;background:rgba(245,158,11,0.16);border:1px solid rgba(250,204,21,0.35);margin-bottom:10px">
            <div style="display:flex;align-items:center;gap:10px">
              <div style="width:52px;height:34px;border-radius:6px;overflow:hidden">${flagSvg(t2)}</div>
              <div>
                <div style="font-family:'Barlow Condensed',sans-serif;font-size:28px;font-weight:800;line-height:1">${t2}</div>
                <div style="font-size:11px;color:#fde047;font-weight:700">T20I 3-2 WIN • ODI 3-1 WIN • WTC 50.00%</div>
              </div>
            </div>
            <div>${formB.map((r) => `<span style="display:inline-block;padding:2px 6px;border-radius:4px;margin-left:3px;font-weight:800;font-size:11px;background:${r === "W" ? "rgba(34,197,94,0.22)" : (r === "L" ? "rgba(239,68,68,0.22)" : "rgba(148,163,184,0.24)")};color:${r === "W" ? "#4ade80" : (r === "L" ? "#f87171" : "#cbd5e1")}">${r}</span>`).join("")}</div>
          </div>
          <div style="display:grid;gap:9px">
            <div class="tp-card anim-card"><span class="tp-tag">SERIES</span><div><strong>T20I &amp; ODI Series Champions</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">India captured the T20Is (3-2) &amp; ODIs (3-1) before piling up 720/9 in the 1st Test.</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">SEAM</span><div><strong>Akash Deep (2-52) &amp; Debutant Gurnoor Brar</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">India's pace quartet kept NZ to 2.89 RPO on Day 1 alongside Bumrah's 1.95 econ.</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">GOAL</span><div><strong>Chasing First Test Series Win in NZ Since 2009</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Victory at Hagley Oval would complete an unforgettable all-format tour sweep.</div></div></div>
          </div>`;
      }
    });
  }

  if (pageType === "players_to_watch") {
    renderIfChanged("players_to_watch", [data.batting_team, data.bowling_team, data.striker, data.bowler], () => {
      const boxA = document.getElementById("watchTeamABox");
      const boxB = document.getElementById("watchTeamBBox");
      const t1 = data.batting_team || "NZ";
      const t2 = data.bowling_team || "IND";
      const indStars = [
        { name: "SHUBMAN GILL (C)", role: "CAPTAIN & #4 BATTER", stat: "720/9 IN 1ST TEST", note: "Leading India's batting resurgence in New Zealand conditions." },
        { name: "JASPRIT BUMRAH", role: "PACE SPEARHEAD", stat: "19.0-4-37-0 • 1.95 ER", note: "Relentless accuracy & late seam movement with the new and old ball." },
        { name: "AKASH DEEP", role: "STRIKE SEAMER", stat: "2-52 ON DAY 1", note: "Dismissed Tom Latham & Rachin Ravindra in pivotal Day 1 spells." },
      ];
      const nzStars = [
        { name: "TOM LATHAM (C)", role: "CAPTAIN & OPENER", stat: "59 (128) • WTC RECORD", note: "Became New Zealand's highest WTC run-scorer during Day 1." },
        { name: "TOM BLUNDELL", role: "WK • ANCHOR", stat: "53* (117) • NOT OUT", note: "Unbeaten half-century anchoring New Zealand past 245 on Day 1." },
        { name: "KYLE JAMIESON", role: "ALL-ROUND SEAMER", stat: "2M BOUNCE THREAT", note: "Extracts steep carry on his home surface at Hagley Oval." },
      ];
      const renderWatch = (team, stars, accent) => `
        <div class="crex-subhead">${team} • KEY X-FACTORS</div>
        <div style="display:grid;gap:11px;margin-top:8px">
          ${stars.map((s, idx) => `
            <div class="watch-card anim-card" style="animation-delay:${idx * 70}ms">
              <div style="display:flex;align-items:center;gap:12px">
                <img src="${playerPhoto(s.name, team.includes("IND") ? "/assets/batting_hero.jpg" : "/assets/bowling_hero.jpg")}" onerror="this.src='/assets/batting_hero.jpg'" alt="${s.name}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;object-position:top center;border:2px solid ${accent};flex-shrink:0" />
                <div>
                  <span class="watch-role-tag">${s.role}</span>
                  <div style="font-family:'Barlow Condensed',sans-serif;font-size:25px;font-weight:800;color:${accent};margin-top:4px;line-height:1">${s.name}</div>
                  <div style="font-size:12px;color:#cbd5e1;margin-top:4px">${s.note}</div>
                </div>
              </div>
              <div style="text-align:right;flex-shrink:0">
                <div style="font-family:'Barlow Condensed',sans-serif;font-size:18px;font-weight:800;color:#fff;padding:6px 10px;border-radius:8px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12)">${s.stat}</div>
              </div>
            </div>`).join("")}
        </div>`;
      if (boxA) boxA.innerHTML = renderWatch(t1, t1.includes("IND") ? indStars : nzStars, "#93c5fd");
      if (boxB) boxB.innerHTML = renderWatch(t2, t2.includes("IND") ? indStars : nzStars, "#fde047");
    });
  }

  if (pageType === "predictions") {
    renderIfChanged("predictions", [data.batting_team, data.bowling_team, data.win_prob_batting, data.fan_poll, data.umpires, data.team_comparison, data.venue], () => {
      const leftBox = document.getElementById("predLeftBox");
      const rightBox = document.getElementById("predRightBox");
      const t1 = data.batting_team || "NZ";
      const t2 = data.bowling_team || "IND";
      const wpA = Number(data.win_prob_batting ?? 50);
      const wpB = Math.max(0, 100 - wpA);
      const fp = data.fan_poll || {};
      const fpA = Number(fp.batting_pct ?? 50);
      const fpB = Number(fp.bowling_pct ?? 50);
      const bcast = (data.team_comparison && data.team_comparison.broadcast) ? data.team_comparison.broadcast : "Sony Sports TEN Network, Sony LIV, DD Sports";

      if (leftBox) {
        leftBox.innerHTML = `
          <div class="crex-subhead">TEST WIN PREDICTOR &amp; FAN POLL</div>
          <div class="anim-card" style="padding:14px;border-radius:12px;background:rgba(15,23,42,0.72);border:1px solid rgba(255,255,255,0.1);margin-bottom:12px">
            <div style="font-size:11px;letter-spacing:1.2px;color:#94a3b8;font-weight:800;margin-bottom:6px">WIN PROBABILITY MODEL</div>
            <div style="display:flex;justify-content:space-between;font-family:'Barlow Condensed',sans-serif;font-size:28px;font-weight:800;margin-bottom:6px">
              <span style="color:#60a5fa">${t1} ${wpA}%</span>
              <span style="color:#fde047">${wpB}% ${t2}</span>
            </div>
            <div class="split-bar" style="height:14px">
              <div class="split-fill-a" style="width:${wpA}%"></div>
              <div class="split-fill-b" style="width:${wpB}%"></div>
            </div>
          </div>
          <div class="anim-card" style="padding:14px;border-radius:12px;background:rgba(15,23,42,0.72);border:1px solid rgba(255,255,255,0.1);margin-bottom:12px">
            <div style="display:flex;justify-content:space-between;font-size:11px;letter-spacing:1.2px;color:#94a3b8;font-weight:800;margin-bottom:6px">
              <span>LIVE FAN POLL</span>
              <span style="color:var(--gold)">${Number(fp.total_votes || 145288).toLocaleString()} VOTES</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-family:'Barlow Condensed',sans-serif;font-size:24px;font-weight:800;margin-bottom:6px">
              <span style="color:#60a5fa">${t1} ${fpA}%</span>
              <span style="color:#fde047">${fpB}% ${t2}</span>
            </div>
            <div class="split-bar" style="height:12px">
              <div class="split-fill-a" style="width:${fpA}%"></div>
              <div class="split-fill-b" style="width:${fpB}%"></div>
            </div>
          </div>
          <div class="tp-card anim-card"><span class="tp-tag">TV / OTT</span><div><strong>${bcast}</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Live from ${data.venue || "Hagley Oval, Christchurch"}</div></div></div>`;
      }

      if (rightBox) {
        rightBox.innerHTML = `
          <div class="crex-subhead">TEST MATCH SESSION SCHEDULE (IST)</div>
          <div style="display:grid;gap:10px;margin-top:8px">
            <div class="timeline-row anim-card"><span class="timeline-time">03:30 AM</span><div><strong>Session 1 • Morning Seam &amp; Toss</strong><div style="font-size:12px;color:#cbd5e1">Fresh green deck at Hagley Oval — high slip cordon intensity.</div></div></div>
            <div class="timeline-row anim-card"><span class="timeline-time">05:30 AM</span><div><strong>Lunch Break • Studio Review</strong><div style="font-size:12px;color:#cbd5e1">40-minute interval with pitch, wagon wheel &amp; speed analysis.</div></div></div>
            <div class="timeline-row anim-card"><span class="timeline-time">06:10 AM</span><div><strong>Session 2 &amp; Session 3 • Middle Overs</strong><div style="font-size:12px;color:#cbd5e1">80-over second new ball &amp; afternoon sun batter friendly phase.</div></div></div>
            <div class="timeline-row anim-card"><span class="timeline-time">10:30 AM</span><div><strong>Stumps • End of Day Recap</strong><div style="font-size:12px;color:#cbd5e1">Full scorecard, WTC table impact &amp; Day 2 projections.</div></div></div>
          </div>`;
      }
    });
  }

  if (pageType === "comparison") {
    renderIfChanged("comparison", [data.batting_team, data.bowling_team, data.team_comparison, data.points_table], () => {
      const barsBox = document.getElementById("compBarsBox");
      const starsBox = document.getElementById("compStarsBox");
      const cmp = data.team_comparison || {};
      const t1 = data.batting_team || "NZ";
      const t2 = data.bowling_team || "IND";
      const rows = [
        { lbl: "WIN RATE (LAST 10)", a: cmp.win_left || "70%", b: cmp.win_right || "60%", av: parseInt(cmp.win_left || "70", 10) || 70, bv: parseInt(cmp.win_right || "60", 10) || 60 },
        { lbl: "AVERAGE SCORE", a: cmp.avg_left || "379", b: cmp.avg_right || "418", av: parseInt(cmp.avg_left || "379", 10) || 379, bv: parseInt(cmp.avg_right || "418", 10) || 418 },
        { lbl: "HIGHEST SCORE", a: cmp.high_left || "601", b: cmp.high_right || "720", av: parseInt(cmp.high_left || "601", 10) || 601, bv: parseInt(cmp.high_right || "720", 10) || 720 },
        { lbl: "LOWEST SCORE", a: cmp.low_left || "113", b: cmp.low_right || "189", av: parseInt(cmp.low_left || "113", 10) || 113, bv: parseInt(cmp.low_right || "189", 10) || 189 },
      ];
      if (barsBox) {
        barsBox.innerHTML = `
          <div class="crex-subhead">${t1} VS ${t2} • OVERALL COMPARISON (LAST 10)</div>
          <div style="display:grid;gap:14px;margin-top:8px">
            ${rows.map((r) => {
              const tot = Math.max(r.av + r.bv, 1);
              const ap = Math.round((r.av / tot) * 100);
              const bp = 100 - ap;
              return `
                <div class="anim-card" style="padding:10px 12px;border-radius:12px;background:rgba(15,23,42,0.65);border:1px solid rgba(255,255,255,0.08)">
                  <div style="display:flex;justify-content:space-between;font-weight:800;font-size:15px;margin-bottom:6px">
                    <span style="color:${t1.includes("IND") ? "#60a5fa" : "#facc15"}">${t1}: ${r.a}</span>
                    <span style="font-size:11px;letter-spacing:1.2px;color:#94a3b8">${r.lbl}</span>
                    <span style="color:${t2.includes("IND") ? "#60a5fa" : "#facc15"}">${r.b} :${t2}</span>
                  </div>
                  <div class="split-bar" style="height:12px">
                    <div class="${t1.includes("IND") ? "split-fill-a" : "split-fill-b"}" style="width:${ap}%"></div>
                    <div class="${t2.includes("IND") ? "split-fill-a" : "split-fill-b"}" style="width:${bp}%"></div>
                  </div>
                </div>`;
            }).join("")}
          </div>`;
      }
      if (starsBox) {
        const nzStars = [
          { name: "TOM LATHAM (C)", role: "Captain & Opener (59)" },
          { name: "TOM BLUNDELL (WK)", role: "Unbeaten Anchor (53*)" },
          { name: "GLENN PHILLIPS", role: "Counter-Attack (36*)" },
          { name: "KYLE JAMIESON", role: "Bounce & Pace Weapon" },
        ];
        const indStars = [
          { name: "SHUBMAN GILL (C)", role: "Captain & #4 Batter" },
          { name: "YASHASVI JAISWAL", role: "Attacking Test Opener" },
          { name: "JASPRIT BUMRAH", role: "World-Class Spearhead" },
          { name: "AKASH DEEP", role: "Day 1 Strike Bowler (2-52)" },
        ];
        const starsA = t1.includes("IND") ? indStars : nzStars;
        const starsB = t2.includes("IND") ? indStars : nzStars;
        starsBox.innerHTML = `
          <div class="crex-subhead">KEY PLAYERS TO WATCH</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <div style="display:grid;gap:8px">
              <div style="font-size:12px;font-weight:800;color:#facc15;letter-spacing:1px">${t1} WATCHLIST</div>
              ${starsA.map((s) => `<div class="tp-card anim-card" style="padding:10px;display:flex;align-items:center;gap:10px"><img src="${playerPhoto(s.name, "/assets/batting_hero.jpg")}" onerror="this.src='/assets/batting_hero.jpg'" alt="${s.name}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;object-position:top center;border:1px solid rgba(250,204,21,0.45);flex-shrink:0" /><div><div style="font-weight:800;font-size:13px">${s.name}</div><div style="font-size:11px;color:#94a3b8">${s.role}</div></div></div>`).join("")}
            </div>
            <div style="display:grid;gap:8px">
              <div style="font-size:12px;font-weight:800;color:#60a5fa;letter-spacing:1px">${t2} WATCHLIST</div>
              ${starsB.map((s) => `<div class="tp-card anim-card" style="padding:10px;display:flex;align-items:center;gap:10px"><img src="${playerPhoto(s.name, "/assets/bowling_hero.jpg")}" onerror="this.src='/assets/bowling_hero.jpg'" alt="${s.name}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;object-position:top center;border:1px solid rgba(96,165,250,0.45);flex-shrink:0" /><div><div style="font-weight:800;font-size:13px">${s.name}</div><div style="font-size:11px;color:#94a3b8">${s.role}</div></div></div>`).join("")}
            </div>
          </div>`;
      }
    });
  }

  if (pageType === "news") {
    const loadNews = async () => {
      const leadBox = document.getElementById("newsLeadBox");
      const feedBox = document.getElementById("newsFeedBox");
      let internetItems = [];
      let dbNews = [];
      try {
        const r = await fetch("/api/news");
        if (r.ok) {
          const j = await r.json();
          internetItems = j.items || [];
          dbNews = j.news || [];
        }
      } catch {}
      const stateNews = Array.isArray(data.latest_news) ? data.latest_news : [];
      const rawCombined = [
        ...internetItems.map((n) => ({ title: n.title || "Cricket Update", summary: n.summary || "Latest match report.", tag: (n.source || "NEWS WIRE").toUpperCase() })),
        ...stateNews.map((n) => ({ title: n.title || n.headline || "Cricket Update", summary: n.summary || n.body || "Breaking update from the live cricket newsroom.", tag: (n.source || "NEWS WIRE").toUpperCase() })),
        ...dbNews.map((n) => ({ title: n.headline || n.title || "Studio News", summary: n.summary || n.body || "", tag: (n.category || "NEWS DESK").toUpperCase() })),
      ];
      const seenNews = new Set();
      const deduped = rawCombined.filter((n) => {
        const k = String(n.title || "").trim().toLowerCase().slice(0, 60);
        if (!k || seenNews.has(k)) return false;
        seenNews.add(k);
        return true;
      });
      const matchRx = /\b(NZ|NEW ZEALAND|CHRISTCHURCH|HAGLEY|2ND TEST|BLUNDELL|LATHAM|BUMRAH|GILL|PANT|AKASH|PHILLIPS|BRAR|JUREL|CONWAY|MITCHELL)\b/i;
      const avoidRx = /\b(IND-A|INDIA A|SL-A|SRI LANKA A|ASIA CUP|U19)\b/i;
      const relevant = deduped.filter((n) => matchRx.test(`${n.title} ${n.summary}`) && !avoidRx.test(`${n.title} ${n.summary}`));
      const combined = relevant.length >= 4 ? relevant : deduped.filter((n) => !avoidRx.test(`${n.title} ${n.summary}`));
      if (!combined.length) {
        combined.push(
          { title: "IND vs NZ 2nd Test Day 1: Blundell & Phillips Steady New Zealand to 246/5 at Stumps", summary: "After India elected to bowl in Christchurch, Akash Deep struck twice while Gurnoor Brar claimed a debut wicket.", tag: "STUMPS REPORT" },
          { title: "Tom Latham Registers Most WTC Runs for New Zealand With Determined 59", summary: "The Kiwi skipper led from the front at Hagley Oval before Akash Deep broke through.", tag: "MILESTONE" },
          { title: "Hagley Oval Surface Watch: Pacers Take 88% of Test Wickets", summary: "Cool 12°C Christchurch conditions and green grass ensure intense pace battle into Day 2.", tag: "PITCH DESK" }
        );
      }
      const lead = combined[0];
      if (leadBox) {
        leadBox.innerHTML = `
          <div class="crex-subhead">LEAD STORY • ${lead.tag}</div>
          <div class="potm-banner anim-card" style="flex-direction:column;align-items:flex-start;gap:10px;padding:18px">
            <span class="tp-tag" style="background:rgba(239,68,68,0.22);color:#fca5a5;border-color:rgba(239,68,68,0.4)">LIVE NEWSROOM</span>
            <div style="font-family:'Barlow Condensed',sans-serif;font-size:32px;font-weight:800;line-height:1.1;color:#fff">${lead.title}</div>
            <div style="font-size:14px;line-height:1.55;color:#cbd5e1">${lead.summary}</div>
          </div>
          <div class="tp-card anim-card" style="margin-top:12px">
            <span class="tp-tag">ON AIR</span>
            <div><strong>Studio Take</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Live discussion active with Host &amp; Expert — reacting to breaking cricket headlines.</div></div>
          </div>`;
      }
      if (feedBox) {
        feedBox.innerHTML = `
          <div class="crex-subhead">TRENDING HEADLINES (${combined.length})</div>
          <div style="display:grid;gap:9px">
            ${combined.slice(1, 6).map((item, i) => `
              <div class="tp-card anim-card" style="animation-delay:${i * 45}ms;padding:11px 13px">
                <span class="tp-tag">${item.tag}</span>
                <div>
                  <div style="font-weight:800;font-size:14px;color:#fff">${item.title}</div>
                  ${item.summary ? `<div style="font-size:12px;color:#94a3b8;margin-top:2px">${item.summary.slice(0, 110)}</div>` : ""}
                </div>
              </div>`).join("")}
          </div>`;
      }
    };
    renderIfChanged("news", [data.latest_news, data.match_title], () => { loadNews(); });
  }

  if (pageType === "other_matches") {
    renderIfChanged("other_matches", [data.points_table, data.series_name, data.venue, data.recent_h2h], () => {
      const mBox = document.getElementById("otherMatchesBox");
      const sBox = document.getElementById("otherStandingsBox");
      const pts = Array.isArray(data.points_table) ? data.points_table : [];
      const fixtures = [
        { comp: "1ST TEST • WELLINGTON (NOV 19-23)", a: "NZ", as: "368 & 239/5", b: "IND", bs: "720/9d", res: "Match Drawn" },
        { comp: "5TH ODI • IND VS NZ 2026", a: "IND", as: "209 (42.1)", b: "NZ", bs: "187 (48.1)", res: "IND Won (3-1 Series)" },
        { comp: "3RD T20I • IND VS NZ 2026", a: "NZ", as: "198/3 (20.0)", b: "IND", bs: "199/4 (13.2)", res: "IND Won by 6 wkts" },
        { comp: "5TH T20I • IND VS NZ 2026", a: "IND", as: "191/8 (20.0)", b: "NZ", bs: "195/3 (18.0)", res: "IND Won Series 3-2" },
      ];
      if (mBox) {
        mBox.innerHTML = `
          <div class="crex-subhead">INDIA TOUR OF NEW ZEALAND 2026 • RESULTS</div>
          <div style="display:grid;gap:10px">
            ${fixtures.map((f, i) => `
              <div class="anim-card" style="animation-delay:${i * 50}ms;padding:11px 13px;border-radius:12px;background:rgba(15,23,42,0.7);border:1px solid rgba(255,255,255,0.09)">
                <div style="display:flex;justify-content:space-between;font-size:10px;letter-spacing:1.1px;color:#94a3b8;font-weight:800;margin-bottom:5px">
                  <span>${f.comp}</span><span style="color:#4ade80">${f.res}</span>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:15px">
                  <span>${f.a} <span style="color:#fcd34d">${f.as}</span></span>
                  <span style="color:#64748b;font-size:12px">vs</span>
                  <span>${f.b} <span style="color:#93c5fd">${f.bs}</span></span>
                </div>
              </div>`).join("")}
          </div>`;
      }
      if (sBox) {
        const wtcFallback = [
          { team: "SOUTH AFRICA", w: 7, l: 2, nr: 0, nrr: "77.78%", pts: 84 },
          { team: "AUSTRALIA", w: 9, l: 4, nr: 0, nrr: "69.23%", pts: 108 },
          { team: "NEW ZEALAND", w: 4, l: 1, nr: 2, nrr: "66.67%", pts: 56 },
          { team: "INDIA", w: 5, l: 4, nr: 3, nrr: "50.00%", pts: 72 },
        ];
        const hasAus = pts.some((r) => /PAKISTAN|AUSTRALIA/i.test(r.team)) && pts.length === 6 && !String(pts[0]?.nrr || "").includes("%");
        const rows = (pts.length && !hasAus) ? pts.slice(0, 6) : wtcFallback;
        sBox.innerHTML = `
          <div class="crex-subhead">STANDINGS • WORLD TEST CHAMPIONSHIP 2025-27</div>
          <div style="display:grid;gap:8px">
            ${rows.map((row, idx) => `
              <div class="tp-card anim-card" style="justify-content:space-between;padding:10px 13px">
                <div style="display:flex;align-items:center;gap:10px">
                  <span class="tp-tag">${idx + 1}</span>
                  <div>
                    <div style="font-weight:800;font-size:14px">${row.team || row.name}</div>
                    <div style="font-size:11px;color:#94a3b8">${row.w ?? row.won ?? 0}W - ${row.l ?? row.lost ?? 0}L${row.nr ? ` - ${row.nr}D` : ""} • ${row.nrr || "0.00%"}</div>
                  </div>
                </div>
                <div style="font-family:'Barlow Condensed',sans-serif;font-size:24px;font-weight:800;color:var(--gold)">${row.pts ?? 0} PTS</div>
              </div>`).join("")}
          </div>`;
      }
    });
  }

  if (pageType === "stories_hub") {
    const loadStories = async () => {
      const spotBox = document.getElementById("storySpotlightBox");
      const qBox = document.getElementById("storyQueueBox");
      let stories = [];
      try {
        const r = await fetch("/api/stories");
        if (r.ok) { const j = await r.json(); stories = j.stories || []; }
      } catch {}
      const testStories = [
        { title: "Gurnoor Brar's Dream Test Debut", category: "DEBUT WATCH", host_line: "क्राइस्टचर्च में भारत के नए तेज़ गेंदबाज़ गुरनूर बरार ने डेब्यू टेस्ट में ही डेवोन कॉनवे को LBW कर खाता खोला!", expert_line: "प्रसिद्ध कृष्णा की जगह आए गुरनूर ने पहली ही पारी में सही हार्ड लेंथ पकड़ी!" },
        { title: "Bumrah's New Run-Up & Control", category: "PACE CRAFT", host_line: "जसप्रीत बुमराह ने हेगले ओवल में 19 ओवर में मात्र 37 रन दिए — 1.95 की इकॉनमी!", expert_line: "नए रन-अप के साथ भी बुमराह की सीम पोज़िशन और सटीकता कमाल की रही है!" },
        { title: "Latham's WTC Record & Blundell Fightback", category: "TEST GRIT", host_line: "टॉम लैथम ने 59 रन बनाते ही न्यूज़ीलैंड के लिए WTC में सर्वाधिक रनों का रिकॉर्ड बनाया!", expert_line: "फिर टॉम ब्लंडेल और ग्लेन फिलिप्स ने 62 रनों की नाबाद साझेदारी से दिन 1 बचा लिया!" },
      ];
      if (!stories.length) stories = testStories;
      const lead = testStories[0] || stories[0];
      if (spotBox) {
        spotBox.innerHTML = `
          <div class="crex-subhead">FEATURED STORY • ${(lead.category || "DRESSING ROOM").toUpperCase()}</div>
          <div class="potm-banner anim-card" style="flex-direction:column;align-items:flex-start;gap:10px;padding:18px">
            <span class="tp-tag">STORY SPOTLIGHT</span>
            <div style="font-family:'Barlow Condensed',sans-serif;font-size:32px;font-weight:800;color:#fff">${lead.title || (lead.topic || lead.category || "CRICKET STORY").replace(/_/g, " ").toUpperCase()}</div>
            <div style="font-size:15px;line-height:1.55;color:#fde68a">🎙️ ${lead.host_line}</div>
            <div style="font-size:14px;line-height:1.5;color:#cbd5e1">💬 ${lead.expert_line}</div>
          </div>`;
      }
      if (qBox) {
        const rest = [...testStories.slice(1), ...stories.slice(0, 3)];
        qBox.innerHTML = `
          <div class="crex-subhead">MORE CRICKET STORIES (${rest.length})</div>
          <div style="display:grid;gap:10px">
            ${rest.slice(0, 4).map((st, i) => `
              <div class="tp-card anim-card" style="animation-delay:${i * 45}ms;padding:11px 13px">
                <span class="tp-tag">${(st.category || st.topic || "STORY").replace(/_/g, " ").toUpperCase().slice(0, 12)}</span>
                <div>
                  <div style="font-weight:800;font-size:14px;color:#fff">${st.title || (st.topic || st.category || "DRESSING ROOM TALE").replace(/_/g, " ").toUpperCase()}</div>
                  <div style="font-size:12px;color:#94a3b8;margin-top:2px">${(st.host_line || "").slice(0, 95)}</div>
                </div>
              </div>`).join("")}
          </div>`;
      }
    };
    renderIfChanged("stories_hub", [data.match_title, data.match_status], () => { loadStories(); });
  }

  if (pageType === "experience") {
    renderIfChanged("experience", [data.venue, data.venue_stats, data.match_status], () => {
      const fBox = document.getElementById("expFieldBox");
      const nBox = document.getElementById("expNotesBox");
      if (fBox) {
        fBox.innerHTML = `
          <div class="crex-subhead">CAPTAIN'S TEST FIELD RADAR • SLIP CORDON</div>
          <div style="display:flex;align-items:center;justify-content:center;padding:8px">
            <svg viewBox="0 0 260 220" style="width:100%;max-width:340px;height:auto">
              <ellipse cx="130" cy="110" rx="116" ry="96" fill="rgba(22,101,52,0.45)" stroke="#4ade80" stroke-width="2.5"/>
              <ellipse cx="130" cy="110" rx="64" ry="52" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5" stroke-dasharray="5 4"/>
              <rect x="122" y="88" width="16" height="44" rx="2" fill="#d97706" opacity="0.85"/>
              <circle cx="130" cy="95" r="4" fill="#fff"/>
              <circle cx="118" cy="68" r="4.5" fill="#38bdf8"/><circle cx="108" cy="70" r="4.5" fill="#38bdf8"/><circle cx="98" cy="74" r="4.5" fill="#38bdf8"/>
              <circle cx="72" cy="112" r="5" fill="#38bdf8"/><circle cx="188" cy="112" r="5" fill="#38bdf8"/>
              <circle cx="94" cy="154" r="5" fill="#38bdf8"/><circle cx="168" cy="154" r="5" fill="#38bdf8"/>
              <circle cx="130" cy="24" r="5.5" fill="#facc15"/><circle cx="218" cy="140" r="5.5" fill="#facc15"/>
              <text x="130" y="213" text-anchor="middle" fill="#cbd5e1" font-size="10" font-weight="700">3 SLIPS + GULLY • CATCHING RING</text>
            </svg>
          </div>
          <div class="stat-grid-2">
            <div class="stat-box anim-card"><div class="stat-lbl">CLOSE CATCHERS</div><div class="stat-val" style="color:#38bdf8">4</div></div>
            <div class="stat-box anim-card"><div class="stat-lbl">PACE WKT SHARE</div><div class="stat-val" style="color:var(--gold)">${(data.venue_stats?.pace_pct) ?? 88}%</div></div>
          </div>`;
      }
      if (nBox) {
        nBox.innerHTML = `
          <div class="crex-subhead">TEST CRAFT &amp; ${(data.venue || "HAGLEY OVAL").toUpperCase()} PLAYBOOK</div>
          <div style="display:grid;gap:10px">
            <div class="tp-card anim-card"><span class="tp-tag">NEW BALL</span><div><strong>Leave Discipline Outside Off-Stump</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">In Christchurch's 12°C breeze, lateral seam movement lasts well past the first 25 overs.</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">SEAMERS</span><div><strong>Attacking The Top of Off-Stump</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Pacers claim ${(data.venue_stats?.pace_pct) ?? 88}% of wickets here — full-of-a-length balls bring 3 slips &amp; gully in play.</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">SECOND NEW</span><div><strong>Over 80+ Fresh Cherry Threat</strong><div style="font-size:12px;color:#cbd5e1;margin-top:2px">Early Day 2 morning with the 5-over-old second new ball will be decisive for both teams.</div></div></div>
          </div>`;
      }
    });
  }

  if (pageType === "stats_deep") {
    renderIfChanged("stats_deep", [data.venue_stats, data.team_comparison, data.crr, data.runs, data.match_title], () => {
      const pBox = document.getElementById("statsPhaseBox");
      const sBox = document.getElementById("statsSplitBox");
      const st = data.venue_stats || {};
      const cmp = data.team_comparison || {};
      const isTest = /\bTEST\b/i.test(data.match_title || "");
      const phases = isTest ? [
        { lbl: "NEW BALL (1-25)", rr: "2.9", pct: 58 },
        { lbl: "MID (26-65 OV)", rr: "2.7", pct: 54 },
        { lbl: "2ND NEW (80+)", rr: "3.4", pct: 72 },
      ] : [
        { lbl: "PP (1-10 OV)", rr: "6.4", pct: 68 },
        { lbl: "MID (11-40 OV)", rr: "5.2", pct: 55 },
        { lbl: "DEATH (41-50)", rr: "8.9", pct: 92 },
      ];
      if (pBox) {
        pBox.innerHTML = `
          <div class="crex-subhead">PHASE-BY-PHASE SCORING RATE</div>
          <div class="vchart cols-3" style="height:150px">
            ${phases.map((ph, i) => `
              <div class="vbar-col">
                <div class="vbar-num">${ph.rr} RR</div>
                <div class="vbar-track"><div class="vbar-fill ${i === 2 ? "" : "alt"}" style="height:${ph.pct}%"></div></div>
                <div class="vbar-lbl">${ph.lbl}</div>
              </div>`).join("")}
          </div>
          <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:8px 12px;margin-bottom:10px">
            <div style="font-size:10px;font-weight:800;letter-spacing:1px;color:#94a3b8;margin-bottom:4px">INNINGS RUN-RATE TRAJECTORY</div>
            <svg viewBox="0 0 320 54" style="width:100%;height:50px;display:block">
              <defs><linearGradient id="rrGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8" stop-opacity="0.35"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></linearGradient></defs>
              <path d="M8,40 Q70,22 140,30 T240,18 T312,6 L312,52 L8,52 Z" fill="url(#rrGrad)"/>
              <path class="svg-line-anim" d="M8,40 Q70,22 140,30 T240,18 T312,6" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/>
              <circle cx="8" cy="40" r="3.5" fill="#38bdf8"/><circle cx="140" cy="30" r="3.5" fill="#38bdf8"/><circle cx="312" cy="6" r="4" fill="#ffd426"/>
            </svg>
          </div>
          <div class="stat-grid-2">
            <div class="stat-box anim-card"><div class="stat-lbl">AVG 1ST / 2ND INN</div><div class="stat-val" style="color:#38bdf8">${st.avg_1st || 269} / ${st.avg_2nd || 280}</div></div>
            <div class="stat-box anim-card"><div class="stat-lbl">HIGHEST TOTAL</div><div class="stat-val" style="color:var(--gold)">${st.highest_total || "659-6"}</div></div>
          </div>`;
      }
      if (sBox) {
        const pacePct = Number(st.pace_pct || 88);
        const spinPct = Number(st.spin_pct || 12);
        sBox.innerHTML = `
          <div class="crex-subhead">BOWLING &amp; VENUE ANALYTICS</div>
          <div class="rings-row">
            ${svgRing(pacePct, `${pacePct}%`, `${st.pace_wkts || 267} WKTS`, "PACE SHARE", "#38bdf8")}
            ${svgRing(spinPct, `${spinPct}%`, `${st.spin_wkts || 35} WKTS`, "SPIN SHARE", "#f59e0b")}
          </div>
          <div style="display:grid;gap:10px;margin-top:12px">
            <div class="tp-card anim-card"><span class="tp-tag">AVG SCORE</span><div><strong>${data.batting_team}: ${cmp.avg_left || "379"} vs ${data.bowling_team}: ${cmp.avg_right || "418"}</strong><div style="font-size:12px;color:#94a3b8;margin-top:2px">Last 10 matches across all venues</div></div></div>
            <div class="tp-card anim-card"><span class="tp-tag">CEILING</span><div><strong>Highest Total: ${cmp.high_left || "601"} vs ${cmp.high_right || "720"}</strong><div style="font-size:12px;color:#94a3b8;margin-top:2px">Both batting units have proven 600+ Test match depth</div></div></div>
          </div>`;
      }
    });
  }

  if (pageType === "versus") {
    const poster = document.querySelector(".vs-poster");
    if (poster) {
      const [l1, l2] = getTeamColors(data.batting_team);
      const [r1, r2] = getTeamColors(data.bowling_team);
      poster.style.setProperty("--vs-left-1", l1);
      poster.style.setProperty("--vs-left-2", l2);
      poster.style.setProperty("--vs-right-1", r1);
      poster.style.setProperty("--vs-right-2", r2);
    }
    const banner = document.getElementById("vsBanner");
    if (banner) {
      const cleanSeries = (data.match_title || data.series_name || `${data.batting_team} VS ${data.bowling_team}`);
      const cleanVenue = (data.venue && !/theme|language/i.test(data.venue))
        ? ` • ${data.venue.toUpperCase()}`
        : "";
      banner.textContent = `${cleanSeries.toUpperCase()}${cleanVenue}`;
    }
    const fl = document.getElementById("vsFlagLeft");
    const fr = document.getElementById("vsFlagRight");
    if (fl) fl.innerHTML = flagSvg(data.batting_team);
    if (fr) fr.innerHTML = flagSvg(data.bowling_team);
    const tl = document.getElementById("vsTeamLeft");
    const tr = document.getElementById("vsTeamRight");
    const wl = document.getElementById("vsWatermarkL");
    const wr = document.getElementById("vsWatermarkR");
    if (tl) tl.textContent = data.batting_team;
    if (tr) tr.textContent = data.bowling_team;
    if (wl) wl.textContent = data.batting_team;
    if (wr) wr.textContent = data.bowling_team;
  }

  if (pageType === "report") {
    renderIfChanged("report", [data.match_result, data.match_status, data.player_of_match, data.first_innings, data.batters_list, data.bowlers_list, data.fall_of_wickets], () => {
      const sBox = document.getElementById("reportSummaryBox");
      const tBox = document.getElementById("reportTurningBox");
      const potm = data.player_of_match || {};
      const inn1 = data.first_innings || {};
      const inn1Runs = parseInt(String(inn1.score || (data.target ? data.target - 1 : 0)).split("-")[0], 10) || 0;
      const totSum = Math.max(inn1Runs + (Number(data.runs) || 0), 1);
      const inn1Bats = (inn1.batters || []).slice(0, 2);
      const topBat2 = [...(data.batters_list || [])].sort((a, b) => b.runs - a.runs).slice(0, 2);
      const topBatters = [...inn1Bats.map((b) => ({ ...b, tm: inn1.team || data.bowling_team })), ...topBat2.map((b) => ({ ...b, tm: data.batting_team }))];
      const maxBatRuns = Math.max(...topBatters.map((b) => Number(b.runs || 0)), 1);
      const topBowls = [...(data.bowlers_list || [])].sort((a, b) => (b.wickets - a.wickets) || (a.runs_conceded - b.runs_conceded)).slice(0, 4);
      const maxWkts = Math.max(...topBowls.map((bw) => Number(bw.wickets || 0)), 1);

      if (sBox) {
        sBox.innerHTML = `
          <div class="crex-subhead">OFFICIAL VERDICT • ${data.series_name || "MATCH REPORT"}</div>
          <div class="potm-banner anim-card">
            <div>
              <div class="potm-title">${(data.match_result || data.callout || "MATCH REVIEW").toUpperCase()}</div>
              <div class="potm-sub">${data.venue || ""}</div>
            </div>
            ${potm.name ? `
              <div style="text-align:right;">
                <div style="font-family:var(--font-ui);font-size:10px;font-weight:800;color:var(--gold);letter-spacing:0.12em;">PLAYER OF THE MATCH</div>
                <div style="font-size:22px;font-weight:800;color:#fff;">${potm.name}</div>
                <div style="font-family:var(--font-ui);font-size:13px;font-weight:700;color:#38bdf8;">${potm.figures || ""}</div>
              </div>` : ""}
          </div>
          <div class="split-wrap">
            <div class="split-labels">
              <span>${inn1.team || data.bowling_team} ${inn1.score || inn1Runs} (${inn1.overs || "20.0"})</span>
              <span>${data.batting_team} ${data.runs}/${data.wickets} (${data.overs})</span>
            </div>
            <div class="split-bar">
              <div class="split-fill-a" style="width:${Math.round((inn1Runs / totSum) * 100)}%"></div>
              <div class="split-fill-b" style="width:${Math.round((data.runs / totSum) * 100)}%"></div>
            </div>
          </div>
          <div class="crex-subhead">TOP RUN SCORERS</div>
          ${topBatters.map((b) => `
            <div class="meter-row anim-card">
              <div class="meter-head"><span>[${b.tm}] ${b.name}</span><span style="color:var(--gold)">${b.runs} (${b.balls}) • SR ${Number(b.strike_rate || 0).toFixed(0)}</span></div>
              <div class="meter-track"><div class="meter-fill" style="width:${Math.max(12, Math.round((Number(b.runs || 0) / maxBatRuns) * 100))}%"></div></div>
            </div>`).join("")}`;
      }
      if (tBox) {
        const fows = (data.fall_of_wickets || []).slice(0, 8);
        tBox.innerHTML = `
          <div class="crex-subhead">KEY BOWLING SPELLS</div>
          ${topBowls.map((bw) => `
            <div class="meter-row anim-card">
              <div class="meter-head"><span>${bw.name} (${bw.overs} ov)</span><span style="color:#38bdf8">${bw.wickets}/${bw.runs_conceded} • ER ${Number(bw.economy || 0).toFixed(2)}</span></div>
              <div class="meter-track"><div class="meter-fill" style="width:${Math.max(15, Math.round((Number(bw.wickets || 0) / maxWkts) * 100))}%;background:linear-gradient(90deg,#f59e0b,#ef4444);"></div></div>
            </div>`).join("")}
          <div class="crex-subhead" style="margin-top:14px;">WICKET COLLAPSE TIMELINE</div>
          <div class="fow-timeline">
            ${fows.map((f) => {
              const parts = f.split("•");
              return `<div class="fow-pin"><strong>${(parts[1] || f).trim()}</strong><span>${(parts[0] || "").trim()}</span></div>`;
            }).join("") || `<div class="fow-pin"><strong>${data.last_wicket || "Complete"}</strong></div>`}
          </div>`;
      }
    });
  }

  if (pageType === "story") {
    renderStudioStoryPage(data);
  }

  if (ADDED_SLIDE_SPECS[pageType]) {
    renderAddedSlide(pageType, data);
  }

  if (pageType === "audience") {
    renderIfChanged("audience", [data.batting_team, data.bowling_team, data.fan_poll, data.quiz_prompt, data.points_table, data.player_of_match], () => {
      const pBox = document.getElementById("audiencePollBox");
      const qBox = document.getElementById("audienceQuizBox");
      const fp = data.fan_poll || { total_votes: 230523, batting_pct: 62, bowling_pct: 38 };
      const bPct = fp.batting_pct ?? 62;
      const oPct = fp.bowling_pct ?? (100 - bPct);
      const potm = data.player_of_match || {};
      const quiz = data.quiz_prompt || {};
      if (pBox) {
        pBox.innerHTML = `
          <div class="crex-subhead">CROWD POLL • ${Number(fp.total_votes || 0).toLocaleString()} VOTES</div>
          <div class="rings-row">
            ${svgRing(bPct, `${bPct}%`, data.batting_team, "FAN PICK", "#38bdf8")}
            ${svgRing(oPct, `${oPct}%`, data.bowling_team, "FAN PICK", "#f59e0b")}
          </div>
          <div class="crex-subhead">LIVE CHAT VOTE • COMMENT A / B / C</div>
          <div class="debate-grid">
            <div class="debate-tile"><div class="debate-letter">A</div><div class="debate-lbl">${potm.name ? `${potm.name} (${potm.figures})` : "BOWLERS"}</div></div>
            <div class="debate-tile"><div class="debate-letter" style="background:#38bdf8;">B</div><div class="debate-lbl">${data.first_innings?.team || data.bowling_team} TOTAL</div></div>
            <div class="debate-tile"><div class="debate-letter" style="background:#22c55e;">C</div><div class="debate-lbl">MIDDLE OVERS</div></div>
          </div>`;
      }
      if (qBox) {
        const pt = (data.points_table || []).slice(0, 4);
        const maxPts = Math.max(...pt.map((r) => Number(r.pts || 0)), 1);
        qBox.innerHTML = `
          <div class="crex-subhead">LIVE TRIVIA QUIZ</div>
          <div class="onair-card anim-card" style="background:rgba(56,189,248,0.1);border-color:rgba(56,189,248,0.4);">
            <div style="font-family:var(--font-ui);font-size:17px;font-weight:800;color:#fff;line-height:1.35;">${quiz.question || `Who was MVP in ${data.match_title}?`}</div>
            <div style="font-family:var(--font-ui);font-size:12px;font-weight:700;color:var(--gold);margin-top:8px;">${quiz.players || "Answer in chat!"}</div>
          </div>
          <div class="crex-subhead">POINTS TABLE TOP 4</div>
          ${pt.map((r, i) => `
            <div class="meter-row anim-card">
              <div class="meter-head"><span><span class="rank-pill" style="margin-right:6px;">${i + 1}</span> ${r.team}</span><span style="color:var(--gold)">${r.pts} PTS • ${r.nrr}</span></div>
              <div class="meter-track"><div class="meter-fill" style="width:${Math.max(15, Math.round((Number(r.pts || 0) / maxPts) * 100))}%"></div></div>
            </div>`).join("")}`;
      }
    });
  }
}

let studioRecentLines = [];
try {
  const savedTalk = localStorage.getItem("cricket_live_studio_talk");
  if (savedTalk) studioRecentLines = JSON.parse(savedTalk);
} catch {}

const ADDED_SLIDE_SPECS = {
  final_preview: {
    leftTitle: "FINAL MATCHUP • DOHA UNDER LIGHTS",
    rightTitle: "GRAND FINAL STORYLINE",
    players: [
      { name: "A SAMAD", team: "PAK-A", role: "PAK-A CAPTAIN • FINISHER" },
      { name: "P RATHNAYAKE", team: "SL-A", role: "SL-A CAPTAIN • ANCHOR" },
      { name: "S MOQIM", team: "PAK-A", role: "10 WKTS • TOP BOWLER" },
      { name: "N MADUSHKA", team: "SL-A", role: "WK-BATTER • TOP ORDER" },
    ],
    stats: (d) => [
      ["TOURNAMENT", d.series_name || "ASIA CUP RISING STARS 2026"],
      ["VENUE", d.venue || "WEST END PARK STADIUM, DOHA"],
      ["SCHEDULE", d.match_date || "SUNDAY, 29 NOVEMBER, 3:30 PM"],
      ["HEAD TO HEAD", d.head_to_head || "SL-A 0 - 1 PAK-A"],
    ],
    story: "Two in-form sides collide tomorrow at 3:30 PM in Doha for the Men's Asia Cup Rising Stars 2026 crown. Pakistan A enter off a clutch semi-final chase against Bangladesh A, while unbeaten Sri Lanka A bring a ruthless +2.512 net run rate.",
  },
  road_to_final_pak: {
    leftTitle: "PAKISTAN A • SEMI-FINAL HEROES",
    rightTitle: "CHALLENGE & COMEBACK STORY",
    players: [
      { name: "H NAWAZ", team: "PAK-A", role: "SEMI-FINAL STAR • 62*" },
      { name: "S KHAN", team: "PAK-A", role: "ANCHOR FIFTY • TOP ORDER" },
      { name: "S MOQIM", team: "PAK-A", role: "10 WKTS • TOURNAMENT LEADER" },
      { name: "A SAMAD", team: "PAK-A", role: "CAPTAIN • MIDDLE ORDER" },
    ],
    stats: (d) => [
      ["RECENT FORM", (d.team_form?.batting || ["W", "W", "W", "W", "L"]).join(" - ")],
      ["SEMI-FINAL", "CHASED 233/5 (45.2 OV) VS BAN-A"],
      ["BOWLING LEADER", "SUFYAN MOQIM • 10 WICKETS"],
      ["POWERPLAY EDGE", "TOP-ORDER FLUENCY & LEFT-ARM SPIN"],
    ],
    story: "Chasing 233 in the semi-final against Bangladesh A, Hasan Nawaz's fearless 62 and Shahzaib Khan's composure guided Pakistan A home with 28 balls to spare, backed by Sufyan Moqim's 10-wicket tournament tally.",
  },
  road_to_final_sl: {
    leftTitle: "SRI LANKA A • UNBEATEN CORE",
    rightTitle: "DOMINANCE TO THE FINAL",
    players: [
      { name: "P RATHNAYAKE", team: "SL-A", role: "CAPTAIN • 3W-0L GROUP" },
      { name: "L CROOSPULLE", team: "SL-A", role: "EXPLOSIVE OPENER" },
      { name: "N MADUSHKA", team: "SL-A", role: "KEEPER-BATTER" },
      { name: "V VIYASKANTH", team: "SL-A", role: "WRIST-SPIN CONTROL" },
    ],
    stats: (d) => [
      ["GROUP RECORD", "3 WINS • 0 LOSSES • 6 PTS"],
      ["NET RUN RATE", "+2.512 (TOURNAMENT BEST)"],
      ["RECENT FORM", (d.team_form?.bowling || ["W", "W", "W", "W", "L"]).join(" - ")],
      ["STRENGTH", "SPIN DEPTH + CLINICAL TOP ORDER"],
    ],
    story: "Sri Lanka A topped their group undefeated with a staggering +2.512 net run rate. Pavan Rathnayake's balanced unit mixes brisk starts from Croospulle and Madushka with a disciplined spin choke.",
  },
  captain_duel: {
    leftTitle: "CAPTAINS HEAD-TO-HEAD",
    rightTitle: "TACTICAL PHILOSOPHY",
    players: [
      { name: "A SAMAD", team: "PAK-A", role: "PAK-A SKIPPER • POWER HITTER" },
      { name: "P RATHNAYAKE", team: "SL-A", role: "SL-A SKIPPER • CALM ANCHOR" },
    ],
    stats: () => [
      ["PAK-A STYLE", "AGGRESSIVE PACE + WRIST SPIN"],
      ["SL-A STYLE", "CLASSICAL ACCUMULATION + SPIN WEB"],
      ["TOSS CALL", "EVENING DEW MAKES CHASING ATTRACTIVE"],
      ["KEY MOMENT", "CAPTAINS' BOWLING ROTATION IN OVERS 15-35"],
    ],
    story: "Abdul Samad leads with high-tempo finishing and bold bowling changes, while Pavan Rathnayake thrives on structure, squeezing dot balls through spin and pacing 50-over chases clinically.",
  },
  opener_clash: {
    leftTitle: "OPENERS • OVERS 1 TO 10",
    rightTitle: "SETTING THE FINAL TEMPO",
    players: [
      { name: "R NAZIR", team: "PAK-A", role: "PAK-A WK-OPENER" },
      { name: "H NAWAZ", team: "PAK-A", role: "ATTACKING OPENER" },
      { name: "L CROOSPULLE", team: "SL-A", role: "SL-A OPENER" },
      { name: "N MADUSHKA", team: "SL-A", role: "SL-A TOP ORDER" },
    ],
    stats: () => [
      ["POWERPLAY PAR", "55 TO 65 RUNS FOR 1 WICKET"],
      ["NEW BALL THREAT", "EARLY CARRY UNDER DOHA LIGHTS"],
      ["PAK-A KEY", "ROHAIL & HASAN NAWAZ TIMING"],
      ["SL-A KEY", "CROOSPULLE & MADUSHKA STROKEPLAY"],
    ],
    story: "In a 50-over final, the first ten overs decide whether the middle order attacks or rebuilds. Both opening pairs love pace on the ball, making the opening spell of seamers pivotal.",
  },
  middle_order_battle: {
    leftTitle: "MIDDLE-ORDER ENGINE ROOM",
    rightTitle: "OVERS 11 TO 40 BLUEPRINT",
    players: [
      { name: "F YOUSAF", team: "PAK-A", role: "PAK-A MIDDLE ORDER" },
      { name: "H ALI", team: "PAK-A", role: "EXPERIENCED STROKE-MAKER" },
      { name: "N DHANANJAYA", team: "SL-A", role: "SL-A ANCHOR" },
      { name: "J LIYANAGE", team: "SL-A", role: "ALL-ROUND STABILIZER" },
    ],
    stats: () => [
      ["TARGET PHASE RUNS", "145+ RUNS IN OVERS 11 TO 40"],
      ["BOUNDARY DROUGHT", "ROTATING STRIKE VS SPIN IS KEY"],
      ["PAK-A DEPTH", "SAMAD, YOUSAF, HAIDER, DANISH AZIZ"],
      ["SL-A DEPTH", "RATHNAYAKE, DHANANJAYA, LIYANAGE"],
    ],
    story: "Between overs 11 and 40, Doha's pitch offers turn and variable pace. Farhan Yousaf and Haider Ali face a huge tactical battle against Sri Lanka A's middle-over spin trio.",
  },
  pace_attack: {
    leftTitle: "PACE ARSENAL • SEAM & YORKERS",
    rightTitle: "50% WICKET SHARE FOR QUICKS",
    players: [
      { name: "A RAZA", team: "PAK-A", role: "PAK-A PACE SPEARHEAD" },
      { name: "A DANIYAL", team: "PAK-A", role: "HIT-THE-DECK SEAMER" },
      { name: "L SAMARAKOON", team: "SL-A", role: "SL-A PACE & LOWER-ORDER" },
      { name: "G SANKETH", team: "SL-A", role: "SL-A RIGHT-ARM QUICK" },
    ],
    stats: (d) => [
      ["DOHA PACE SHARE", `${d.venue_stats?.pace_pct ?? 50}% (${d.venue_stats?.pace_wkts ?? 76} WKTS)`],
      ["NEW BALL PLAN", "HARD LENGTHS + TOP OF OFF-STUMP"],
      ["DEATH PLAN", "WIDE YORKERS & SLOWER CUTTERS"],
      ["EARLY SWING", "FIRST 6 OVERS UNDER FLOODLIGHTS"],
    ],
    story: "With 50% of Doha wickets falling to pace, Ali Raza and Ahmed Daniyal for Pakistan A, and Lahiru Samarakoon and Garuka Sanketh for Sri Lanka A, will hunt early breakthroughs and execute death cutters.",
  },
  spin_trap: {
    leftTitle: "SPIN WIZARDS • MIDDLE-OVER CHOKE",
    rightTitle: "50% SPIN WICKET SHARE IN DOHA",
    players: [
      { name: "S MOQIM", team: "PAK-A", role: "10 WKTS • LEFT-ARM WRIST SPIN" },
      { name: "M SADAQAT", team: "PAK-A", role: "LEFT-ARM ORTHODOX" },
      { name: "V VIYASKANTH", team: "SL-A", role: "LEG-SPIN ECONOMY" },
      { name: "W SAHAN", team: "SL-A", role: "SLOW LEFT-ARM CONTROL" },
    ],
    stats: (d) => [
      ["DOHA SPIN SHARE", `${d.venue_stats?.spin_pct ?? 50}% (${d.venue_stats?.spin_wkts ?? 77} WKTS)`],
      ["TOP WICKET-TAKER", "SUFYAN MOQIM • 10 SCALPS"],
      ["KEY MATCHUP", "LEFT-ARM WRIST SPIN VS RIGHT-HANDERS"],
      ["DEW IMPACT", "BOWLING 1ST INNING GRIP IS SHARPEST"],
    ],
    story: "Spinners claim half of all wickets at West End Park Stadium. Sufyan Moqim's 10 wickets lead the tournament, while Vijayakanth Viyaskanth and Wanuja Sahan tighten scoring windows relentlessly.",
  },
  wicketkeeper_spotlight: {
    leftTitle: "WICKETKEEPERS IN FOCUS",
    rightTitle: "GLOVES, DRS & TOP-ORDER RUNS",
    players: [
      { name: "R NAZIR", team: "PAK-A", role: "PAK-A KEEPER • CAPTAINcy EXP" },
      { name: "N MADUSHKA", team: "SL-A", role: "SL-A KEEPER • CLASSICAL OPENER" },
    ],
    stats: () => [
      ["ROHAIL NAZIR", "SHARP UP TO STUMPS FOR MOQIM"],
      ["NISHAN MADUSHKA", "SOLID TECHNIQUE AGAINST NEW BALL"],
      ["CRITICAL SKILL", "READING WRONG-UNS OFF DRY PITCH"],
      ["BONUS IMPACT", "FAST GLOVEWORK + RUN-OUT ANGLES"],
    ],
    story: "Both wicketkeepers open or anchor at the top while standing up to world-class spin. One sharp stumping by Rohail Nazir or Nishan Madushka could swing the final.",
  },
  doha_weather_dew: {
    leftTitle: "DOHA WEATHER & EVENING DEW",
    rightTitle: "HOW NIGHT CONDITIONS SHAPE THE FINAL",
    players: [
      { name: "A SAMAD", team: "PAK-A", role: "TOSS DECISION KEY" },
      { name: "P RATHNAYAKE", team: "SL-A", role: "CHASE vs DEFEND PLAN" },
    ],
    stats: (d) => [
      ["TEMPERATURE", d.weather?.temp || "26.1°C"],
      ["HUMIDITY", d.weather?.humidity || "57%"],
      ["RAIN THREAT", d.weather?.rain_chance || "1% (CLEAR SKIES)"],
      ["DEW FACTOR", "BALL SKIDS ON IN 2ND INNINGS"],
    ],
    story: "With clear Doha skies, 26°C warmth, and 57% humidity, zero rain interruptions are expected. Under lights in the second innings, light dew helps the ball come cleanly onto the bat.",
  },
  doha_pitch_dna: {
    leftTitle: "WEST END PARK STADIUM • PITCH DNA",
    rightTitle: "PAR SCORES & CHASING RECORD",
    players: [],
    stats: (d) => [
      ["1ST INNINGS AVG", `${d.venue_stats?.avg_1st ?? 268} RUNS`],
      ["2ND INNINGS AVG", `${d.venue_stats?.avg_2nd ?? 234} RUNS`],
      ["HIGHEST CHASED", `${d.venue_stats?.highest_chased ?? "319/7"}`],
      ["WIN SPLITS", `${d.venue_stats?.win_bat_first ?? 48}% BAT 1ST • ${d.venue_stats?.win_bowl_first ?? 52}% CHASE`],
    ],
    story: "Across 45 One Day fixtures in Doha, par first-innings total sits near 268, with 319/7 the highest chase. Pacers and spinners share wickets 50-50, rewarding disciplined 50-over cricket.",
  },
  h2h_rivalry: {
    leftTitle: "HEAD-TO-HEAD HISTORY • PAK-A vs SL-A",
    rightTitle: "EMERGING ASIA CUP MEMORIES",
    players: [
      { name: "A SAMAD", team: "PAK-A", role: "PAK-A LEAD 1-0" },
      { name: "P RATHNAYAKE", team: "SL-A", role: "SL-A EYEING REVENGE" },
    ],
    stats: (d) => [
      ["OVERALL H2H", d.head_to_head || "SL-A 0 - 1 PAK-A"],
      ["2023 SEMI-FINAL", "PAK-A WON (322 vs 262)"],
      ["LAST MEETING", d.recent_h2h?.[0]?.result || "PAK-A WON"],
      ["STAKES", "2026 RISING STARS TROPHY"],
    ],
    story: "Pakistan A hold the historical edge from the 2023 Emerging Asia Cup semi-final where they defended 322. Tomorrow in Doha, Sri Lanka A have the chance to level the rivalry on the biggest stage.",
  },
  player_spotlight_moqim: {
    leftTitle: "TOURNAMENT WICKET KING • SUFYAN MOQIM",
    rightTitle: "WHY MOQIM IS THE X-FACTOR",
    players: [
      { name: "S MOQIM", team: "PAK-A", role: "10 WICKETS • LEADING BOWLER" },
    ],
    stats: () => [
      ["TOURNAMENT WICKETS", "10 WICKETS (NO. 1 IN SERIES)"],
      ["BOWLING STYLE", "LEFT-ARM WRIST SPIN (CHINAMAN)"],
      ["DANGER BALL", "SHARP WRONG-UN & QUICK SLIDER"],
      ["ROLE IN FINAL", "BREAK MIDDLE-OVER PARTNERSHIPS"],
    ],
    story: "Left-arm wrist spinners are rare match-winners in 50-over cricket. With 10 wickets already in Asia Cup Rising Stars 2026, Sufyan Moqim's 10 overs against Sri Lanka A's right-handers could decide the trophy.",
  },
  player_spotlight_nawaz: {
    leftTitle: "SEMI-FINAL HEROES • HASAN NAWAZ & SHAHZAIB",
    rightTitle: "FEARLESS PAK-A BATTING CORE",
    players: [
      { name: "H NAWAZ", team: "PAK-A", role: "62* IN SEMI-FINAL CHASE" },
      { name: "S KHAN", team: "PAK-A", role: "SEMI-FINAL FIFTY • CALM ANCHOR" },
    ],
    stats: () => [
      ["SEMI-FINAL TARGET", "CHASED 233/5 IN 45.2 OVERS"],
      ["HASAN NAWAZ", "62* MATCH-WINNING KNOCK"],
      ["SHAHZAIB KHAN", "COMPOSING HALF-CENTURY"],
      ["TEMPERAMENT", "THRIVES IN KNOCKOUT PRESSURE"],
    ],
    story: "When Pakistan A needed composure in the semi-final against Bangladesh A, Hasan Nawaz and Shahzaib Khan absorbed pressure early and unleashed clean lofted strokes to seal a 5-wicket victory.",
  },
  player_spotlight_rathnayake: {
    leftTitle: "SL-A SKIPPER • PAVAN RATHNAYAKE",
    rightTitle: "THE UNBEATEN CAPTAINCY STORY",
    players: [
      { name: "P RATHNAYAKE", team: "SL-A", role: "CAPTAIN • SRI LANKA A" },
    ],
    stats: () => [
      ["CAMPAIGN RECORD", "UNBEATEN GROUP TOPPERS (3W-0L)"],
      ["TEAM NRR", "+2.512 NET RUN RATE"],
      ["BATTING ROLE", "NO. 3/4 TEMPO CONTROLLER"],
      ["LEADERSHIP", "CALM FIELD SETTINGS UNDER PRESSURE"],
    ],
    story: "Pavan Rathnayake has marshaled a clinical Sri Lanka A squad throughout the tournament, keeping every bowler sharp and guiding the batting group with smart rotation and calm leadership.",
  },
  player_spotlight_viyaskanth: {
    leftTitle: "SL-A CONTROL PAIR • VIYASKANTH & LIYANAGE",
    rightTitle: "SPIN ACCURACY + ALL-ROUND MUSCLE",
    players: [
      { name: "V VIYASKANTH", team: "SL-A", role: "LEG-SPIN CONTROLLER" },
      { name: "J LIYANAGE", team: "SL-A", role: "SEAM ALL-ROUNDER" },
    ],
    stats: () => [
      ["VIYASKANTH", "HIGH ACCURACY LEG-BREAK & GOOGLY"],
      ["JANITH LIYANAGE", "MIDDLE-OVERS SEAM + FINISHING"],
      ["PHASE IMPACT", "OVERS 15 TO 40 ECONOMY SQUEEZE"],
      ["DUEL", "AGAINST PAK-A POWER HITTERS"],
    ],
    story: "Sri Lanka A's balance hinges on Vijayakanth Viyaskanth drying up runs through the middle overs and Janith Liyanage providing crucial seam overs plus late-innings acceleration.",
  },
  powerplay_blueprint: {
    leftTitle: "ONE DAY FINAL • OVERS 1 TO 10",
    rightTitle: "ATTACK vs SURVIVAL BLUEPRINT",
    players: [
      { name: "H NAWAZ", team: "PAK-A", role: "PAK-A POWERPLAY" },
      { name: "L CROOSPULLE", team: "SL-A", role: "SL-A POWERPLAY" },
    ],
    stats: () => [
      ["FIELD RESTRICTION", "MAX 2 FIELDERS OUTSIDE 30-YARD"],
      ["IDEAL SCORE", "55 TO 65 RUNS AT <2 WICKETS"],
      ["NEW BALL KEY", "FULL LENGTHS IN CHANNEL"],
      ["TEMPO SHIFT", "CAPITALIZE ON WIDTH OUTSIDE OFF"],
    ],
    story: "In 50-over finals, teams that lose fewer than two wickets in the first 10 overs win over 68% of the time. Patience against the swinging new ball unlocks massive acceleration later.",
  },
  death_overs_x_factor: {
    leftTitle: "OVERS 41 TO 50 • DEATH SHOWDOWN",
    rightTitle: "FINISHERS vs YORKER SPECIALISTS",
    players: [
      { name: "A SAMAD", team: "PAK-A", role: "PAK-A POWER FINISHER" },
      { name: "D AZIZ", team: "PAK-A", role: "LEFT-HAND FINISHER" },
      { name: "A RAZA", team: "PAK-A", role: "DEATH YORKERS" },
      { name: "L SAMARAKOON", team: "SL-A", role: "DEATH BOWLING & HITTING" },
    ],
    stats: () => [
      ["DEATH PAR TARGET", "85 TO 100 RUNS IN FINAL 10 OVERS"],
      ["WINNING BALL", "WIDE YORKER + OFF-CUTTER INTO PITCH"],
      ["FINISHING EDGE", "SAMAD & LIYANAGE DOWN THE GROUND"],
      ["BOUNDARY SIZE", "BIG STRAIGHT HITS KEY AT DOHA"],
    ],
    story: "With 5 fielders outside the circle in the final 10 overs, yorkers and slower cutters rule Doha. Whoever executes cleaner in overs 41-50 lifts the Asia Cup Rising Stars trophy.",
  },
  fan_poll_prediction: {
    leftTitle: "FAN POLL & TEAM COMPARISON",
    rightTitle: "WHO LIFTS THE TROPHY TOMORROW?",
    players: [
      { name: "A SAMAD", team: "PAK-A", role: "PAK-A FANS" },
      { name: "P RATHNAYAKE", team: "SL-A", role: "SL-A FANS" },
    ],
    stats: (d) => [
      ["CROWD VOTES", `${Number(d.fan_poll?.total_votes || 207850).toLocaleString()} VOTES`],
      [`${d.batting_team || "PAK-A"} VOTE`, `${d.fan_poll?.batting_pct ?? 52}%`],
      [`${d.bowling_team || "SL-A"} VOTE`, `${d.fan_poll?.bowling_pct ?? 48}%`],
      ["TOSS VERDICT", "BATTERS EYE CHASE UNDER LIGHTS"],
    ],
    story: "Fans around the world are split right down the middle ahead of tomorrow's Doha showdown! Tell us in live chat: does Pakistan A's firepower prevail, or Sri Lanka A's unbeaten spin machine?",
  },
  stream_schedule_tomorrow: {
    leftTitle: "FINAL BROADCAST SCHEDULE",
    rightTitle: "STREAMING NON-STOP UNTIL FIRST BALL",
    players: [
      { name: "A SAMAD", team: "PAK-A", role: "PAKISTAN A" },
      { name: "P RATHNAYAKE", team: "SL-A", role: "SRI LANKA A" },
    ],
    stats: (d) => [
      ["MATCH DATE", d.match_date || "SUNDAY, 29 NOVEMBER, 3:30 PM"],
      ["TOSS TIME", "3:00 PM IST • LIVE ON STREAM"],
      ["FIRST BALL", "3:30 PM IST • DOHA"],
      ["BROADCASTER", d.team_comparison?.broadcast || "SONY SPORTS TEN • SONY LIV"],
    ],
    story: "We are live from tonight straight through tomorrow's 3:00 PM toss and 3:30 PM first ball! Stay tuned for full squad analysis, player stories, pitch updates, and ball-by-ball Hindi commentary.",
  },
};

function renderAddedSlide(key, data) {
  const spec = ADDED_SLIDE_SPECS[key];
  if (!spec) return;
  const d = data || __latestPageData || {};
  const leftEl = document.getElementById("addedSlideLeft");
  const rightEl = document.getElementById("addedSlideRight");
  const latest = studioRecentLines.length ? studioRecentLines[studioRecentLines.length - 1] : null;

  if (leftEl && data) {
    const playersHtml = (spec.players || []).map((pl) => `
      <div class="battle-card anim-card" style="padding:10px 12px;">
        <div class="player-avatar" style="width:68px;height:68px;flex-shrink:0;">
          <img src="${playerPhoto(pl.name)}" alt="${pl.name}" style="width:100%;height:100%;object-fit:cover;object-position:top center;" />
        </div>
        <div style="flex:1;min-width:0;">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="flag-mini" style="width:26px;height:17px;display:inline-flex;overflow:hidden;border-radius:3px;">${flagSvg(pl.team)}</span>
            <span style="font-size:12px;font-weight:800;color:var(--gold);letter-spacing:0.08em;">${pl.team}</span>
          </div>
          <div style="font-size:22px;font-weight:800;color:#fff;line-height:1.1;margin-top:2px;">${pl.name}</div>
          <div style="font-family:var(--font-ui);font-size:11px;font-weight:700;color:#93c5fd;margin-top:2px;">${pl.role}</div>
        </div>
      </div>`).join("");

    const squadFallback = !playersHtml ? `
      <div class="crex-subhead">KEY TOURNAMENT LEADERS</div>
      ${(d.series_leaders || []).slice(0, 4).map((l) => `
        <div class="meter-row anim-card">
          <div class="meter-head"><span>${l.category}: ${l.player}</span><span style="color:var(--gold)">${l.value}</span></div>
          <div class="meter-track"><div class="meter-fill" style="width:82%"></div></div>
        </div>`).join("")}` : "";

    leftEl.innerHTML = `
      <div class="crex-subhead">${spec.leftTitle}</div>
      <div style="display:grid;grid-template-columns:1fr;gap:10px;">
        ${playersHtml || squadFallback}
      </div>`;
  }

  if (rightEl) {
    const statsHtml = (spec.stats ? spec.stats(d) : []).map(([k, v]) => `
      <div class="info-tile anim-card" style="padding:10px 12px;">
        <div class="info-k" style="font-size:11px;color:#93c5fd;font-weight:800;letter-spacing:0.08em;">${k}</div>
        <div class="info-v" style="font-size:18px;font-weight:800;color:#fff;margin-top:3px;">${v}</div>
      </div>`).join("");

    rightEl.innerHTML = `
      <div class="crex-subhead">${spec.rightTitle}</div>
      <div class="onair-card anim-card" style="margin-bottom:12px;background:rgba(15,23,42,0.72);border-color:rgba(255,212,38,0.35);">
        <div style="font-family:var(--font-ui);font-size:15px;font-weight:600;color:#f8fafc;line-height:1.45;">${spec.story}</div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:12px;">
        ${statsHtml}
      </div>
      <div class="crex-subhead">LIVE EXPERT COMMENTARY</div>
      <div class="onair-card anim-card" style="padding:10px 12px;">
        <span class="speaker-tag expert">EXPERT ANALYST <span class="eq-bars"><span></span><span></span><span></span><span></span></span></span>
        <div class="caption-hindi" style="font-size:15px;margin-top:6px;">${latest ? latest.text : "फ़ाइनल मुकाबले पर लगातार प्री-मैच विश्लेषण जारी है..."}</div>
      </div>`;
  }
}

function renderStudioStoryPage(data) {
  const airBox = document.getElementById("storyOnAirBox");
  const newsBox = document.getElementById("storyNewsBox");
  if (airBox) {
    const latest = studioRecentLines.length ? studioRecentLines[studioRecentLines.length - 1] : null;
    const prev = studioRecentLines.slice(-3, -1).reverse();
    const spk = latest ? (latest.speaker || "host").toLowerCase() : "host";
    airBox.innerHTML = `
      <div class="crex-subhead">STUDIO LIVE MIC</div>
      <div class="onair-card anim-card">
        <span class="speaker-tag ${spk === "expert" ? "expert" : ""}">
          ${spk === "expert" ? "EXPERT ANALYST" : "STUDIO HOST"}
          <span class="eq-bars"><span></span><span></span><span></span><span></span></span>
        </span>
        <div class="caption-hindi">${latest ? latest.text : (data?.live_commentary || "स्टूडियो चर्चा जारी है...")}</div>
      </div>
      <div class="crex-subhead">PREVIOUS TURN</div>
      ${prev.slice(0, 1).map((l) => `<div class="h2h-card anim-card"><div><div class="h2h-match">${String(l.speaker || "host").toUpperCase()}</div><div class="h2h-scores" style="font-size:14px;">${l.text}</div></div></div>`).join("") || `<div class="h2h-card"><div class="h2h-scores" style="font-size:14px;">${data?.match_result || data?.match_title || "Live"}</div></div>`}`;
  }
  if (newsBox && data) {
    renderIfChanged("story_news", [data.latest_news, data.player_of_match], () => {
      const newsList = (data.latest_news || []).slice(0, 3);
      const potm = data.player_of_match || {};
      newsBox.innerHTML = `
        <div class="crex-subhead">HEADLINE STORYLINE</div>
        <div class="potm-banner anim-card" style="padding:12px 14px;">
          <div>
            <div class="potm-title" style="font-size:20px;">${(data.match_result || data.match_title || "").toUpperCase()}</div>
            <div class="potm-sub">${potm.name ? `MVP: ${potm.name} (${potm.figures})` : (data.venue || "")}</div>
          </div>
        </div>
        <div class="crex-subhead">CRICKET NEWS WIRE</div>
        ${newsList.map((n) => `<div class="news-item-card anim-card">${n.title.slice(0, 90)}${n.title.length > 90 ? "..." : ""}</div>`).join("") || `<div class="news-item-card">${(data.ticker_items || []).slice(0, 2).join(" • ")}</div>`}`;
    });
  }
}

if (pageType === "story") {
  fetch("/api/commentary/status").then((r) => (r.ok ? r.json() : null)).then((st) => {
    if (st && Array.isArray(st.recent_lines) && st.recent_lines.length) {
      studioRecentLines = st.recent_lines;
      try { localStorage.setItem("cricket_live_studio_talk", JSON.stringify(studioRecentLines.slice(-12))); } catch {}
      renderStudioStoryPage(null);
    }
  }).catch(() => {});
}

// Render shared navigation bar across all template pages
const navEl = document.querySelector(".page-nav");
if (navEl) {
  const links = [
    ["/", "Scoreboard (v2)", "home"],
    ["/prematch.html", "Pre-Match", "prematch"],
    ["/toss.html", "Toss Center", "toss"],
    ["/key_battles.html", "Key Battles", "key_battles"],
    ["/road_to_semi.html", "Series Tracker", "road_to_semi"],
    ["/players_to_watch.html", "Players Watch", "players_to_watch"],
    ["/predictions.html", "Predictions", "predictions"],
    ["/comparison.html", "Team Radar", "comparison"],
    ["/versus.html", "Versus", "versus"],
    ["/batting.html", "Batting", "batting"],
    ["/bowling.html", "Bowling", "bowling"],
    ["/overs.html", "Overs & FOW", "overs"],
    ["/match.html", "Match & Win%", "match"],
    ["/playing11.html", "Playing XI", "playing11"],
    ["/player.html", "Player Card", "player"],
    ["/info.html", "Match Info", "info"],
    ["/partnership.html", "Partnership", "partnership"],
    ["/break.html", "Break Screen", "break"],
    ["/leaders.html", "Top Performers", "leaders"],
    ["/milestone.html", "Milestone", "milestone"],
    ["/runrate.html", "Boundaries", "runrate"],
    ["/projected.html", "Projected", "projected"],
    ["/pitch.html", "Pitch & Venue", "pitch"],
    ["/form.html", "Team Form", "form"],
    ["/points.html", "WTC / Points", "points"],
    ["/rankings.html", "ICC Rankings", "rankings"],
    ["/report.html", "Match Report", "report"],
    ["/story.html", "Match Talks", "story"],
    ["/audience.html", "Audience Zone", "audience"],
    ["/news.html", "Live News", "news"],
    ["/other_matches.html", "Tour Results", "other_matches"],
    ["/stories_hub.html", "Small Stories", "stories_hub"],
    ["/experience.html", "Experience", "experience"],
    ["/stats_deep.html", "Deep Stats", "stats_deep"],
    ["/final_preview.html", "1. Final Preview", "final_preview"],
    ["/road_to_final_pak.html", "2. PAK-A Road", "road_to_final_pak"],
    ["/road_to_final_sl.html", "3. SL-A Road", "road_to_final_sl"],
    ["/captain_duel.html", "4. Captains", "captain_duel"],
    ["/opener_clash.html", "5. Openers", "opener_clash"],
    ["/middle_order_battle.html", "6. Middle Order", "middle_order_battle"],
    ["/pace_attack.html", "7. Pace Attack", "pace_attack"],
    ["/spin_trap.html", "8. Spin Trap", "spin_trap"],
    ["/wicketkeeper_spotlight.html", "9. Keepers", "wicketkeeper_spotlight"],
    ["/doha_weather_dew.html", "10. Doha Dew", "doha_weather_dew"],
    ["/doha_pitch_dna.html", "11. Doha Pitch", "doha_pitch_dna"],
    ["/h2h_rivalry.html", "12. H2H Rivalry", "h2h_rivalry"],
    ["/player_spotlight_moqim.html", "13. Moqim Story", "player_spotlight_moqim"],
    ["/player_spotlight_nawaz.html", "14. Nawaz Story", "player_spotlight_nawaz"],
    ["/player_spotlight_rathnayake.html", "15. Pavan Story", "player_spotlight_rathnayake"],
    ["/player_spotlight_viyaskanth.html", "16. Viyaskanth", "player_spotlight_viyaskanth"],
    ["/powerplay_blueprint.html", "17. Powerplay", "powerplay_blueprint"],
    ["/death_overs_x_factor.html", "18. Death Overs", "death_overs_x_factor"],
    ["/fan_poll_prediction.html", "19. Fan Poll", "fan_poll_prediction"],
    ["/stream_schedule_tomorrow.html", "20. Schedule", "stream_schedule_tomorrow"],
  ];
  navEl.innerHTML = `<span class="nav-label">Pages:</span>` + links.map(([href, label, key]) =>
    `<a class="nav-link ${pageType === key ? "active" : ""}" href="${href}">${label}</a>`
  ).join("");
}

function connect() {
  const wsProto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${wsProto}//${location.host}/ws`);
  ws.addEventListener("message", (ev) => {
    try {
      const payload = JSON.parse(ev.data);
      if (payload.type === "commentary") {
        studioRecentLines.push({ speaker: payload.speaker || "expert", text: payload.text || "" });
        if (studioRecentLines.length > 12) studioRecentLines.shift();
        try { localStorage.setItem("cricket_live_studio_talk", JSON.stringify(studioRecentLines)); } catch {}
        if (pageType === "story") renderStudioStoryPage(null);
        if (ADDED_SLIDE_SPECS[pageType]) renderAddedSlide(pageType, null);
        return;
      }
      if (payload.type) return;
      renderPage(payload);
    } catch {}
  });
  ws.addEventListener("close", () => setTimeout(connect, 3000));
}

try {
  const cached = localStorage.getItem(STATE_CACHE_KEY);
  if (cached) renderPage(JSON.parse(cached));
} catch {}

fetch("/api/state").then((r) => (r.ok ? r.json() : null)).then(renderPage).catch(() => {});
connect();
