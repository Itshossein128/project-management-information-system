'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  Database,
  GitFork,
  KeyRound,
  Layers,
  Link2,
  Network,
  Search,
  Table2,
  X,
} from 'lucide-react';
import type {
  DatabaseSchema,
  RelationshipType,
  SchemaCategory,
  SchemaRelationship,
  SchemaTable,
} from '@/types/database-schema';
import { SchemaErDiagram } from './schema-er-diagram';

type ActiveTab = 'tables' | 'relationships' | 'erd';

interface DatabaseSchemaExplorerProps {
  data: DatabaseSchema;
}

const REL_TYPE_STYLES: Record<RelationshipType, string> = {
  FK: 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/30',
  O2O: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  M2M: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
};

const ON_DELETE_STYLES: Record<string, string> = {
  CASCADE: 'text-rose-600 dark:text-rose-400',
  RESTRICT: 'text-amber-600 dark:text-amber-400',
  'SET NULL': 'text-sky-600 dark:text-sky-400',
  'NO ACTION': 'text-fd-muted-foreground',
  'SET DEFAULT': 'text-violet-600 dark:text-violet-400',
};

export function DatabaseSchemaExplorer({ data }: DatabaseSchemaExplorerProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('tables');

  // Tables tab state
  const [tableQuery, setTableQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | SchemaCategory>('all');
  const [appFilter, setAppFilter] = useState<string>('all');
  const [onlyM2M, setOnlyM2M] = useState(false);
  const [expandedTables, setExpandedTables] = useState<Set<string>>(
    () => new Set(['procurement_requisitions']),
  );
  const [collapsedApps, setCollapsedApps] = useState<Set<string>>(() => new Set());
  const [highlightedTable, setHighlightedTable] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  // Relationships tab state
  const [relQuery, setRelQuery] = useState('');
  const [relTypeFilter, setRelTypeFilter] = useState<'all' | RelationshipType>('all');
  const [relScope, setRelScope] = useState<'all' | 'intra' | 'cross'>('all');
  const [relSrcApp, setRelSrcApp] = useState<string>('all');
  const [relDstApp, setRelDstApp] = useState<string>('all');
  const [relOnDelete, setRelOnDelete] = useState<string>('all');
  const [hideAuthHub, setHideAuthHub] = useState(false);
  const [relLimit, setRelLimit] = useState(60);

  // ER diagram tab state
  const [erdApp, setErdApp] = useState<string>('procurement');

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const appsByName = useMemo(
    () => new Map(data.apps.map((a) => [a.name, a])),
    [data.apps],
  );

  const tablesByName = useMemo(
    () => new Map(data.tables.map((t) => [t.name, t])),
    [data.tables],
  );

  const outgoingByTable = useMemo(() => {
    const map = new Map<string, SchemaRelationship[]>();
    for (const r of data.relationships) {
      const list = map.get(r.sourceTable) ?? [];
      list.push(r);
      map.set(r.sourceTable, list);
    }
    return map;
  }, [data.relationships]);

  const incomingByTable = useMemo(() => {
    const map = new Map<string, SchemaRelationship[]>();
    for (const r of data.relationships) {
      const list = map.get(r.targetTable) ?? [];
      list.push(r);
      map.set(r.targetTable, list);
    }
    return map;
  }, [data.relationships]);

  const onDeleteOptions = useMemo(
    () => [...new Set(data.relationships.map((r) => r.onDelete))].sort(),
    [data.relationships],
  );

  const jumpToTable = (tableName: string) => {
    const target = tablesByName.get(tableName);
    if (!target) return;
    setActiveTab('tables');
    setCategoryFilter('all');
    setAppFilter('all');
    setOnlyM2M(false);
    setTableQuery('');
    setCollapsedApps((prev) => {
      if (!prev.has(target.app)) return prev;
      const next = new Set(prev);
      next.delete(target.app);
      return next;
    });
    setExpandedTables((prev) => {
      const next = new Set(prev);
      next.add(tableName);
      return next;
    });
    setHighlightedTable(tableName);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedTable(null), 2400);

    window.setTimeout(() => {
      const el = document.getElementById(`db-table-${tableName}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const filteredTables = useMemo(() => {
    const q = tableQuery.trim().toLowerCase();
    return data.tables.filter((t) => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (appFilter !== 'all' && t.app !== appFilter) return false;
      if (onlyM2M && !t.isM2MThrough) return false;
      if (!q) return true;
      if (t.name.toLowerCase().includes(q)) return true;
      if (t.model.toLowerCase().includes(q)) return true;
      if (t.app.toLowerCase().includes(q)) return true;
      const appTitle = appsByName.get(t.app)?.titleFa.toLowerCase() ?? '';
      if (appTitle.includes(q)) return true;
      if (t.description?.toLowerCase().includes(q)) return true;
      return t.columns.some((c) => c.name.toLowerCase().includes(q));
    });
  }, [data.tables, tableQuery, categoryFilter, appFilter, onlyM2M, appsByName]);

  const groupedTables = useMemo(() => {
    const map = new Map<string, SchemaTable[]>();
    for (const t of filteredTables) {
      const list = map.get(t.app) ?? [];
      list.push(t);
      map.set(t.app, list);
    }
    return data.apps
      .filter((a) => map.has(a.name))
      .map((app) => ({
        app,
        tables: map.get(app.name)!,
      }));
  }, [filteredTables, data.apps]);

  const filteredRelationships = useMemo(() => {
    const q = relQuery.trim().toLowerCase();
    return data.relationships.filter((r) => {
      if (hideAuthHub && r.targetApp === 'authentication') return false;
      if (relTypeFilter !== 'all' && r.type !== relTypeFilter) return false;
      if (relScope === 'intra' && r.sourceApp !== r.targetApp) return false;
      if (relScope === 'cross' && r.sourceApp === r.targetApp) return false;
      if (relSrcApp !== 'all' && r.sourceApp !== relSrcApp) return false;
      if (relDstApp !== 'all' && r.targetApp !== relDstApp) return false;
      if (relOnDelete !== 'all' && r.onDelete !== relOnDelete) return false;
      if (!q) return true;
      return (
        r.sourceTable.toLowerCase().includes(q) ||
        r.sourceColumn.toLowerCase().includes(q) ||
        r.targetTable.toLowerCase().includes(q) ||
        r.targetColumn.toLowerCase().includes(q) ||
        r.sourceApp.toLowerCase().includes(q) ||
        r.targetApp.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        (r.relatedName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [
    data.relationships,
    relQuery,
    relTypeFilter,
    relScope,
    relSrcApp,
    relDstApp,
    relOnDelete,
    hideAuthHub,
  ]);

  const visibleAppEdges = useMemo(
    () =>
      data.appEdges
        .filter((e) => !hideAuthHub || e.targetApp !== 'authentication')
        .slice(0, 18),
    [data.appEdges, hideAuthHub],
  );

  const toggleTable = (tableName: string) => {
    setExpandedTables((prev) => {
      const next = new Set(prev);
      if (next.has(tableName)) next.delete(tableName);
      else next.add(tableName);
      return next;
    });
  };

  const toggleAppCollapse = (appName: string) => {
    setCollapsedApps((prev) => {
      const next = new Set(prev);
      if (next.has(appName)) next.delete(appName);
      else next.add(appName);
      return next;
    });
  };

  const expandAllVisible = () => {
    setCollapsedApps(new Set());
    setExpandedTables(new Set(filteredTables.map((t) => t.name)));
  };

  const collapseAllVisible = () => {
    setExpandedTables(new Set());
  };

  const { summary } = data;
  const generatedDate = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(summary.generatedAt));
    } catch {
      return summary.generatedAt;
    }
  }, [summary.generatedAt]);

  return (
    <div className="not-prose my-6 space-y-5 text-fd-foreground">
      {/* KPI Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard
          icon={<Table2 className="size-4 text-blue-500" />}
          label="کل جداول"
          value={summary.totalTables}
          sub={`${summary.domainTables} دامنه · ${summary.systemTables} سیستمی`}
        />
        <KpiCard
          icon={<Layers className="size-4 text-indigo-500" />}
          label="اپ / دامنه"
          value={summary.totalApps}
          sub={`${summary.domainApps} دامنه · ${summary.systemApps} سیستمی`}
        />
        <KpiCard
          icon={<Database className="size-4 text-cyan-500" />}
          label="کل ستون‌ها"
          value={summary.totalColumns}
          sub={`${summary.m2mTables} جدول واسط M2M`}
        />
        <KpiCard
          icon={<Link2 className="size-4 text-emerald-500" />}
          label="کل روابط"
          value={summary.totalRelationships}
          sub={`${summary.fkCount} FK · ${summary.o2oCount} O2O · ${summary.m2mRelCount} M2M`}
        />
        <KpiCard
          icon={<KeyRound className="size-4 text-amber-500" />}
          label="ایندکس‌ها"
          value={summary.totalIndexes}
          sub={`${summary.totalUniqueConstraints} محدودیت Unique`}
        />
        <KpiCard
          icon={<GitFork className="size-4 text-rose-500" />}
          label="روابط بین‌دامنه"
          value={summary.crossAppRelationships}
          sub={`${summary.totalCheckConstraints} Check Constraint`}
        />
      </div>

      {/* Meta strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-fd-border bg-fd-muted/40 px-3.5 py-2 text-[11px] text-fd-muted-foreground">
        <span>
          استخراج‌شده از کاتالوگ زنده PostgreSQL{' '}
          <code dir="ltr" className="font-mono text-fd-foreground">
            {summary.postgresVersion.split(' ')[0]}
          </code>{' '}
          و متادیتای مدل‌های Django
        </span>
        <span>آخرین تولید: {generatedDate}</span>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-fd-border pb-2">
        <TabButton
          active={activeTab === 'tables'}
          onClick={() => setActiveTab('tables')}
          icon={<Table2 className="size-4" />}
          label="جداول و ستون‌ها"
          count={filteredTables.length}
        />
        <TabButton
          active={activeTab === 'relationships'}
          onClick={() => setActiveTab('relationships')}
          icon={<Link2 className="size-4" />}
          label="همه روابط و وابستگی‌ها"
          count={filteredRelationships.length}
        />
        <TabButton
          active={activeTab === 'erd'}
          onClick={() => setActiveTab('erd')}
          icon={<Network className="size-4" />}
          label="نمودار ER دامنه‌ها"
          count={data.apps.length}
        />
      </div>

      {/* TAB 1: Tables & Columns */}
      {activeTab === 'tables' && (
        <div className="space-y-4">
          {/* Controls */}
          <div className="rounded-xl border border-fd-border bg-fd-card p-3.5 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[240px] flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-fd-muted-foreground" />
                <input
                  type="text"
                  value={tableQuery}
                  onChange={(e) => setTableQuery(e.target.value)}
                  placeholder="جست‌وجوی نام جدول، مدل Django، ستون یا توضیح..."
                  className="w-full rounded-lg border border-fd-border bg-fd-background py-2 pe-8 ps-9 text-xs text-fd-foreground placeholder:text-fd-muted-foreground focus:border-fd-primary focus:outline-none"
                />
                {tableQuery && (
                  <button
                    type="button"
                    onClick={() => setTableQuery('')}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-fd-muted-foreground hover:text-fd-foreground"
                    aria-label="پاک کردن جست‌وجو"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              <select
                aria-label="فیلتر دسته"
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as 'all' | SchemaCategory)
                }
                className="rounded-lg border border-fd-border bg-fd-background px-2.5 py-2 text-xs text-fd-foreground"
              >
                <option value="all">همه دسته‌ها ({summary.totalTables})</option>
                <option value="domain">دامنه کسب‌وکار ({summary.domainTables})</option>
                <option value="system">سیستمی / فریم‌ورک ({summary.systemTables})</option>
              </select>

              <select
                aria-label="فیلتر اپ"
                value={appFilter}
                onChange={(e) => setAppFilter(e.target.value)}
                className="rounded-lg border border-fd-border bg-fd-background px-2.5 py-2 text-xs text-fd-foreground"
              >
                <option value="all">همه اپ‌ها ({data.apps.length})</option>
                {data.apps.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.titleFa} ({a.name}) — {a.tableCount}
                  </option>
                ))}
              </select>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-fd-border bg-fd-background px-2.5 py-2 text-xs text-fd-muted-foreground">
                <input
                  type="checkbox"
                  checked={onlyM2M}
                  onChange={(e) => setOnlyM2M(e.target.checked)}
                />
                فقط واسط M2M
              </label>

              <div className="flex items-center gap-1.5 ms-auto">
                <button
                  type="button"
                  onClick={expandAllVisible}
                  className="rounded-lg border border-fd-border bg-fd-background px-2.5 py-1.5 text-[11px] font-medium hover:bg-fd-accent"
                >
                  باز کردن همه
                </button>
                <button
                  type="button"
                  onClick={collapseAllVisible}
                  className="rounded-lg border border-fd-border bg-fd-background px-2.5 py-1.5 text-[11px] font-medium hover:bg-fd-accent"
                >
                  بستن همه
                </button>
              </div>
            </div>

            {/* App chips */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setAppFilter('all')}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                  appFilter === 'all'
                    ? 'border-fd-primary bg-fd-primary text-fd-primary-foreground'
                    : 'border-fd-border bg-fd-background text-fd-muted-foreground hover:text-fd-foreground'
                }`}
              >
                همه ({summary.totalTables})
              </button>
              {data.apps.map((a) => (
                <button
                  key={a.name}
                  type="button"
                  onClick={() => setAppFilter(appFilter === a.name ? 'all' : a.name)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                    appFilter === a.name
                      ? 'border-fd-primary bg-fd-primary text-fd-primary-foreground'
                      : a.category === 'system'
                        ? 'border-dashed border-fd-border bg-fd-background text-fd-muted-foreground hover:text-fd-foreground'
                        : 'border-fd-border bg-fd-background text-fd-muted-foreground hover:border-fd-primary/40 hover:text-fd-foreground'
                  }`}
                >
                  <span>{a.titleFa}</span>
                  <span className="ms-1 opacity-70">{a.tableCount}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Grouped tables */}
          {groupedTables.length === 0 ? (
            <div className="rounded-xl border border-dashed border-fd-border p-10 text-center text-sm text-fd-muted-foreground">
              هیچ جدولی با فیلتر فعلی پیدا نشد.
            </div>
          ) : (
            <div className="space-y-4">
              {groupedTables.map(({ app, tables }) => {
                const isCollapsed = collapsedApps.has(app.name);
                return (
                  <section
                    key={app.name}
                    className="overflow-hidden rounded-xl border border-fd-border bg-fd-card"
                  >
                    {/* App Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fd-border bg-fd-muted/40 px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleAppCollapse(app.name)}
                        className="flex flex-wrap items-center gap-2 text-start"
                      >
                        {isCollapsed ? (
                          <ChevronLeft className="size-4 text-fd-muted-foreground" />
                        ) : (
                          <ChevronDown className="size-4 text-fd-muted-foreground" />
                        )}
                        <span className="text-sm font-semibold text-fd-foreground">
                          {app.titleFa}
                        </span>
                        <code
                          dir="ltr"
                          className="rounded bg-fd-background px-1.5 py-0.5 font-mono text-[11px] text-fd-muted-foreground border border-fd-border"
                        >
                          {app.name}
                        </code>
                        {app.category === 'system' && (
                          <span className="rounded bg-zinc-500/15 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:text-zinc-300">
                            سیستمی
                          </span>
                        )}
                        {app.descriptionFa && (
                          <span className="hidden text-xs text-fd-muted-foreground md:inline">
                            — {app.descriptionFa}
                          </span>
                        )}
                      </button>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-fd-muted-foreground">
                        <span>{tables.length} جدول</span>
                        <span className="text-fd-border">·</span>
                        <span>{app.outgoingCount} خروجی</span>
                        <span className="text-fd-border">·</span>
                        <span>{app.incomingCount} ورودی</span>
                        <button
                          type="button"
                          onClick={() => {
                            setErdApp(app.name);
                            setActiveTab('erd');
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-fd-border bg-fd-background px-2 py-0.5 text-[11px] font-medium text-fd-foreground hover:border-fd-primary/60 hover:text-fd-primary"
                        >
                          <Network className="size-3" />
                          نمودار ER
                        </button>
                      </div>
                    </div>

                    {/* App Tables */}
                    {!isCollapsed && (
                      <div className="divide-y divide-fd-border">
                        {tables.map((table) => (
                          <TableRowCard
                            key={table.name}
                            table={table}
                            isExpanded={expandedTables.has(table.name)}
                            isHighlighted={highlightedTable === table.name}
                            outgoing={outgoingByTable.get(table.name) ?? []}
                            incoming={incomingByTable.get(table.name) ?? []}
                            onToggle={() => toggleTable(table.name)}
                            onJumpToTable={jumpToTable}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Relationships & Cross-App Matrix */}
      {activeTab === 'relationships' && (
        <div className="space-y-4">
          {/* Top Cross-App Connections */}
          <div className="rounded-xl border border-fd-border bg-fd-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="m-0 text-sm font-semibold text-fd-foreground">
                  پرتکرارترین وابستگی‌های بین‌دامنه (Cross-App Foreign Keys)
                </h4>
                <p className="m-0 mt-0.5 text-xs text-fd-muted-foreground">
                  روی هر پیوند کلیک کنید تا جدول روابط زیر دقیقاً روی همان دو اپ فیلتر شود.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-fd-muted-foreground">
                <input
                  type="checkbox"
                  checked={hideAuthHub}
                  onChange={(e) => {
                    setHideAuthHub(e.target.checked);
                    setRelLimit(60);
                  }}
                />
                مخفی کردن ارجاع‌های پرتکرار به <code dir="ltr">authentication</code>
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {visibleAppEdges.map((edge) => {
                const active =
                  relSrcApp === edge.sourceApp && relDstApp === edge.targetApp;
                return (
                  <button
                    key={`${edge.sourceApp}->${edge.targetApp}`}
                    type="button"
                    onClick={() => {
                      if (active) {
                        setRelSrcApp('all');
                        setRelDstApp('all');
                      } else {
                        setRelSrcApp(edge.sourceApp);
                        setRelDstApp(edge.targetApp);
                        setRelScope('cross');
                      }
                      setRelLimit(100);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] transition-colors ${
                      active
                        ? 'border-fd-primary bg-fd-primary/12 text-fd-primary'
                        : 'border-fd-border bg-fd-background text-fd-foreground hover:border-fd-primary/50'
                    }`}
                  >
                    <code dir="ltr" className="font-mono">
                      {edge.sourceApp} → {edge.targetApp}
                    </code>
                    <span className="rounded bg-fd-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                      {edge.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Relationship Filters */}
          <div className="rounded-xl border border-fd-border bg-fd-card p-3.5">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-fd-muted-foreground" />
                <input
                  type="text"
                  value={relQuery}
                  onChange={(e) => {
                    setRelQuery(e.target.value);
                    setRelLimit(60);
                  }}
                  placeholder="جست‌وجوی جدول، ستون یا نام constraint..."
                  className="w-full rounded-lg border border-fd-border bg-fd-background py-2 pe-8 ps-9 text-xs text-fd-foreground focus:border-fd-primary focus:outline-none"
                />
                {relQuery && (
                  <button
                    type="button"
                    onClick={() => setRelQuery('')}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-fd-muted-foreground hover:text-fd-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              <select
                aria-label="اپ مبدأ"
                value={relSrcApp}
                onChange={(e) => setRelSrcApp(e.target.value)}
                className="rounded-lg border border-fd-border bg-fd-background px-2.5 py-2 text-xs text-fd-foreground"
              >
                <option value="all">مبدأ: همه اپ‌ها</option>
                {data.apps.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.name} ({a.titleFa})
                  </option>
                ))}
              </select>

              <select
                aria-label="اپ مقصد"
                value={relDstApp}
                onChange={(e) => setRelDstApp(e.target.value)}
                className="rounded-lg border border-fd-border bg-fd-background px-2.5 py-2 text-xs text-fd-foreground"
              >
                <option value="all">مقصد: همه اپ‌ها</option>
                {data.apps.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.name} ({a.titleFa})
                  </option>
                ))}
              </select>

              <select
                aria-label="نوع رابطه"
                value={relTypeFilter}
                onChange={(e) =>
                  setRelTypeFilter(e.target.value as 'all' | RelationshipType)
                }
                className="rounded-lg border border-fd-border bg-fd-background px-2.5 py-2 text-xs text-fd-foreground"
              >
                <option value="all">نوع: همه</option>
                <option value="FK">FK ({summary.fkCount})</option>
                <option value="O2O">O2O ({summary.o2oCount})</option>
                <option value="M2M">M2M ({summary.m2mRelCount})</option>
              </select>

              <div className="flex gap-2">
                <select
                  aria-label="دامنه رابطه"
                  value={relScope}
                  onChange={(e) =>
                    setRelScope(e.target.value as 'all' | 'intra' | 'cross')
                  }
                  className="w-1/2 rounded-lg border border-fd-border bg-fd-background px-2 py-2 text-xs text-fd-foreground"
                >
                  <option value="all">همه</option>
                  <option value="intra">درون‌دامنه</option>
                  <option value="cross">بین‌دامنه</option>
                </select>
                <select
                  aria-label="ON DELETE"
                  value={relOnDelete}
                  onChange={(e) => setRelOnDelete(e.target.value)}
                  className="w-1/2 rounded-lg border border-fd-border bg-fd-background px-2 py-2 text-xs text-fd-foreground"
                >
                  <option value="all">ON DELETE</option>
                  {onDeleteOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(relQuery ||
              relTypeFilter !== 'all' ||
              relScope !== 'all' ||
              relSrcApp !== 'all' ||
              relDstApp !== 'all' ||
              relOnDelete !== 'all' ||
              hideAuthHub) && (
              <div className="mt-2.5 flex items-center justify-between border-t border-fd-border pt-2 text-[11px] text-fd-muted-foreground">
                <span>{filteredRelationships.length} رابطه مطابقت دارد</span>
                <button
                  type="button"
                  onClick={() => {
                    setRelQuery('');
                    setRelTypeFilter('all');
                    setRelScope('all');
                    setRelSrcApp('all');
                    setRelDstApp('all');
                    setRelOnDelete('all');
                    setHideAuthHub(false);
                    setRelLimit(60);
                  }}
                  className="font-medium text-fd-primary hover:underline"
                >
                  پاک کردن فیلترها
                </button>
              </div>
            )}
          </div>

          {/* Relationships Table */}
          <div className="overflow-hidden rounded-xl border border-fd-border bg-fd-card">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-fd-border bg-fd-muted/50 text-fd-muted-foreground">
                    <th className="px-3 py-2.5 text-start font-medium">نوع</th>
                    <th className="px-3 py-2.5 text-start font-medium">مبدأ (جدول.ستون)</th>
                    <th className="px-3 py-2.5 text-start font-medium">مقصد (جدول.ستون)</th>
                    <th className="px-3 py-2.5 text-start font-medium">ON DELETE</th>
                    <th className="px-3 py-2.5 text-start font-medium">related_name</th>
                    <th className="px-3 py-2.5 text-start font-medium">دامنه</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-fd-border">
                  {filteredRelationships.slice(0, relLimit).map((r) => {
                    const isCross = r.sourceApp !== r.targetApp;
                    return (
                      <tr key={r.id} className="hover:bg-fd-muted/30">
                        <td className="whitespace-nowrap px-3 py-2">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${REL_TYPE_STYLES[r.type]}`}
                          >
                            {r.type}
                          </span>
                        </td>
                        <td className="px-3 py-2" dir="ltr">
                          <button
                            type="button"
                            onClick={() => jumpToTable(r.sourceTable)}
                            className="font-mono text-[11px] font-medium text-fd-foreground hover:text-fd-primary hover:underline"
                          >
                            {r.sourceTable}
                          </button>
                          <span className="font-mono text-[11px] text-fd-muted-foreground">
                            .{r.sourceColumn}
                          </span>
                        </td>
                        <td className="px-3 py-2" dir="ltr">
                          <button
                            type="button"
                            onClick={() => jumpToTable(r.targetTable)}
                            className="font-mono text-[11px] font-medium text-fd-foreground hover:text-fd-primary hover:underline"
                          >
                            {r.targetTable}
                          </button>
                          <span className="font-mono text-[11px] text-fd-muted-foreground">
                            .{r.targetColumn}
                          </span>
                        </td>
                        <td
                          className={`whitespace-nowrap px-3 py-2 font-mono text-[10px] font-semibold ${ON_DELETE_STYLES[r.onDelete] ?? 'text-fd-muted-foreground'}`}
                          dir="ltr"
                        >
                          {r.onDelete}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-fd-muted-foreground" dir="ltr">
                          {r.relatedName ?? '—'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] ${
                              isCross
                                ? 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                                : 'bg-fd-muted text-fd-muted-foreground'
                            }`}
                          >
                            {isCross ? `${r.sourceApp} → ${r.targetApp}` : r.sourceApp}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredRelationships.length > relLimit && (
              <div className="flex items-center justify-center gap-3 border-t border-fd-border bg-fd-muted/20 px-4 py-3 text-xs">
                <span className="text-fd-muted-foreground">
                  نمایش {relLimit} از {filteredRelationships.length} رابطه
                </span>
                <button
                  type="button"
                  onClick={() => setRelLimit((n) => n + 100)}
                  className="rounded-lg border border-fd-border bg-fd-background px-3 py-1 font-medium hover:bg-fd-accent"
                >
                  نمایش ۱۰۰ مورد بیشتر
                </button>
                <button
                  type="button"
                  onClick={() => setRelLimit(filteredRelationships.length)}
                  className="rounded-lg bg-fd-primary px-3 py-1 font-medium text-fd-primary-foreground hover:opacity-90"
                >
                  نمایش همه ({filteredRelationships.length})
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ER Diagram */}
      {activeTab === 'erd' && (
        <SchemaErDiagram
          apps={data.apps}
          tables={data.tables}
          relationships={data.relationships}
          selectedApp={erdApp}
          onSelectApp={setErdApp}
          onJumpToTable={jumpToTable}
        />
      )}
    </div>
  );
}

function TableRowCard({
  table,
  isExpanded,
  isHighlighted,
  outgoing,
  incoming,
  onToggle,
  onJumpToTable,
}: {
  table: SchemaTable;
  isExpanded: boolean;
  isHighlighted: boolean;
  outgoing: SchemaRelationship[];
  incoming: SchemaRelationship[];
  onToggle: () => void;
  onJumpToTable: (tableName: string) => void;
}) {
  return (
    <div
      id={`db-table-${table.name}`}
      className={`transition-colors ${
        isHighlighted
          ? 'bg-fd-primary/10 ring-2 ring-inset ring-fd-primary/60'
          : isExpanded
            ? 'bg-fd-background/50'
            : ''
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-start hover:bg-fd-muted/30"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {isExpanded ? (
            <ChevronDown className="size-4 shrink-0 text-fd-primary" />
          ) : (
            <ChevronLeft className="size-4 shrink-0 text-fd-muted-foreground" />
          )}
          <code
            dir="ltr"
            className="font-mono text-xs font-semibold text-fd-foreground"
          >
            {table.name}
          </code>
          {table.model !== table.name && (
            <span
              dir="ltr"
              className="rounded bg-fd-muted px-1.5 py-0.5 font-mono text-[10px] text-fd-muted-foreground"
            >
              {table.model}
            </span>
          )}
          {table.isM2MThrough && (
            <span className="rounded border border-amber-500/30 bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
              M2M Through
            </span>
          )}
          {table.description && (
            <span className="truncate text-[11px] text-fd-muted-foreground max-w-[380px]">
              {table.description}
            </span>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-[10px]">
          <span className="rounded bg-fd-muted px-1.5 py-0.5 font-medium text-fd-muted-foreground">
            {table.columns.length} ستون
          </span>
          {outgoing.length > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded bg-blue-500/12 px-1.5 py-0.5 font-medium text-blue-700 dark:text-blue-300">
              <ArrowLeft className="size-2.5" />
              {outgoing.length} FK
            </span>
          )}
          {incoming.length > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/12 px-1.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
              <ArrowRight className="size-2.5" />
              {incoming.length} مرجع
            </span>
          )}
          {table.indexes.length > 0 && (
            <span className="rounded bg-amber-500/12 px-1.5 py-0.5 font-medium text-amber-700 dark:text-amber-300">
              {table.indexes.length} IDX
            </span>
          )}
        </div>
      </button>

      {isExpanded && (
        <div className="space-y-4 border-t border-fd-border/70 bg-fd-background px-4 py-4">
          {table.description && (
            <p className="m-0 rounded-lg border border-fd-border bg-fd-muted/30 px-3 py-2 text-xs text-fd-muted-foreground">
              {table.description}
            </p>
          )}

          {/* Columns */}
          <div>
            <h5 className="m-0 mb-2 text-[11px] font-semibold text-fd-muted-foreground">
              ستون‌ها ({table.columns.length})
            </h5>
            <div className="overflow-x-auto rounded-lg border border-fd-border">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-fd-border bg-fd-muted/40 text-fd-muted-foreground">
                    <th className="px-2.5 py-1.5 text-start font-medium">نام ستون</th>
                    <th className="px-2.5 py-1.5 text-start font-medium">نوع PostgreSQL</th>
                    <th className="px-2.5 py-1.5 text-start font-medium">نوع Django</th>
                    <th className="px-2.5 py-1.5 text-start font-medium">کلیدها</th>
                    <th className="px-2.5 py-1.5 text-start font-medium">Null</th>
                    <th className="px-2.5 py-1.5 text-start font-medium">پیش‌فرض / توضیح</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-fd-border/70">
                  {table.columns.map((col) => (
                    <tr key={col.name} className="hover:bg-fd-muted/20">
                      <td className="whitespace-nowrap px-2.5 py-1.5" dir="ltr">
                        <code className="font-mono font-medium text-fd-foreground">
                          {col.name}
                        </code>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-fd-muted-foreground" dir="ltr">
                        {col.sqlType}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-fd-muted-foreground" dir="ltr">
                        {col.djangoType ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5">
                        <div className="inline-flex flex-wrap items-center gap-1" dir="ltr">
                          {col.pk && (
                            <span className="rounded bg-amber-500/15 px-1 py-0.5 font-mono text-[9.5px] font-bold text-amber-700 dark:text-amber-300">
                              PK
                            </span>
                          )}
                          {col.fk && (
                            <button
                              type="button"
                              onClick={() => onJumpToTable(col.fk!.split('.')[0])}
                              className={`rounded border px-1 py-0.5 font-mono text-[9.5px] font-bold hover:opacity-80 ${REL_TYPE_STYLES[col.relType ?? 'FK']}`}
                              title={`رفتن به ${col.fk}`}
                            >
                              {col.relType ?? 'FK'} → {col.fk}
                            </button>
                          )}
                          {col.unique && !col.pk && (
                            <span className="rounded bg-purple-500/15 px-1 py-0.5 font-mono text-[9.5px] font-bold text-purple-700 dark:text-purple-300">
                              UQ
                            </span>
                          )}
                          {col.indexed && !col.pk && !col.unique && (
                            <span className="rounded bg-zinc-500/15 px-1 py-0.5 font-mono text-[9.5px] font-semibold text-zinc-600 dark:text-zinc-300">
                              IDX
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px]" dir="ltr">
                        {col.nullable ? (
                          <span className="text-fd-muted-foreground">NULL</span>
                        ) : (
                          <span className="font-semibold text-fd-foreground">NOT NULL</span>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5 text-fd-muted-foreground">
                        <div className="space-y-1">
                          {col.default && (
                            <div dir="ltr" className="font-mono text-[10px] break-all">
                              default: <span className="text-fd-foreground">{col.default}</span>
                            </div>
                          )}
                          {col.description && <div className="text-[11px]">{col.description}</div>}
                          {col.choices && col.choices.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5" dir="ltr">
                              {col.choices.map((ch) => (
                                <span
                                  key={ch.value}
                                  title={ch.label}
                                  className="rounded border border-fd-border bg-fd-muted/50 px-1 py-0.5 font-mono text-[9.5px] text-fd-foreground"
                                >
                                  {ch.value}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Relations */}
          {(outgoing.length > 0 || incoming.length > 0) && (
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-lg border border-fd-border bg-fd-card p-3">
                <h5 className="m-0 mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                  <ArrowLeft className="size-3.5" />
                  روابط خروجی ({outgoing.length})
                </h5>
                {outgoing.length === 0 ? (
                  <p className="m-0 text-[11px] text-fd-muted-foreground">ندارد</p>
                ) : (
                  <ul className="m-0 list-none space-y-1.5 p-0 text-[11px]">
                    {outgoing.map((r) => (
                      <li
                        key={r.id}
                        dir="ltr"
                        className="flex flex-wrap items-center gap-1.5 font-mono"
                      >
                        <span className={`rounded border px-1 py-0.5 text-[9px] font-bold ${REL_TYPE_STYLES[r.type]}`}>
                          {r.type}
                        </span>
                        <span className="text-fd-muted-foreground">{r.sourceColumn}</span>
                        <span>→</span>
                        <button
                          type="button"
                          onClick={() => onJumpToTable(r.targetTable)}
                          className="font-semibold text-fd-foreground hover:text-fd-primary hover:underline"
                        >
                          {r.targetTable}
                        </button>
                        <span className="text-fd-muted-foreground">.{r.targetColumn}</span>
                        <span className={`text-[9.5px] ${ON_DELETE_STYLES[r.onDelete] ?? ''}`}>
                          [{r.onDelete}]
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-lg border border-fd-border bg-fd-card p-3">
                <h5 className="m-0 mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <ArrowRight className="size-3.5" />
                  ارجاع‌های ورودی از جداول دیگر ({incoming.length})
                </h5>
                {incoming.length === 0 ? (
                  <p className="m-0 text-[11px] text-fd-muted-foreground">ندارد</p>
                ) : (
                  <ul className="m-0 list-none space-y-1.5 p-0 text-[11px] max-h-56 overflow-y-auto">
                    {incoming.map((r) => (
                      <li
                        key={r.id}
                        dir="ltr"
                        className="flex flex-wrap items-center gap-1.5 font-mono"
                      >
                        <span className={`rounded border px-1 py-0.5 text-[9px] font-bold ${REL_TYPE_STYLES[r.type]}`}>
                          {r.type}
                        </span>
                        <button
                          type="button"
                          onClick={() => onJumpToTable(r.sourceTable)}
                          className="font-semibold text-fd-foreground hover:text-fd-primary hover:underline"
                        >
                          {r.sourceTable}
                        </button>
                        <span className="text-fd-muted-foreground">.{r.sourceColumn}</span>
                        <span className="text-[9.5px] text-fd-muted-foreground">
                          → {r.targetColumn}
                        </span>
                        <span className={`text-[9.5px] ${ON_DELETE_STYLES[r.onDelete] ?? ''}`}>
                          [{r.onDelete}]
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Constraints & Indexes */}
          {(table.uniqueConstraints.length > 0 ||
            table.indexes.length > 0 ||
            table.checkConstraints.length > 0) && (
            <div className="grid gap-3 md:grid-cols-2">
              {table.indexes.length > 0 && (
                <div className="rounded-lg border border-fd-border bg-fd-card p-3">
                  <h5 className="m-0 mb-2 text-[11px] font-semibold text-fd-muted-foreground">
                    ایندکس‌ها ({table.indexes.length})
                  </h5>
                  <ul className="m-0 list-none space-y-1 p-0 text-[10.5px]" dir="ltr">
                    {table.indexes.map((idx) => (
                      <li key={idx.name} className="font-mono text-fd-muted-foreground break-all">
                        <span className="font-semibold text-fd-foreground">{idx.name}</span>{' '}
                        ({idx.columns.join(', ')}) [{idx.method}
                        {idx.unique ? ', UNIQUE' : ''}]
                        {idx.partial && (
                          <span className="text-amber-600 dark:text-amber-400">
                            {' '}WHERE {idx.partial}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(table.uniqueConstraints.length > 0 || table.checkConstraints.length > 0) && (
                <div className="rounded-lg border border-fd-border bg-fd-card p-3 space-y-2">
                  {table.uniqueConstraints.length > 0 && (
                    <div>
                      <h5 className="m-0 mb-1.5 text-[11px] font-semibold text-fd-muted-foreground">
                        محدودیت‌های Unique ({table.uniqueConstraints.length})
                      </h5>
                      <ul className="m-0 list-none space-y-1 p-0 text-[10.5px]" dir="ltr">
                        {table.uniqueConstraints.map((u) => (
                          <li key={u.name} className="font-mono text-fd-muted-foreground break-all">
                            <span className="font-semibold text-fd-foreground">{u.name}</span> (
                            {u.columns.join(', ')})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {table.checkConstraints.length > 0 && (
                    <div>
                      <h5 className="m-0 mb-1.5 text-[11px] font-semibold text-fd-muted-foreground">
                        محدودیت‌های Check ({table.checkConstraints.length})
                      </h5>
                      <ul className="m-0 list-none space-y-1 p-0 text-[10.5px]" dir="ltr">
                        {table.checkConstraints.map((c) => (
                          <li key={c.name} className="font-mono text-fd-muted-foreground break-all">
                            <span className="font-semibold text-fd-foreground">{c.name}</span>:{' '}
                            {c.definition}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  sub: string;
}) {
  return (
    <div className="rounded-xl border border-fd-border bg-fd-card p-3">
      <div className="flex items-center justify-between gap-2 text-[11px] text-fd-muted-foreground">
        <span>{label}</span>
        {icon}
      </div>
      <div className="mt-1.5 font-mono text-xl font-bold text-fd-foreground" dir="ltr">
        {value.toLocaleString('en-US')}
      </div>
      <div className="mt-0.5 text-[10.5px] text-fd-muted-foreground">{sub}</div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
        active
          ? 'bg-fd-primary text-fd-primary-foreground shadow-sm'
          : 'text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground'
      }`}
    >
      {icon}
      <span>{label}</span>
      <span
        className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
          active ? 'bg-white/20 text-white' : 'bg-fd-muted text-fd-muted-foreground'
        }`}
      >
        {count}
      </span>
    </button>
  );
}
