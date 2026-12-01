import React, { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { loadDayLogs } from "@/lib/roundDay";
import { gameOrder, loadRoundMatches } from "@/lib/gameOrder";
import { blockState } from "@/lib/condemned";
import { ukDate } from "@/lib/ukDay";
import { goldText, steelText, purpleText } from "@/lib/overlayText";
import { liveReload } from "@/lib/liveReload";
import Sentencing from "@/components/overlay/Sentencing";
import { SurviveCelebration } from "@/pages/Overlay";
import { demoDeathEvent, isDemoDeath, isDemoRot, demoBorn } from "@/lib/demoDeath";
import ChoppingBlock from "@/components/overlay/ChoppingBlock";
import CtaPopup from "@/components/overlay/CtaPopup";

// Shorts frame (1080×1920): a spoiler-free hook at the top, the game window, the stakes below.
// Built for a vertical recording canvas (Aitum Vertical): put the Arena capture in the window.
// The hook is fixed when the page loads (round start) and never reveals the result or the card;
// only the win/loss pips update live.
// Open /overlay/short in an OBS browser source sized 1080×1920, then right-click the
// source → "Screenshot (Source)" to save a full-size PNG for CapCut.
// The clip window is pure green (#00FF00): in CapCut put the frame ABOVE your clip and
// use Chroma key on it. Options: ?window=clear (transparent window instead of green),
// ?hook=YOUR TEXT&sub=YOUR TEXT (override the automatic hook).

const SHIELD = "https://media.base44.com/images/public/6ac605d777721f9149c6b225/5c1ebc3bb_tdc-shield.png";
const WIN = { x: 0, y: 390, w: 1080, h: 608 }; // the clip window (16:9)
const FRAME_BG = "radial-gradient(circle at 50% 30%, #2a1450, #0d0816 70%)";
// The HUD's own win medallions (numbered 1-7) and loss icons.
const DPRE = "https://base44.app/api/apps/6ac605d777721f9149c6b225/files/mp/public/6ac605d777721f9149c6b225/";
const WON = ["d00d35fc6", "4a1fe34b6", "894562e97", "8e4c0cdf4", "f6c98f779", "c22df9ff5", "6b3cea327", "2aa7c4fa9"].map((h, i) => `${DPRE}${h}_win-won-${i}.png`);
// Season 2: a lost game (and the loss count) is the lit medallion turned rot-purple, so its number stays bright
const LOSS_TINT = "hue-rotate(230deg) saturate(1.25) brightness(1.08) drop-shadow(0 0 6px rgba(150,80,255,.85))";
const FUTURE = ["ae065396e", "72347b8a9", "866337c2f", "0c3e97da6", "32d047d90", "881388982", "be6471094", "d034996f4"].map((h, i) => `${DPRE}${h}_win-future-${i}.png`);
const LOSS_EMPTY = `${DPRE}43bd79795_loss-empty.png`;
const LOSS_1 = `${DPRE}04f5808d9_loss-1.png`;
const LOSS_2 = `${DPRE}0901a13ba_loss-2.png`;
const n = (v) => Number(v) || 0;
const toMs = (v) => {
  if (!v) return 0;
  const s = String(v);
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + "Z") || 0;
};
const scry = (id) => (id ? `https://api.scryfall.com/cards/${id}?format=image&version=normal` : "");
const up = (s) => (s || "").toUpperCase();

// Arena rank emblems: the same sheet as the HUD (4 columns: Tier 4 → 1 · 6 rows: Bronze → Mythic)
const RANK_SPRITE = "https://media.base44.com/images/public/6ac605d777721f9149c6b225/78b084191_rank-emblems.png";
const RANK_ROWS = ["Bronze", "Silver", "Gold", "Platinum", "Diamond", "Mythic"];

