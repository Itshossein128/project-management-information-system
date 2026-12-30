import { useId } from "react";

/** Axonometric frame. Each bay projects to 48 × 20, each storey to 34. */
function Storey({ level }: { level: number }) {
  return (
    <g transform={`translate(54 ${256 - level * 34})`}>
      <path d="M-8 0 96-43 248 20 144 63Z" fill="var(--deck)" />
      <path d="M-8 0 144 63v6L-8 6Z" fill="var(--edge)" />
      <path d="M144 63 248 20v6L144 69Z" fill="var(--shade)" />
      <path d="M0 0 144 60 240 20 96-40Z M48 20l96-40m-48 60 96-40M48-20l144 60" opacity=".32" />
      {level === 2 && (
        <path d="M0 0 96-40 240 20 144 60Z M23 0 143 50 217 20 97-30Z" fill="var(--shade)" fillRule="evenodd" opacity=".22" stroke="none" />
      )}
      {level < 2 && (
        <g fill="var(--shade)">
          <path d="M5-2 96-40 235 18 143 37Z" opacity=".25" stroke="none" />
          <path d="M48-20v-30l96 40v30Z" />
          <path d="M144 20v-30l48-20V0Z" fill="var(--edge)" />
          <path d="M60-15v-22l13 5v22m19 8v-22l13 5V3m51 12V-7l13-5v21" fill="var(--ink)" />
        </g>
      )}
      {[2, 1, 0].map((row) =>
        [0, 1, 2, 3].map((bay) => (
          <g key={`${row}-${bay}`} transform={`translate(${(bay + row) * 48} ${(bay - row) * 20})`}>
            <path d="M-4-2v-32l4 2V0Z" fill="var(--edge)" />
            <path d="M0 0v-32l4-2v32Z" fill="var(--shade)" />
            {level === 2 && <path d="M-4-34l4-2 4 2-4 2Z" fill="var(--deck)" />}
          </g>
        )),
      )}
      {level < 2 && (
        <g strokeWidth=".8">
          <path d="M4-4v-25l40 17v25Z" fill="var(--shade)" />
          <path d="M4-4 44-12M4-29 44 13" stroke="var(--deck)" strokeWidth="2" />
          <path d="M148 56V31l40-17v25Z" fill="var(--shade)" />
          <path d="M158 52V27m10 21V23m10 21V18" />
          <path d="M4-29 140 28v6L4-23Zm144 60 88-37v6l-88 37Z" fill="var(--ink)" opacity=".42" />
        </g>
      )}
      {level === 2 && (
        <g fill="var(--edge)">
          <path d="M44-54 96-76 244-14v6L96-70 44-48Z" />
          <path d="M144 24 244-18v6L144 30Z" fill="var(--shade)" />
          <path d="M44-58 144-16v6L44-52Z" />
        </g>
      )}
    </g>
  );
}

function TowerCrane() {
  return (
    <g>
      <path d="M302 256l31-13 30 12-31 13Z" fill="var(--deck)" />
      <path d="M302 256v6l30 12v-6Zm30 12 31-13v6l-31 13Z" fill="var(--shade)" />
      <g stroke="var(--signal)" strokeWidth="2">
        <path d="M320 256V60h19v196M326 253V60" />
        {Array.from({ length: 10 }, (_, i) => (
          <path key={i} transform={`translate(320 ${66 + 19 * i})`} d="M0 0h19L0 19m6-19 13 19" />
        ))}
        <path d="M318 48 330 12 342 48M324 32h12l-9-9h7" />
        <path d="M48 56 60 46h337l8 10ZM60 46l12 10" />
        {Array.from({ length: 14 }, (_, i) => (
          <path key={i} transform={`translate(${72 + 23 * i} 56)`} d="M0 0l11-10L23 0" />
        ))}
      </g>
      <path d="M62 46 330 12 392 46M201 46 330 12 362 46" />
      <path d="M316 68h27v-9h-27Z" fill="var(--ink)" />
      <path d="M299 57h18v19h-21Z" fill="var(--signal)" />
      <path d="M302 60h11v10h-13Zm73-4h24v17h-24Z" fill="var(--ink)" />
      <path d="M381 57v15m6-15v15m6-15v15" stroke="var(--edge)" />
      <circle cx="330" cy="12" r="3" fill="var(--signal)" stroke="none" />
    </g>
  );
}

export function ConstructionSite({ moving = false }: { moving?: boolean }) {
  const grid = useId();
  return (
    <svg
      className="construction-site"
      data-moving={moving}
      viewBox="0 0 440 364"
      fill="none"
      stroke="var(--ink)"
      strokeWidth="1.1"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id={grid} width="48" height="20" patternUnits="userSpaceOnUse" x="6" y="6">
          <path d="M0 10 24 0 48 10 24 20Z" strokeWidth=".7" />
        </pattern>
      </defs>
      <path d="M2 252 195 171 437 272 244 353Z" fill={`url(#${grid})`} opacity=".19" stroke="none" />
      <g opacity=".5" strokeWidth=".9">
        <path d="M54 129v155m144-97v159m96-191v150M21 242l218 91M152 335l208-87" strokeDasharray="4 4" />
        <path d="M28 257v-98m-6 0h23m-23 98h23m-21-94 8-8m-8 106 8-8M30 267l148 62m-121-67-26 10m165 53-26 9m-135-61 2-9m136 67 2-9m-94-38 2 9m45 10 2 9" />
        <path d="M14 101h16m-8-8v16m354 88h16m-8-8v16m-78 102h16m-8-8v16" />
      </g>
      <path d="M54 264 155 221 358 261 213 323 198 323Z" fill="var(--ink)" opacity=".12" stroke="none" />
      <TowerCrane />
      <Storey level={0} />
      <Storey level={1} />
      <Storey level={2} />
      {/* Temporary edge protection and projecting starter bars. */}
      <g stroke="var(--signal)" strokeWidth="1.6">
        <path d="M207 243v-15l78-33v15m-78 26 78-33m-39 24v-15" />
        <path d="M148 114v-13m4 14V99m92 56v-13m4 14v-14m44 33v-13m4 14v-17" />
      </g>
      <g className="site-trolley">
        <path className="site-cable" d="M124 59v66m4-66v66" />
        <path d="M117 55h18v5h-18Z" fill="var(--ink)" />
        <g className="site-lift">
          <path d="M79 155 126 128 175 195" />
          <path d="M121 122h10l-2 7h-6Z" fill="var(--signal)" />
          <path d="M49 143 203 207v9L49 152Z" fill="var(--signal)" />
          <path d="M49 143 55 140 209 204 203 207Z" fill="var(--flange)" />
          <path d="M203 207 209 204v9l-6 3Z" fill="var(--ink)" />
          <path d="M49 150 203 214" stroke="var(--flange)" strokeWidth="2" />
        </g>
      </g>
    </svg>
  );
}
