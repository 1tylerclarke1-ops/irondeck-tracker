import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { revivableDecays, spendRevive } from "@/lib/revive";
import { num } from "@/components/run/runHelpers";

// Season 2: a perfect day with nothing to undo is banked. This spends one on a
// rotted card of Tyler's choosing (the card comes back, its replacement leaves).
export default function RevivePanel({ season, cards, decays, perfect, onDone }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const banked = num(season?.revives_banked);
  const options = revivableDecays(decays);

  if (!perfect && !done && banked < 1) return null;

  const revive = async (decay) => {
    if (!window.confirm(`Revive ${decay.card_removed}? ${decay.replacement_card || "Its replacement"} leaves the deck.`)) return;
    setBusy(true);
    try {
      const res = await spendRevive({ season, cards, decay });
      setDone(res);
      await onDone?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="border-amber-500/60 shadow-sm">
      <CardHeader>
        <CardTitle className="text-amber-600">Perfect day</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {perfect?.kind === "revived" && (
          <p className="font-medium">
            7–0! {perfect.revived} is back in the deck{perfect.removed ? ` and ${perfect.removed} has left it` : ""}. Update the deck in Arena.
          </p>
        )}
        {perfect?.kind === "banked" && (
          <p className="font-medium">7–0! Nothing has rotted yet, so the revive is banked for later.</p>
        )}
        {done && (
          <p className="font-medium">
            {done.revived} is back in the deck{done.removed ? ` and ${done.removed} has left it` : ""}. Update the deck in Arena.
          </p>
        )}
        {banked > 0 && (
          <div className="space-y-2">
            <p className="text-muted-foreground">
              {banked} banked revive{banked > 1 ? "s" : ""}. Pick a rotted card to bring back:
            </p>
            {options.length === 0 && <p className="text-muted-foreground">No rotted cards yet.</p>}
            {options.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-3 rounded-md border p-2">
                <span>
                  <span className="font-medium">{d.card_removed}</span>
                  {d.replacement_card && <span className="text-muted-foreground"> (replaced by {d.replacement_card})</span>}
                </span>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => revive(d)}>
                  Revive
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
