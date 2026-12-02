import { base44 } from "@/api/base44Client";
import { num } from "@/components/run/runHelpers";

// Season 2 revives: a perfect day (7–0) undoes the most recent rot, or, if
// nothing has rotted yet, is banked to revive a rotted card of Tyler's choosing.
// Undoing a rot is a straight reversal: the rotted card gets its copy back and
// the replacement card loses the copy it gained.

const zoneOf = (c) => c?.zone || "main";
const when = (d) => new Date(d?.date || d?.created_date || 0).getTime();

// Rots that can still be undone, newest first.
export function revivableDecays(decays) {
  return [...(decays || [])].filter((d) => !d.revived && d.card_removed).sort((a, b) => when(b) - when(a));
}

export async function reviveDecay({ decay, cards }) {
  const zone = decay.zone || "main";
  const sameZone = (c) => zoneOf(c) === zone;
  // The rotted card: prefer the original row that has copies missing.
  const rotted =
    cards.find((c) => c.name === decay.card_removed && sameZone(c) && num(c.original_copies) > num(c.copies)) ||
    cards.find((c) => c.name === decay.card_removed && sameZone(c)) ||
    cards.find((c) => c.name === decay.card_removed);
  // The replacement: the row that still holds a copy.
  const replacement = decay.replacement_card
    ? cards.find((c) => c.name === decay.replacement_card && sameZone(c) && num(c.copies) > 0) ||
      cards.find((c) => c.name === decay.replacement_card && num(c.copies) > 0)
    : null;
  const now = new Date().toISOString();
  await Promise.all([
    rotted ? base44.entities.Card.update(rotted.id, { copies: num(rotted.copies) + 1 }) : Promise.resolve(null),
    replacement ? base44.entities.Card.update(replacement.id, { copies: Math.max(0, num(replacement.copies) - 1) }) : Promise.resolve(null),
    base44.entities.Decay.update(decay.id, { revived: true, revived_at: now }),
  ]);
  return { revived: decay.card_removed, removed: replacement ? replacement.name : "" };
}

// Undo pressed on Season 2's 4th loss: take the rot back completely, as if it never happened
// (the card returns, the replacement leaves, the records go, the card goes back on the block).
export async function undoRot({ decayId, cards, season, block }) {
  const decay = decayId ? await base44.entities.Decay.get(decayId).catch(() => null) : null;
  if (decay) {
    const zone = decay.zone || "main";
    const rotted =
      cards.find((c) => c.name === decay.card_removed && zoneOf(c) === zone && num(c.original_copies) > num(c.copies)) ||
      cards.find((c) => c.name === decay.card_removed);
    const replacement = decay.replacement_card
      ? cards.find((c) => c.name === decay.replacement_card && zoneOf(c) === zone && num(c.copies) > 0)
      : null;
    const jobs = [];
    if (rotted) jobs.push(base44.entities.Card.update(rotted.id, { copies: num(rotted.copies) + 1 }));
    if (replacement) {
      const left = num(replacement.copies) - 1;
      jobs.push(left <= 0 && replacement.is_decay_replacement && !num(replacement.original_copies)
        ? base44.entities.Card.delete(replacement.id)
        : base44.entities.Card.update(replacement.id, { copies: Math.max(0, left) }));
    }
    const events = await base44.entities.DecayEvent.filter({ decay_id: decay.id }).catch(() => []);
    (events || []).forEach((e) => jobs.push(base44.entities.DecayEvent.delete(e.id)));
    jobs.push(base44.entities.Decay.delete(decay.id));
    await Promise.all(jobs);
  }
  if (season?.id && block) await base44.entities.Season.update(season.id, block);
}

// The perfect day itself: undo the latest rot, or bank a revive.
export async function perfectDay({ season, cards, decays }) {
  const latest = revivableDecays(decays)[0];
  if (latest) return { kind: "revived", ...(await reviveDecay({ decay: latest, cards })) };
  const banked = num(season.revives_banked) + 1;
  await base44.entities.Season.update(season.id, { revives_banked: banked });
  return { kind: "banked", banked };
}

// Spend a banked revive on a rot Tyler picks.
export async function spendRevive({ season, cards, decay }) {
  const res = await reviveDecay({ decay, cards });
  await base44.entities.Season.update(season.id, { revives_banked: Math.max(0, num(season.revives_banked) - 1) });
  return res;
}