async function loadDay() {
  const seasons = await base44.entities.Season.filter({ status: "active" });
  const season = seasons && seasons[0];
  if (!season) return null;
  const [cards, runs, logs, evs, ranks] = await Promise.all([
    base44.entities.Card.filter({ season_id: season.id }),
    base44.entities.Run.filter({ season_id: season.id }),
    loadDayLogs(season.id),
    base44.entities.DecayEvent.filter({ season_id: season.id }, "-updated_date", 1).catch(() => []),
    base44.entities.ArenaRank ? base44.entities.ArenaRank.list("-created_date", 1).catch(() => []) : [],
  ]);
  const today = ukDate();
  const todayLog = [...logs].filter((l) => l.date === today && l.result !== "missed")
    .sort((a, b) => toMs(b.created_date) - toMs(a.created_date))[0] || null;
  // The current run, as on the HUD: the one in progress, else the latest attempt.
  const run = runs.find((r) => r.result === "in_progress") ||
    [...runs].sort((a, b) => n(b.attempt_number) - n(a.attempt_number))[0] || null;
  const ev = evs && evs[0] && ukDate(evs[0].updated_at || evs[0].created_date) === today ? evs[0] : null;
  const block = blockState(season);
  const byName = (name) => cards.find((c) => up(c.name) === up(name));
  const rotted = cards.reduce((s, c) => (n(c.original_copies) > 0 ? s + Math.max(0, n(c.original_copies) - n(c.copies)) : s), 0);
  const pardonedToday = season.pardoned_at && ukDate(season.pardoned_at) === today;
  // Always the current round's results (they reset to 0-0 when Start Round is pressed),
  // not an earlier finished round from today's day log.
  const wins = n(run?.round_wins);
  const losses = n(run?.round_losses);
  const games = n(season.season_number) >= 2 ? gameOrder(run, await loadRoundMatches(run)) : "";
  return {
    season, cards, block, ev, todayLog, wins, losses, rotted,
    roundKey: `${run?.id || ""}|${run?.round_started_at || ""}`, // changes when a new round starts
    pardonedToday, pardonedName: season.last_pardoned,
    runWins: n(run?.total_wins),
    results: games, // Season 2: today's games in order (WLW...)
      runStatus: run?.round_status || "", runUpdated: run?.updated_date || "", runId: run?.id || "",
      day: n(todayLog?.day) || n(logs.length) + 1,
      total: (n(todayLog?.day) || n(logs.length) + 1) + n(logs.priorDays), // challenge day
    rank: ranks && ranks[0],
    cardImg: (name) => scry(byName(name)?.scryfall_id),
  };
}

// The hooks: the stakes, never the outcome. They take turns at the top (4s each).
// Day 1 of a sentence the card stays hidden (the wheel reveals it in that episode);
// day 2+ it was revealed in an earlier episode, so it spins: real art <-> card back.
function hookFor(d) {
  const b = d.block;
  const always = { hook: "EVERY LOSS COSTS A CARD.", sub: "CAN THIS DECK STILL REACH MYTHIC?" };
  if (!b) return { tone: "gold", hooks: [{ hook: "THE DECK AWAITS.", sub: "WHICH CARD IS NEXT?" }, always], label: "", detail: "", show: false };
  const label = `CONDEMNED · DAY ${b.day} OF ${b.sentence}`;
  const lowered = b.pool && b.pool !== "rare";
  const s2 = n(d.season?.season_number) >= 2; // Season 2: the 4th loss of the day rots it
  const detail = lowered ? "NO RARES LEFT · THE UNCOMMONS STAND TRIAL" : s2 ? "FOUR LOSSES TODAY AND IT ROTS" : "LOSE TWICE TODAY AND IT ROTS";
  const show = b.day >= 2;
  const hooks = [];
  let tone = "rot";
  if (b.capture >= 3) hooks.push({ hook: "THE EXECUTIONER'S VENDETTA.", sub: "ONE DAY · NO MISTAKES" });
  else if (b.capture === 2 && b.day === 1) hooks.push({ hook: "THE EXECUTIONER REMEMBERS.", sub: `CAUGHT AGAIN · ${b.sentence} DAYS TO SURVIVE` });
  if (b.day >= b.sentence) { tone = "gold"; hooks.push({ hook: "ONE DAY FROM FREEDOM.", sub: "SURVIVE TODAY AND IT WALKS FREE" }); }
  else hooks.push({ hook: s2 ? "FOUR LOSSES AND IT ROTS." : "LOSE TWICE AND IT ROTS.", sub: `DAY ${b.day} OF ${b.sentence} ON THE CHOPPING BLOCK` });
  if (b.day >= 2) hooks.push({ hook: `${up(b.name)}.`, sub: "STILL ON THE CHOPPING BLOCK" });
  else hooks.push({ hook: "THE SHUFFLE HAS CHOSEN.", sub: `${up(b.name)} IS ON THE BLOCK` });
  hooks.push(always);
  return { tone, hooks, label, detail, show, image: show ? d.cardImg(b.name) : "" };
}

