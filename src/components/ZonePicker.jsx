import React, { useMemo, useState } from "react";
import ZoneOptions from "@/components/ZoneOptions";
import { searchZones, zoneOptionLabel } from "@/lib/timeZones";

/**
 * Time zone field with a search box (H1, Julie 18/12: "can we had a search bar
 * so i can just type in the city?").
 *
 * Type a city — "Seattle", "Lisbon", "Abu Dhabi" — or an offset ("UTC+8"), then
 * click a match or press Enter for the first one. The full list stays below for
 * anyone who prefers to scroll, and shows what is chosen.
 */
export default function ZonePicker({ value = "", onChange, emptyLabel = "—", className = "", ariaLabel = "Time zone" }) {
  const [q, setQ] = useState("");
  const hits = useMemo(() => searchZones(q), [q]);
  const pick = (z) => { onChange(z); setQ(""); };
  return (
    <div data-zone-picker>
      <input
        type="search"
        aria-label={`${ariaLabel}: type a city to search`}
        placeholder="Type a city, e.g. Lisbon"
        className={`${className} bg-background text-foreground`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); if (hits[0]) pick(hits[0].value); }
          if (e.key === "Escape") setQ("");
        }}
      />
      {q.trim() && (
        <ul className="mt-1 max-h-56 overflow-auto border border-border bg-background" role="listbox" aria-label="Matching time zones" data-zone-results>
          {hits.length === 0 && <li className="px-3 py-2 text-xs text-muted-foreground">No match. Try a nearby big city, or pick from the list below.</li>}
          {hits.map((h, i) => (
            <li key={`${h.value}-${i}`} role="option" aria-selected={h.value === value}>
              <button type="button" onClick={() => pick(h.value)} className="block w-full px-3 py-2 text-left text-sm hover:bg-muted focus:bg-muted focus:outline-none">
                {h.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <select aria-label={ariaLabel} className={`${className} mt-2 bg-background text-foreground`} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{emptyLabel}</option>
        <ZoneOptions current={value} />
      </select>
      {value && <p className="mt-1 text-xs text-muted-foreground" data-zone-chosen>Chosen: {zoneOptionLabel(value)}</p>}
    </div>
  );
}
