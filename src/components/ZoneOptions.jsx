import React, { useMemo } from "react";
import { zoneGroups } from "@/lib/timeZones";

/**
 * The <option>s for a time-zone <select>: chapter cities first, then every
 * zone in the world by region ("Lisbon (UTC+0)"). Put it inside the select,
 * after its own empty option.
 */
export default function ZoneOptions({ current = "" }) {
  const groups = useMemo(() => zoneGroups({ current }), [current]);
  return groups.map((g) => (
    <optgroup key={g.label} label={g.label}>
      {g.zones.map((z) => <option key={`${g.label}-${z.value}`} value={z.value}>{z.label}</option>)}
    </optgroup>
  ));
}