export default function OverlayShortFrame() {
  const [d, setD] = useState(null);
  const [locked, setLocked] = useState(null); // the hook, fixed at the first load
  const q = new URLSearchParams(window.location.search);
  const clear = q.get("window") === "clear";
  const [shuffle, setShuffle] = useState(q.get("shuffle") === "now" ? Date.now() : 0); // when the shuffle started
  const demoPardon = q.get("demo") === "pardon"; // test the release with today's card
  const [survive, setSurvive] = useState(q.get("survive") === "now" || demoPardon); // the vertical SURVIVED screen

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    let active = true;
    const load = async () => {
      const day = await loadDay();
      if (!active || !day) return;
      setD(day);
      // Hooks stay fixed for the whole round (so they never give away the result), and are
      // picked fresh when a new round starts.
      setLocked((h) => (h && h.key === day.roundKey ? h : { ...hookFor(day), key: day.roundKey }));
    };
    const stop = liveReload(["Run", "DayLog", "Season", "DecayEvent", "ArenaRank", "ArenaMatch"], load);
    return () => { active = false; stop(); };
  }, []);

  
  // The 7th win: SURVIVED plays if the win has only just happened (not when OBS reloads later),
  // and holds until the next round starts.
  const celebrated = useRef("");
  useEffect(() => {
    if (!d) return;
    if (d.runStatus !== "survived") { if (q.get("survive") !== "now" && !demoPardon) setSurvive(false); return; }
    if (celebrated.current === d.roundKey) return;
    celebrated.current = d.roundKey;
    if (Date.now() - toMs(d.runUpdated) < 60000) setSurvive(true);
  }, [d]);

    // The second loss: the execution plays inside the game window, timed like the landscape.
  // Holds on the scavenged card until the next round starts. ?demo=death to test (as on the Layout).
  const [death, setDeath] = useState(null);
  const deathFor = useRef("");
  const lastBlock = useRef(""); // the condemned card (the block is cleared the moment it rots)
  if (d?.block?.name) lastBlock.current = d.block.name;
    useEffect(() => {
    if (!isDemoDeath && !isDemoRot) return undefined; // the demo "loses" at its start time, like the Layout and Death Screen
    const t = setTimeout(() => setDeath({ died: demoBorn, name: lastBlock.current, roll: isDemoRot }), Math.max(0, demoBorn - Date.now()));
    return () => clearTimeout(t);
  }, []);

  // Season 2: the 4th loss rots the card mid-day (event step "rot"): the randomiser plays in
  // the window for a few seconds, then it clears so the games carry on.
  const isS2 = n(d?.season?.season_number) >= 2;
  useEffect(() => {
    if (!d || isDemoDeath || !isS2) return;
    const e = d.ev;
    if (!e || e.step !== "rot" || e.run_id !== d.runId || deathFor.current === e.id) return;
    deathFor.current = e.id;
    const born = toMs(e.updated_at) || toMs(e.created_date);
    if (Date.now() - born < ROLL_HOLD_MS) setDeath({ died: born, name: e.card_removed, roll: true });
  }, [d, isS2]);
  useEffect(() => {
    if (!death?.roll) return undefined;
    const t = setTimeout(() => setDeath(null), Math.max(0, death.died + 500 + ROLL_HOLD_MS - Date.now()));
    return () => clearTimeout(t);
  }, [death]);

  useEffect(() => {
    if (!d || isDemoDeath || isS2) return;
    if (d.runStatus !== "died") { setDeath(null); return; }
    if (deathFor.current === d.roundKey) return;
    deathFor.current = d.roundKey;
    const died = toMs(d.runUpdated);
    if (Date.now() - died < 120000) setDeath({ died, name: lastBlock.current });
  }, [d]);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    if (!death) return undefined;
    const t = setInterval(() => setClock(Date.now()), 50);
    return () => clearInterval(t);
  }, [death]);
  const ev = !death || !d ? null
    : isDemoDeath || isDemoRot ? demoDeathEvent(d.season, d.cards)
    : d.ev && d.ev.run_id === d.runId ? d.ev : null;
  const evBorn = ev ? toMs(ev.updated_at) || toMs(ev.created_date) : 0;
  const axeAt = ev ? (death.roll ? evBorn + 500 : Math.max(death.died + ROT_LEAD_MS, evBorn + 500)) : 0;
  const tA = axeAt ? clock - axeAt : -1; // ms since the axe lifted (negative: not yet)
  const struck = death?.roll ? true : tA >= T_IMPACT;
  const landed = death?.roll ? tA >= ROLL_LAND : tA >= T_FLY;
  const dName = up(ev?.card_removed || death?.name || "");
  const rName = up(ev?.replacement_card || "");

  // The landscape intro tells us when its shuffle starts, so it plays here at the same time.
  useEffect(() => {
    const play = (m) => { if (m && m.type === "sentencing" && Date.now() - m.at < 15000) setShuffle(m.at); };
    let ch = null;
    try { ch = new BroadcastChannel("irondeck"); ch.onmessage = (e) => play(e.data); } catch { /* not supported */ }
    const onStore = (e) => { if (e.key === "irondeck-sentencing" && e.newValue) { try { play(JSON.parse(e.newValue)); } catch { /* bad value */ } } };
    window.addEventListener("storage", onStore);
    return () => { try { ch?.close(); } catch { /* closed */ } window.removeEventListener("storage", onStore); };
  }, []);

  const h = locked || { tone: "gold", hooks: [{ hook: "IRONDECK", sub: "CAN A ROTTING DECK REACH MYTHIC?" }], label: "", detail: "", show: false };
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTurn((t) => t + 1), 4000);
    return () => clearInterval(id);
  }, []);
  // On the 7th win the frame shows the result: the hook, and the card facing front with its fate.
  const free = survive && ((d?.pardonedToday && !d?.block) || demoPardon);
  // The last day survived: after SURVIVED, the chopping block shows the card walking free in the window.
  const [release, setRelease] = useState(false);
  useEffect(() => {
    if (!free) { setRelease(false); return undefined; }
    const t = setTimeout(() => setRelease(true), 4500);
    return () => clearTimeout(t);
  }, [free]);
  const cardName = d?.block?.name || (free && d ? d.pardonedName : "");
  const cur = survive
    ? (free ? { hook: "PARDONED.", sub: `${d?.wins || 0}–${d?.losses || 0} · ${up(cardName)} WALKS FREE` }
      : { hook: "DAY SURVIVED.", sub: `${d?.wins || 0}–${d?.losses || 0} · THE DECK LIVES ANOTHER DAY` })
    : death?.roll
    ? { hook: "THE FOURTH LOSS.", sub: landed ? `${rName} JOINS THE DECK · PLAY ON` : `${dName || "THE CONDEMNED CARD"} ROTS` }
    : death
    ? { hook: "DEATH RUN.", sub: landed ? `${dName} ROTTED · SOMETHING CRAWLED OUT` : `${d?.wins || 0}–${d?.losses || 0} · ${dName || "THE CONDEMNED CARD"} ROTS` }
    : h.hooks[turn % h.hooks.length];
  const label = survive ? (cardName ? (free ? "WALKS FREE" : "SURVIVES ANOTHER DAY") : "")
    : death ? (landed ? "SCAVENGED" : struck ? "ROTTED" : "ON THE BLOCK")
    : h.label;
  const detail = survive ? up(cardName) : death ? (landed ? rName : dName) : h.detail;
  // The card under the window: the condemned card, rotting, then the scavenged card
  const slotImg = death
    ? (landed ? ev?.replacement_card_image : ev?.card_removed_image || (death.name && d ? d.cardImg(death.name) : "")) || ""
    : cardName ? d.cardImg(cardName) : "";
  const slotRot = Boolean(death) && struck && !landed;
  const hook = q.get("hook") || cur.hook;
  const sub = q.get("sub") || cur.sub;
  const rot = !survive && (death ? !landed : h.tone === "rot");
  const glow = rot ? "rgba(150,80,255,.85)" : "rgba(255,180,70,.85)";
  const hookSize = hook.length > 22 ? 82 : hook.length > 11 ? 100 : 128;

  return (
    <div style={{ position: "relative", width: 1080, height: 1920, overflow: "hidden",
      background: clear ? "transparent" : FRAME_BG, fontFamily: "'Barlow Condensed', sans-serif", textAlign: "center" }}>
      <style>{`
        @keyframes sfSlam { 0% { opacity: 0; transform: scale(1.6) } 60% { opacity: 1; transform: scale(.96) } 100% { transform: scale(1) } }
        @keyframes sfSpin { from { transform: rotateY(0deg) } to { transform: rotateY(360deg) } }
        @keyframes sfGlow { 0%,100% { box-shadow: 0 0 30px 6px ${glow} } 50% { box-shadow: 0 0 60px 16px ${glow} } }
      `}</style>

      {/* ?window=clear: the background is drawn above and below the window only, so the game shows through */}
      {clear && [[0, WIN.y], [WIN.y + WIN.h, 1920 - WIN.y - WIN.h]].map(([top, h]) => (
        <div key={top} style={{ position: "absolute", left: 0, top, width: 1080, height: h,
          background: FRAME_BG, backgroundSize: "1080px 1920px", backgroundPosition: `0 ${-top}px` }} />
      ))}

      {/* Hook */}
      <div key={hook} style={{ position: "absolute", left: 40, right: 40, top: 30, height: WIN.y - 50, display: "flex", flexDirection: "column",
        justifyContent: "center", animation: "sfSlam .7s ease-out both" }}>
        <div style={{ ...(rot ? purpleText(hookSize) : goldText(hookSize)), lineHeight: 1, letterSpacing: 2 }}>{hook}</div>
        <div style={{ ...steelText(42), marginTop: 14, lineHeight: 1.1 }}>{sub}</div>
      </div>

      {/* Clip window: green for CapCut chroma key (or transparent with ?window=clear) */}
      <div style={{ position: "absolute", left: WIN.x, top: WIN.y - 6, width: WIN.w, height: 6, background: rot ? "#9b5cff" : "#FFCF7A" }} />
      <div style={{ position: "absolute", left: WIN.x, top: WIN.y + WIN.h, width: WIN.w, height: 6, background: rot ? "#9b5cff" : "#FFCF7A" }} />
      <div style={{ position: "absolute", left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, background: clear ? "transparent" : "#00FF00" }} />

      {/* The stakes: the card, what's happening to it, today's score */}
      {/* The pull to the full video, right under the clip (YouTube's buttons can't cover it here) */}
      <div style={{ position: "absolute", left: 0, right: 0, top: WIN.y + WIN.h + 22, ...goldText(46), letterSpacing: 3, whiteSpace: "nowrap" }}>
        FULL EPISODE ON THE CHANNEL ▸
      </div>

      <div style={{ position: "absolute", left: 60, right: 60, top: WIN.y + WIN.h + 100, display: "flex", gap: 44, alignItems: "center" }}>
        {/* The condemned card spins: day 1 a card back both sides ("?"), day 2+ the real art on the front */}
        <div style={{ width: 300, height: 418, flex: "none", perspective: 1200 }}>
          <div style={{ position: "relative", width: "100%", height: "100%", transformStyle: "preserve-3d", animation: survive || death ? "none" : "sfSpin 6s linear infinite" }}>
            {[0, 180].map((deg) => {
              const img = slotImg;
              const front = deg === 0 && img;
              return (
                <div key={deg} style={{ position: "absolute", inset: 0, borderRadius: 16, overflow: "hidden", backfaceVisibility: "hidden",
                  transform: "rotateY(" + deg + "deg)", animation: "sfGlow 2.4s ease-in-out infinite",
                  background: front ? "#120a20" : "repeating-linear-gradient(45deg, #1a0d2e 0 14px, #140a24 14px 28px)",
                  border: front ? "none" : "4px solid " + (rot ? "#9b5cff" : "#FFCF7A"), display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {front
                    ? <img src={img} alt="" style={{ width: "100%", height: "100%", maxWidth: "none", display: "block",
                        filter: slotRot ? "grayscale(.9) brightness(.5) sepia(.4) hue-rotate(215deg) saturate(2.2)" : "none", transition: "filter 4s ease" }} />
                    : <div style={{ ...(rot ? purpleText(220) : goldText(220)), lineHeight: 1 }}>?</div>}
                </div>
              );
            })}
          </div>
        </div>
        <div style={{ flex: 1, textAlign: "left" }}>
          {label && <div style={{ ...(rot ? purpleText(46) : goldText(46)), lineHeight: 1.05 }}>{label}</div>}
          {detail && <div style={{ ...steelText(34), marginTop: 10, lineHeight: 1.1 }}>{detail}</div>}
          {d?.block && label && !death && (
            <div style={{ display: "flex", gap: 12, marginTop: 18 }}>
              {Array.from({ length: d.block.sentence }).map((_, i) => (
                <div key={i} style={{ width: 70, height: 20, borderRadius: 10, border: "3px solid #c9a8ff", background: i < d.block.day - 1 ? "#c9a8ff" : "transparent" }} />
              ))}
            </div>
          )}
          {/* Today's round: 7 win pips, 2 loss pips (Season 2: 7 games in order, 4 loss pips) */}
          <div style={{ ...steelText(30), marginTop: 30 }}>TODAY</div>
          {isS2 ? (() => {
            const w = d?.wins || 0, l = d?.losses || 0;
            const games = d?.results && d.results.length === w + l ? d.results : "W".repeat(w) + "L".repeat(l);
            return (
              <div style={{ display: "flex", gap: 2, marginTop: 8, alignItems: "center" }}>
                {[1, 2, 3, 4, 5, 6, 7].map((slot) => (
                  games[slot - 1] === "L" ? (
                    // a lost game: its own game number, in the rot colours (the loss count is in the diamonds)
                    <img key={"g" + slot} src={WON[slot]} alt=""
                      style={{ width: 62, height: 62, maxWidth: "none", display: "block", filter: LOSS_TINT }} />
                  ) : (
                    <img key={"g" + slot} src={(games[slot - 1] === "W" ? WON : FUTURE)[slot]} alt=""
                      style={{ width: 62, height: 62, maxWidth: "none", display: "block" }} />
                  )
                ))}
                <div style={{ width: 12 }} />
                {[1, 2, 3, 4].map((k) => (
                  // the loss count, numbered 1–4
                  <img key={"l" + k} src={(l >= k ? WON : FUTURE)[k]} alt=""
                    style={{ width: 50, height: 50, maxWidth: "none", display: "block", filter: l >= k ? LOSS_TINT : "none" }} />
                ))}
              </div>
            );
          })() : (
          <div style={{ display: "flex", gap: 2, marginTop: 8, alignItems: "center" }}>
            {[1, 2, 3, 4, 5, 6, 7].map((slot) => (
              <img key={"w" + slot} src={(slot <= (d?.wins || 0) ? WON : FUTURE)[slot]} alt=""
                style={{ width: 62, height: 62, maxWidth: "none", display: "block" }} />
            ))}
            <div style={{ width: 12 }} />
            {[1, 2].map((n) => (
              <img key={"l" + n} src={(d?.losses || 0) >= n ? (n === 1 ? LOSS_1 : LOSS_2) : LOSS_EMPTY} alt=""
                style={{ width: 54, height: 54, maxWidth: "none", display: "block" }} />
            ))}
          </div>
          )}
        {d?.rank && <RankRow rank={d.rank} />}
        </div>
      </div>

      {/* Season line + the pull to the full video */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 1545, ...steelText(32), letterSpacing: 2, whiteSpace: "nowrap" }}>
          {d ? `S${d.season.season_number} · DAY ${d.day} · CHALLENGE DAY ${d.total} · ${d.rotted} ROTTED` : ""}
      </div>

      {/* Bottom 330px is covered by YouTube's title and buttons: keep it to the logo only */}
      <img src={SHIELD} alt="" style={{ position: "absolute", left: 540 - 60, top: 1640, height: 140, width: "auto", maxWidth: "none", opacity: 0.35 }} />
    
      {/* The shuffle, in time with the landscape intro (or ?shuffle=now to test) */}
      {shuffle > 0 && d && (
        <Sentencing key={shuffle} season={d.season} cards={d.cards} day={d.day} active vertical onDone={() => setShuffle(0)} />
      )}
      
      {/* The 7th win: SURVIVED plays inside the game window; the frame around it updates (or ?survive=now to test) */}
      {survive && d && (
        <SurviveCelebration box={{ left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h }} emblemW="55%" />
      )}

      {/* The last day survived: after SURVIVED, the card walks free on the block (or ?demo=pardon to test) */}
      {survive && release && d && cardName && (
        <VerticalRelease name={cardName} image={d.cardImg(cardName)} sentence={Number(d.season?.block_sentence) || 3} />
      )}

      {/* The second loss: the execution plays inside the game window (or ?demo=death to test) */}
      {death && d && <VerticalExecution ev={ev} tA={tA} roll={Boolean(death.roll)} />}
      
      {/* Like / Subscribe after every game, bottom-right of the game window (never over a big moment) */}
      <CtaPopup s2={isS2} pos={{ left: 770, top: WIN.y + WIN.h - 150, width: 290 }}
        blocked={survive || Boolean(death) || shuffle > 0 || release || !d || d.runStatus !== "playing"}
        wins={d?.wins || 0} losses={d?.losses || 0} />
    </div>
  );
}


