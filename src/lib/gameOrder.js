import { base44 } from "@/api/base44Client";

// Season 2: the order of today's games (W = win, L = loss), for the HUD and the vertical.
// 1. The Run Tracker's own record (run.round_results), when it matches the score.
// 2. Otherwise the Arena helper's results counted for this round, in the order they finished.
// 3. Otherwise wins first, then losses (only the counts are known).

const toMs = (v) => {
  if (!v) return 0;
  const t = String(v);
  return new Date(/[zZ]$|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}Z`).getTime();
};

export async function loadRoundMatches(run) {
  if (!run?.id || !base44.entities.ArenaMatch) return [];
  const list = await base44.entities.ArenaMatch.filter({ run_id: run.id, outcome: "counted" }, "finished_at", 20).catch(() => []);
  const from = toMs(run.round_started_at);
  return (list || []).filter((m) => !from || toMs(m.finished_at) >= from);
}

export function gameOrder(run, matches) {
  const w = Number(run?.round_wins) || 0;
  const l = Number(run?.round_losses) || 0;
  const own = String(run?.round_results || "");
  if (own.length === w + l) return own.slice(0, 7);
  const fromArena = (matches || [])
    .slice()
    .sort((a, b) => toMs(a.finished_at) - toMs(b.finished_at))
    .map((m) => (m.result === "win" ? "W" : "L"))
    .join("");
  const aw = (fromArena.match(/W/g) || []).length;
  if (fromArena.length === w + l && aw === w) return fromArena.slice(0, 7);
  return ("W".repeat(w) + "L".repeat(l)).slice(0, 7);
}
