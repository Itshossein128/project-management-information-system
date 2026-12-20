'use client';

import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  RelationshipType,
  SchemaApp,
  SchemaRelationship,
  SchemaTable,
} from '@/types/database-schema';

interface SchemaErDiagramProps {
  apps: SchemaApp[];
  tables: SchemaTable[];
  relationships: SchemaRelationship[];
  selectedApp: string;
  onSelectApp: (appName: string) => void;
  onJumpToTable: (tableName: string) => void;
}

const NODE_WIDTH = 250;
const HEADER_HEIGHT = 34;
const ROW_HEIGHT = 21;
const MAX_VISIBLE_COLS = 9;
const FOOTER_HEIGHT = 22;
const COL_GAP = 72;
const ROW_GAP = 56;
const PAD_X = 48;
const PAD_Y = 48;

const REL_COLORS: Record<RelationshipType, string> = {
  FK: '#3b82f6',
  O2O: '#10b981',
  M2M: '#f59e0b',
};

interface PositionedNode {
  table: SchemaTable;
  x: number;
  y: number;
  w: number;
  h: number;
  visibleCols: SchemaTable['columns'];
  extraCount: number;
}

function pickKeyColumns(table: SchemaTable) {
  const priority = (c: SchemaTable['columns'][number]) => {
    if (c.pk) return 0;
    if (c.fk) return 1;
    if (c.unique) return 2;
    return 3;
  };
  const sorted = [...table.columns].sort((a, b) => priority(a) - priority(b));
  const visible = sorted.slice(0, MAX_VISIBLE_COLS);
  return {
    visible,
    extra: Math.max(0, sorted.length - visible.length),
  };
}

function shortSqlType(sqlType: string): string {
  return sqlType
    .replace('character varying', 'varchar')
    .replace('timestamp with time zone', 'timestamptz')
    .replace('timestamp without time zone', 'timestamp')
    .replace('double precision', 'float8');
}