// The current Arena rank, compact: emblem, rank + tier, and the 6 step pips
function RankRow({ rank }) {
  const cls = rank.rank_class || "";
  const row = RANK_ROWS.indexOf(cls);
  const mythic = cls === "Mythic";
  const hasTier = n(rank.tier) > 0; // never invent a tier Arena hasn't reported
  const tier = hasTier ? Math.min(4, Math.max(1, n(rank.tier))) : 4;
  const steps = Math.max(0, Math.min(6, n(rank.step)));
  const S = 84;
  const sub = mythic
    ? (rank.leaderboard_place ? `#${rank.leaderboard_place}` : rank.percentile ? `${Math.round(n(rank.percentile))}%` : "")
    : hasTier ? `TIER ${tier}` : "";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 22 }}>
      {row >= 0 && (
        <div style={{ width: S, height: S, flex: "none", backgroundImage: `url(${RANK_SPRITE})`, backgroundSize: `${S * 4}px ${S * 6}px`,
          backgroundPosition: `${-(mythic ? 0 : 4 - tier) * S}px ${-row * S}px`, backgroundRepeat: "no-repeat",
          filter: "drop-shadow(0 4px 8px rgba(0,0,0,.8))" }} />
      )}
      <div>
        <div style={{ ...goldText(40), lineHeight: 1 }}>{up(cls) || "—"}{sub ? ` · ${sub}` : ""}</div>
        {!mythic && (
          <div style={{ display: "flex", gap: 9, marginTop: 12, paddingLeft: 4 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} style={{ width: 16, height: 16, transform: "rotate(45deg)", borderRadius: 3, border: "2px solid #120d08",
                background: i < steps ? "linear-gradient(135deg,#FFF0CD,#D68C3C)" : "rgba(60,64,72,0.9)",
                boxShadow: i < steps ? "0 0 8px rgba(255,170,60,.8)" : "none" }} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
} 

// ---------- The vertical execution (plays inside the game window) ----------
// The sidebar's own chopping block plays in the middle of the window (sound off), started when
// the axe lifts, so it is the same execution at the same moment as the landscape. When the
// landscape's scavenged card flies into the game, the vertical shows it big in the window.
const DEATH_RUN_IMG = "https://media.base44.com/images/public/6ac605d777721f9149c6b225/aed9fb1b2_irondeck-deathrun-emblem.webp";
const ROT_BG = "https://media.base44.com/images/public/6ac605d777721f9149c6b225/bddf3495c_irondeck-corrupted-background.webp";
const ROT_LEAD_MS = 6500; // must match OverlayDeck / OverlayDeath: the axe lifts 6.5s after the second loss
const T_IMPACT = 3650; // the axe hits (ChoppingBlock)
const VX_RND_GAPS = [70, 70, 70, 75, 80, 90, 100, 115, 135, 160, 190, 230, 280, 340];
const T_LAND = VX_RND_GAPS.reduce((t, g) => t + g, 14200); // the scavenged card lands on the block (ChoppingBlock)
const T_FLY = T_LAND + 600; // ...and flies into the game (OverlayDeath FLY_AFTER_AXE_MS)
const ROLL_LAND = T_LAND - 9000; // Season 2 "roll": ChoppingBlock skips the first 9s (the axe), so the card lands ~7s in
const ROLL_HOLD_MS = 12500; // must match OverlayDeck: the randomiser, then a few seconds on the new card
const CB_W = 432; // the chopping block's size in the sidebar
const CB_H = 758;
const CB_S = WIN.h / CB_H; // scaled to the window's height
if (typeof Image !== "undefined") { new Image().src = DEATH_RUN_IMG; new Image().src = ROT_BG; }

function VerticalExecution({ ev, tA, roll }) {
  // Season 2 (roll): no DEATH RUN and no big card, just the randomiser, which ends on the new card
  const waiting = !ev || (!roll && tA < 0); // DEATH RUN while the axe hasn't lifted yet
  const landed = !roll && tA >= T_FLY;
  return (
    <div style={{ position: "absolute", left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, zIndex: 50, overflow: "hidden", pointerEvents: "none",
      background: `#08040f url(${ROT_BG}) center / cover`, animation: "vxIn .6s ease both" }}>
      <style>{`
        @keyframes vxIn { from { opacity: 0 } to { opacity: 1 } }
        @keyframes vxGrow { 0% { opacity: 0; transform: translate(-50%,-50%) scale(.2) } 70% { opacity: 1; transform: translate(-50%,-50%) scale(1.05) } 100% { opacity: 1; transform: translate(-50%,-50%) scale(1) } }
        @keyframes vxBurst { 0% { opacity: 0; transform: scale(.6) } 15% { opacity: 1 } 100% { opacity: 0; transform: scale(1.9) } }
        @keyframes vxLand { 0% { opacity: 0; transform: scale(.55) } 60% { opacity: 1; transform: scale(1.08) } 100% { opacity: 1; transform: scale(1) } }
        @keyframes vxGold { 0%,100% { box-shadow: 0 0 30px 6px rgba(255,180,70,.6) } 50% { box-shadow: 0 0 60px 16px rgba(255,190,90,.95) } }
      `}</style>

      {/* DEATH RUN grows in while the axe waits */}
      <div style={{ position: "absolute", inset: 0, opacity: waiting ? 1 : 0, transition: "opacity .6s ease" }}>
        <img src={DEATH_RUN_IMG} alt="" style={{ position: "absolute", left: "50%", top: "50%", width: "62%", maxWidth: "none",
          animation: "vxGrow 1s cubic-bezier(.2,.8,.3,1) .3s both", filter: "drop-shadow(0 0 30px rgba(150,80,255,.9))" }} />
      </div>

      {/* The sidebar's chopping block: the axe, the rot, the rarity roll and the scavenge */}
      {!waiting && !landed && (
        <div style={{ position: "absolute", left: (WIN.w - CB_W * CB_S) / 2, top: 0, width: CB_W, height: CB_H,
          transform: `scale(${CB_S})`, transformOrigin: "0 0", animation: "vxIn .5s ease both",
          background: "rgba(8,9,13,.72)", borderRadius: 14, boxShadow: "0 0 30px rgba(150,80,255,.5)" }}>
          <ChoppingBlock mode={roll ? "roll" : "rot"} name={ev.card_removed} image={ev.card_removed_image}
            newName={ev.replacement_card} newImage={ev.replacement_card_image}
            rarity={ev.rarity_roll} rollCards={ev.roll_cards} playSound={false} />
        </div>
      )}

      {/* The scavenged card, big in the window, until the next round */}
      {landed && ev?.replacement_card_image && (
        <>
          <div style={{ position: "absolute", left: (WIN.w - 344) / 2, top: 28, width: 344, height: 480 }}>
            <div style={{ position: "absolute", inset: -90, borderRadius: "50%", mixBlendMode: "screen", pointerEvents: "none",
              background: "radial-gradient(closest-side, rgba(255,235,190,.95), rgba(255,170,60,.5) 45%, transparent 75%)", animation: "vxBurst .9s ease-out both" }} />
            <div style={{ position: "absolute", inset: 0, borderRadius: 16, overflow: "hidden",
              animation: "vxLand .6s cubic-bezier(.2,.8,.3,1) both, vxGold 2.4s ease-in-out .6s infinite" }}>
              <img src={ev.replacement_card_image} alt="" style={{ width: "100%", height: "100%", maxWidth: "none", display: "block" }} />
            </div>
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 12, whiteSpace: "nowrap", ...goldText(50), animation: "vxIn .5s ease .3s both" }}>
            {up(ev.replacement_card || "")} · JOINS THE DECK
          </div>
        </>
      )}
    </div>
  );
}

// The last day survived: the sidebar's chopping block plays the release in the window (the golden
// frame grows to the arch and star, the axe pulls out, the stump heals and the card walks free).
function VerticalRelease({ name, image, sentence }) {
  return (
    <div style={{ position: "absolute", left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, zIndex: 51, overflow: "hidden", pointerEvents: "none",
      background: "radial-gradient(circle at 50% 45%, #3a2410, #050302 75%)", animation: "vrIn .8s ease both" }}>
      <style>{`@keyframes vrIn { from { opacity: 0 } to { opacity: 1 } }`}</style>
      <div style={{ position: "absolute", left: (WIN.w - CB_W * CB_S) / 2, top: 0, width: CB_W, height: CB_H,
        transform: `scale(${CB_S})`, transformOrigin: "0 0" }}>
        <ChoppingBlock mode="free" name={name} image={image} day={sentence} sentence={sentence} />
      </div>
    </div>
  );
}