export function SchemaErDiagram({
  apps,
  tables,
  relationships,
  selectedApp,
  onSelectApp,
  onJumpToTable,
}: SchemaErDiagramProps) {
  const [zoom, setZoom] = useState(1);
  const [activeTable, setActiveTable] = useState<string | null>(null);
  const [hoveredRel, setHoveredRel] = useState<SchemaRelationship | null>(null);
  const [hideAuthExternal, setHideAuthExternal] = useState(true);

  const appMeta = useMemo(
    () => apps.find((a) => a.name === selectedApp),
    [apps, selectedApp],
  );

  const appTables = useMemo(
    () => tables.filter((t) => t.app === selectedApp),
    [tables, selectedApp],
  );

  const appTableSet = useMemo(
    () => new Set(appTables.map((t) => t.name)),
    [appTables],
  );

  const intraRels = useMemo(
    () =>
      relationships.filter(
        (r) => appTableSet.has(r.sourceTable) && appTableSet.has(r.targetTable),
      ),
    [relationships, appTableSet],
  );

  const externalSummary = useMemo(() => {
    const outMap = new Map<string, number>();
    const inMap = new Map<string, number>();
    for (const r of relationships) {
      const srcIn = appTableSet.has(r.sourceTable);
      const dstIn = appTableSet.has(r.targetTable);
      if (srcIn && !dstIn) {
        if (hideAuthExternal && r.targetApp === 'authentication') continue;
        outMap.set(r.targetApp, (outMap.get(r.targetApp) ?? 0) + 1);
      } else if (!srcIn && dstIn) {
        if (hideAuthExternal && r.sourceApp === 'authentication') continue;
        inMap.set(r.sourceApp, (inMap.get(r.sourceApp) ?? 0) + 1);
      }
    }
    return {
      outgoing: [...outMap.entries()].sort((a, b) => b[1] - a[1]),
      incoming: [...inMap.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [relationships, appTableSet, hideAuthExternal]);

  const layout = useMemo(() => {
    const degree = new Map<string, number>();
    for (const t of appTables) degree.set(t.name, 0);
    for (const r of intraRels) {
      degree.set(r.sourceTable, (degree.get(r.sourceTable) ?? 0) + 1);
      degree.set(r.targetTable, (degree.get(r.targetTable) ?? 0) + 1);
    }
    const sorted = [...appTables].sort(
      (a, b) =>
        (degree.get(b.name) ?? 0) - (degree.get(a.name) ?? 0) ||
        a.name.localeCompare(b.name),
    );

    const colCount =
      sorted.length <= 2
        ? Math.max(1, sorted.length)
        : sorted.length <= 6
          ? 3
          : sorted.length <= 12
            ? 4
            : 5;

    const rows: SchemaTable[][] = [];
    for (let i = 0; i < sorted.length; i += colCount) {
      rows.push(sorted.slice(i, i + colCount));
    }

    const nodes: PositionedNode[] = [];
    const nodeMap = new Map<string, PositionedNode>();
    let curY = PAD_Y;
    let maxWidth = 0;

    for (const row of rows) {
      let rowHeight = 0;
      const rowNodes: PositionedNode[] = [];
      row.forEach((t, colIdx) => {
        const { visible, extra } = pickKeyColumns(t);
        const h =
          HEADER_HEIGHT +
          visible.length * ROW_HEIGHT +
          (extra > 0 ? FOOTER_HEIGHT : 8);
        const x = PAD_X + colIdx * (NODE_WIDTH + COL_GAP);
        const node: PositionedNode = {
          table: t,
          x,
          y: curY,
          w: NODE_WIDTH,
          h,
          visibleCols: visible,
          extraCount: extra,
        };
        rowNodes.push(node);
        if (h > rowHeight) rowHeight = h;
      });
      for (const n of rowNodes) {
        nodes.push(n);
        nodeMap.set(n.table.name, n);
        maxWidth = Math.max(maxWidth, n.x + n.w);
      }
      curY += rowHeight + ROW_GAP;
    }

    return {
      nodes,
      nodeMap,
      width: Math.max(640, maxWidth + PAD_X),
      height: Math.max(260, curY - ROW_GAP + PAD_Y),
    };
  }, [appTables, intraRels]);

  const edges = useMemo(() => {
    const pairCounts = new Map<string, number>();
    return intraRels.map((rel) => {
      const src = layout.nodeMap.get(rel.sourceTable);
      const dst = layout.nodeMap.get(rel.targetTable);
      if (!src || !dst) return null;

      const pairKey = [rel.sourceTable, rel.targetTable].sort().join('::');
      const pairIdx = pairCounts.get(pairKey) ?? 0;
      pairCounts.set(pairKey, pairIdx + 1);
      const offset = (pairIdx % 4) * 14 - 10;

      if (rel.sourceTable === rel.targetTable) {
        const sx = src.x + src.w;
        const sy = src.y + 18 + pairIdx * 10;
        const d = `M ${sx} ${sy} C ${sx + 48} ${sy - 26}, ${sx + 48} ${sy + 54}, ${sx} ${sy + 32}`;
        return { rel, d, mx: sx + 38, my: sy + 12, self: true };
      }

      const srcCx = src.x + src.w / 2;
      const dstCx = dst.x + dst.w / 2;
      const srcCy = src.y + src.h / 2;
      const dstCy = dst.y + dst.h / 2;

      const sameRow = Math.abs(src.y - dst.y) < 10;
      let d = '';
      let mx = 0;
      let my = 0;

      if (sameRow) {
        const goRight = dstCx > srcCx;
        const sx = goRight ? src.x + src.w : src.x;
        const dx = goRight ? dst.x : dst.x + dst.w;
        const sy = src.y + Math.min(src.h - 14, HEADER_HEIGHT + 24 + pairIdx * 12);
        const dy = dst.y + Math.min(dst.h - 14, HEADER_HEIGHT + 24 + pairIdx * 12);
        const dist = Math.abs(dx - sx);
        if (dist > COL_GAP + 10) {
          const arc = -30 - pairIdx * 14;
          d = `M ${sx} ${src.y} C ${sx} ${src.y + arc}, ${dx} ${dst.y + arc}, ${dx} ${dst.y}`;
          mx = (sx + dx) / 2;
          my = Math.min(src.y, dst.y) + arc;
        } else {
          const ctrl = Math.max(28, dist * 0.45);
          const c1x = goRight ? sx + ctrl : sx - ctrl;
          const c2x = goRight ? dx - ctrl : dx + ctrl;
          d = `M ${sx} ${sy} C ${c1x} ${sy}, ${c2x} ${dy}, ${dx} ${dy}`;
          mx = (sx + dx) / 2;
          my = (sy + dy) / 2;
        }
      } else {
        const goingDown = dstCy > srcCy;
        const sx = srcCx + offset;
        const dx = dstCx + offset;
        const sy = goingDown ? src.y + src.h : src.y;
        const dy = goingDown ? dst.y : dst.y + dst.h;
        const midY = (sy + dy) / 2;
        d = `M ${sx} ${sy} C ${sx} ${midY}, ${dx} ${midY}, ${dx} ${dy}`;
        mx = (sx + dx) / 2;
        my = midY;
      }

      return { rel, d, mx, my, self: false };
    }).filter((e): e is NonNullable<typeof e> => e !== null);
  }, [intraRels, layout.nodeMap]);

  const highlightedTables = useMemo(() => {
    if (!activeTable) return null;
    const set = new Set<string>([activeTable]);
    for (const r of intraRels) {
      if (r.sourceTable === activeTable) set.add(r.targetTable);
      if (r.targetTable === activeTable) set.add(r.sourceTable);
    }
    return set;
  }, [activeTable, intraRels]);

  const domainApps = useMemo(
    () => apps.filter((a) => a.category === 'domain'),
    [apps],
  );
  const systemApps = useMemo(
    () => apps.filter((a) => a.category === 'system'),
    [apps],
  );

  return (
    <div className="space-y-4">
      {/* App selector */}
      <div className="rounded-xl border border-fd-border bg-fd-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h4 className="m-0 text-sm font-semibold text-fd-foreground">
                {appMeta?.titleFa ?? selectedApp}
              </h4>
              <code
                dir="ltr"
                className="rounded bg-fd-muted px-1.5 py-0.5 text-xs font-mono text-fd-muted-foreground"
              >
                {selectedApp}
              </code>
            </div>
            {appMeta?.descriptionFa && (
              <p className="m-0 mt-1 text-xs text-fd-muted-foreground">
                {appMeta.descriptionFa}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="انتخاب اپ Django"
              value={selectedApp}
              onChange={(e) => {
                onSelectApp(e.target.value);
                setActiveTable(null);
                setHoveredRel(null);
              }}
              className="rounded-lg border border-fd-border bg-fd-background px-3 py-1.5 text-xs font-medium text-fd-foreground"
            >
              <optgroup label="اپ‌های دامنه کسب‌وکار">
                {domainApps.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.titleFa} ({a.name}) — {a.tableCount} جدول
                  </option>
                ))}
              </optgroup>
              <optgroup label="اپ‌های سیستمی و فریم‌ورک">
                {systemApps.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.titleFa} ({a.name}) — {a.tableCount} جدول
                  </option>
                ))}
              </optgroup>
            </select>

            <div className="inline-flex items-center rounded-lg border border-fd-border bg-fd-background p-0.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
                className="rounded p-1 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground"
                title="کوچک‌نمایی"
              >
                <ZoomOut className="size-3.5" />
              </button>
              <span className="px-2 text-[11px] font-mono text-fd-foreground" dir="ltr">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
                className="rounded p-1 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground"
                title="بزرگ‌نمایی"
              >
                <ZoomIn className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setActiveTable(null);
                }}
                className="rounded p-1 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground"
                title="بازنشانی"
              >
                <RotateCcw className="size-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Quick popular domain pills */}
        <div className="flex flex-wrap gap-1.5">
          {[
            'procurement',
            'projects',
            'schedule',
            'field_reports',
            'sub_reports',
            'contracts',
            'cost_control',
            'cash_flow',
            'risk',
            'workflow',
            'master_data',
            'documents',
          ]
            .filter((name) => apps.some((a) => a.name === name))
            .map((name) => {
              const a = apps.find((item) => item.name === name)!;
              const active = selectedApp === name;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    onSelectApp(name);
                    setActiveTable(null);
                    setHoveredRel(null);
                  }}
                  className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                    active
                      ? 'border-fd-primary bg-fd-primary text-fd-primary-foreground'
                      : 'border-fd-border bg-fd-background text-fd-muted-foreground hover:border-fd-primary/50 hover:text-fd-foreground'
                  }`}
                >
                  <span className="font-medium">{a.titleFa}</span>
                  <span className="ms-1 opacity-75">({a.tableCount})</span>
                </button>
              );
            })}
        </div>

        {/* Legend & active status */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-fd-border pt-2.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-3 text-fd-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded bg-blue-500" />
              FK ({intraRels.filter((r) => r.type === 'FK').length})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded bg-emerald-500" />
              O2O ({intraRels.filter((r) => r.type === 'O2O').length})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded bg-amber-500" />
              M2M ({intraRels.filter((r) => r.type === 'M2M').length})
            </span>
            <span className="text-fd-border">|</span>
            <span>{appTables.length} جدول · {intraRels.length} رابطه درون‌دامنه</span>
          </div>

          {hoveredRel ? (
            <div
              dir="ltr"
              className="rounded bg-fd-muted px-2 py-0.5 font-mono text-[11px] text-fd-foreground"
            >
              {hoveredRel.sourceTable}.{hoveredRel.sourceColumn} →{' '}
              {hoveredRel.targetTable}.{hoveredRel.targetColumn} ({hoveredRel.type} ·{' '}
              {hoveredRel.onDelete})
            </div>
          ) : activeTable ? (
            <div className="flex items-center gap-2">
              <span className="text-fd-muted-foreground">جدول انتخاب‌شده:</span>
              <code dir="ltr" className="rounded bg-fd-muted px-1.5 py-0.5 font-mono text-[11px]">
                {activeTable}
              </code>
              <button
                type="button"
                onClick={() => onJumpToTable(activeTable)}
                className="inline-flex items-center gap-1 rounded-md bg-fd-primary px-2 py-0.5 text-[11px] font-medium text-fd-primary-foreground hover:opacity-90"
              >
                مشاهده ستون‌ها
                <ExternalLink className="size-3" />
              </button>
            </div>
          ) : (
            <span className="text-fd-muted-foreground">
              روی هر جدول کلیک کنید تا روابط آن برجسته شود.
            </span>
          )}
        </div>
      </div>

      {/* SVG Canvas */}
      <div
        dir="ltr"
        className="overflow-auto rounded-xl border border-fd-border bg-fd-muted/20 p-2"
        style={{ maxHeight: '640px' }}
      >
        <svg
          width={Math.round(layout.width * zoom)}
          height={Math.round(layout.height * zoom)}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="block select-none"
        >
          <defs>
            {(['FK', 'O2O', 'M2M'] as RelationshipType[]).map((type) => (
              <marker
                key={type}
                id={`er-arrow-${type}`}
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" fill={REL_COLORS[type]} />
              </marker>
            ))}
          </defs>

          {/* Subtle dot grid */}
          <pattern
            id="er-grid-dots"
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="1" cy="1" r="0.8" fill="currentColor" className="text-fd-border/70" />
          </pattern>
          <rect width={layout.width} height={layout.height} fill="url(#er-grid-dots)" />

          {/* Edges */}
          <g>
            {edges.map(({ rel, d, mx, my }) => {
              const isConnected =
                !activeTable ||
                rel.sourceTable === activeTable ||
                rel.targetTable === activeTable;
              const isHovered = hoveredRel?.id === rel.id;
              const stroke = REL_COLORS[rel.type];
              return (
                <g
                  key={rel.id}
                  onMouseEnter={() => setHoveredRel(rel)}
                  onMouseLeave={() => setHoveredRel(null)}
                  className="cursor-pointer"
                  opacity={isHovered ? 1 : isConnected ? 0.78 : 0.14}
                >
                  <path d={d} fill="none" stroke="transparent" strokeWidth={12} />
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={isHovered ? 2.6 : 1.5}
                    strokeDasharray={rel.type === 'M2M' ? '4 3' : undefined}
                    markerEnd={`url(#er-arrow-${rel.type})`}
                  />
                  {isHovered && (
                    <g transform={`translate(${mx}, ${my - 8})`}>
                      <rect
                        x={-24}
                        y={-9}
                        width={48}
                        height={16}
                        rx={4}
                        fill={stroke}
                      />
                      <text
                        x={0}
                        y={2}
                        textAnchor="middle"
                        fill="#fff"
                        fontSize={9}
                        fontWeight={700}
                        fontFamily="ui-monospace, monospace"
                      >
                        {rel.type}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>

          {/* Table Nodes */}
          <g>
            {layout.nodes.map((node) => {
              const isActive = activeTable === node.table.name;
              const isDimmed =
                highlightedTables !== null && !highlightedTables.has(node.table.name);
              return (
                <g
                  key={node.table.name}
                  transform={`translate(${node.x}, ${node.y})`}
                  opacity={isDimmed ? 0.25 : 1}
                  onClick={() =>
                    setActiveTable((prev) =>
                      prev === node.table.name ? null : node.table.name,
                    )
                  }
                  onDoubleClick={() => onJumpToTable(node.table.name)}
                  className="cursor-pointer transition-opacity"
                >
                  {/* Card background */}
                  <rect
                    width={node.w}
                    height={node.h}
                    rx={8}
                    className="fill-fd-card stroke-fd-border"
                    strokeWidth={isActive ? 2.2 : 1}
                    style={
                      isActive ? { stroke: 'var(--color-fd-primary, #2563eb)' } : undefined
                    }
                  />
                  {/* Header */}
                  <rect
                    width={node.w}
                    height={HEADER_HEIGHT}
                    rx={8}
                    className={
                      node.table.isM2MThrough
                        ? 'fill-amber-500/15'
                        : isActive
                          ? 'fill-fd-primary/15'
                          : 'fill-fd-muted/70'
                    }
                  />
                  <rect
                    y={HEADER_HEIGHT - 8}
                    width={node.w}
                    height={8}
                    className={
                      node.table.isM2MThrough
                        ? 'fill-amber-500/15'
                        : isActive
                          ? 'fill-fd-primary/15'
                          : 'fill-fd-muted/70'
                    }
                  />
                  <line
                    x1={0}
                    y1={HEADER_HEIGHT}
                    x2={node.w}
                    y2={HEADER_HEIGHT}
                    className="stroke-fd-border"
                    strokeWidth={1}
                  />
                  <text
                    x={10}
                    y={21}
                    fontSize={11}
                    fontWeight={700}
                    fontFamily="ui-monospace, monospace"
                    className="fill-fd-foreground"
                  >
                    {node.table.name.length > 29
                      ? `${node.table.name.slice(0, 27)}…`
                      : node.table.name}
                  </text>

                  {/* Columns */}
                  {node.visibleCols.map((col, idx) => {
                    const cy = HEADER_HEIGHT + idx * ROW_HEIGHT;
                    const badge = col.pk
                      ? { label: 'PK', color: '#d97706' }
                      : col.relType === 'O2O'
                        ? { label: 'O2O', color: '#059669' }
                        : col.relType === 'M2M'
                          ? { label: 'M2M', color: '#d97706' }
                          : col.fk
                            ? { label: 'FK', color: '#2563eb' }
                            : null;
                    return (
                      <g key={col.name} transform={`translate(0, ${cy})`}>
                        {badge ? (
                          <text
                            x={10}
                            y={14}
                            fontSize={8.5}
                            fontWeight={700}
                            fontFamily="ui-monospace, monospace"
                            fill={badge.color}
                          >
                            {badge.label}
                          </text>
                        ) : (
                          <circle
                            cx={14}
                            cy={11}
                            r={1.8}
                            className="fill-fd-muted-foreground/50"
                          />
                        )}
                        <text
                          x={badge ? 33 : 24}
                          y={14}
                          fontSize={10}
                          fontFamily="ui-monospace, monospace"
                          className="fill-fd-foreground"
                        >
                          {col.name.length > 20 ? `${col.name.slice(0, 18)}…` : col.name}
                        </text>
                        <text
                          x={node.w - 8}
                          y={14}
                          textAnchor="end"
                          fontSize={9}
                          fontFamily="ui-monospace, monospace"
                          className="fill-fd-muted-foreground"
                        >
                          {shortSqlType(col.sqlType).slice(0, 12)}
                        </text>
                      </g>
                    );
                  })}

                  {node.extraCount > 0 && (
                    <text
                      x={node.w / 2}
                      y={HEADER_HEIGHT + node.visibleCols.length * ROW_HEIGHT + 15}
                      textAnchor="middle"
                      fontSize={9.5}
                      className="fill-fd-muted-foreground"
                    >
                      + {node.extraCount} more columns
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Cross-app connections panel */}
      <div className="rounded-xl border border-fd-border bg-fd-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 text-xs font-semibold text-fd-foreground">
            ارتباطات بین‌دامنه (کلیک کنید تا به نمودار همان اپ بروید)
          </h4>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-fd-muted-foreground">
            <input
              type="checkbox"
              checked={hideAuthExternal}
              onChange={(e) => setHideAuthExternal(e.target.checked)}
              className="rounded border-fd-border"
            />
            مخفی کردن پیوندهای <code dir="ltr">authentication</code>
          </label>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1 text-[11px] font-medium text-fd-muted-foreground">
              <ArrowLeft className="size-3.5 text-blue-500" />
              ارجاع خروجی (این اپ به دیگران)
            </div>
            {externalSummary.outgoing.length === 0 ? (
              <p className="m-0 text-xs text-fd-muted-foreground">موردی وجود ندارد.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {externalSummary.outgoing.map(([target, count]) => (
                  <button
                    key={target}
                    type="button"
                    onClick={() => {
                      onSelectApp(target);
                      setActiveTable(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-fd-border bg-fd-background px-2 py-1 text-[11px] hover:border-blue-500/60"
                  >
                    <code dir="ltr" className="font-mono text-fd-foreground">
                      {target}
                    </code>
                    <span className="rounded bg-blue-500/15 px-1 font-mono text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                      {count}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1 text-[11px] font-medium text-fd-muted-foreground">
              <ArrowRight className="size-3.5 text-emerald-500" />
              ارجاع ورودی (دیگران به این اپ)
            </div>
            {externalSummary.incoming.length === 0 ? (
              <p className="m-0 text-xs text-fd-muted-foreground">موردی وجود ندارد.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {externalSummary.incoming.map(([source, count]) => (
                  <button
                    key={source}
                    type="button"
                    onClick={() => {
                      onSelectApp(source);
                      setActiveTable(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-fd-border bg-fd-background px-2 py-1 text-[11px] hover:border-emerald-500/60"
                  >
                    <code dir="ltr" className="font-mono text-fd-foreground">
                      {source}
                    </code>
                    <span className="rounded bg-emerald-500/15 px-1 font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      {count}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
