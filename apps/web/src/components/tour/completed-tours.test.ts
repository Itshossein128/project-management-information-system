import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const LOCALES = path.join(SRC, "app/locales");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry) && !entry.endsWith(".test.ts") ? [full] : [];
  });
}

function matchAll(pattern: RegExp, text: string): string[] {
  return [...text.matchAll(pattern)].map((m) => m[1]);
}

function templateToRegExp(template: string): RegExp {
  const escaped = template
    .split(/\$\{[^}]*\}/)
    .map((chunk) => chunk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".+");
  return new RegExp(`^${escaped}$`);
}

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

function lookup(root: unknown, dotted: string): unknown {
  return dotted.split(".").reduce<unknown>((node, part) => {
    if (typeof node !== "object" || node === null) return undefined;
    return (node as Record<string, unknown>)[part];
  }, root);
}

const files = sourceFiles(SRC).map((file) => ({ file, text: readFileSync(file, "utf8") }));
const locales = {
  fa: JSON.parse(readFileSync(path.join(LOCALES, "fa.json"), "utf8")) as Record<string, unknown>,
  en: JSON.parse(readFileSync(path.join(LOCALES, "en.json"), "utf8")) as Record<string, unknown>,
};

const RUNTIME_KEYS = new Set([
  "tour.next",
  "tour.prev",
  "tour.done",
  "tour.buttonLabel",
  "tour.buttonTitle",
]);

test("every tour step key used in code exists as non-empty copy in both en.json and fa.json", () => {
  const usedKeys = new Set(
    files.flatMap(({ text }) => matchAll(/["'](tour\.[A-Za-z0-9_.]+)["']/g, text)),
  );
  const missing: string[] = [];
  for (const key of [...usedKeys].sort()) {
    for (const [locale, bundle] of Object.entries(locales)) {
      const value = lookup(bundle, key);
      if (typeof value !== "string" || value.trim() === "") {
        missing.push(`${locale}: ${key}`);
      }
    }
  }
  assert.ok(usedKeys.size > 0);
  assert.deepEqual(missing, []);
});

test("en.json and fa.json define identical tour.* key sets with zero orphan keys", () => {
  const fa = flattenKeys(lookup(locales.fa, "tour")).sort();
  const en = flattenKeys(lookup(locales.en, "tour")).sort();
  assert.deepEqual(en, fa);

  const usedKeys = new Set(
    files.flatMap(({ text }) => matchAll(/["'](tour\.[A-Za-z0-9_.]+)["']/g, text)),
  );
  const orphans = fa
    .map((key) => `tour.${key}`)
    .filter((key) => !usedKeys.has(key) && !RUNTIME_KEYS.has(key))
    .filter((key) => !key.endsWith(".title"));
  assert.deepEqual(orphans, []);
});

test("every step anchor matches a declared data-tour attribute in JSX", () => {
  const stepAnchors = files.flatMap(({ file, text }) =>
    matchAll(/element:\s*"\[data-tour='([^']+)'\]"/g, text).map((anchor) => ({ anchor, file })),
  );
  const declaredAnchors = files.flatMap(({ text }) => [
    ...matchAll(/\bdata-tour="([^"]+)"/g, text),
    ...matchAll(/"data-tour":\s*"([^"]+)"/g, text),
  ]);
  const templatedAnchors = files.flatMap(({ text }) =>
    matchAll(/\bdata-tour=\{`([^`]+)`\}/g, text).map(templateToRegExp),
  );

  const dangling = stepAnchors
    .filter(
      ({ anchor }) =>
        !declaredAnchors.includes(anchor) &&
        !templatedAnchors.some((pattern) => pattern.test(anchor)),
    )
    .map(({ anchor, file }) => `${anchor} (${path.relative(SRC, file)})`);

  assert.ok(stepAnchors.length > 0);
  assert.deepEqual(dangling, []);
});

test("every completed delivery-plan route (R.0, A.6, A.7, A.1, A.2, A.3) wires useProductTour and ProductTourButton", () => {
  const completedRouteFiles = [
    "app/routes/delivery-plan.tsx",
    "app/routes/hr/home.tsx",
    "app/routes/hr/users.tsx",
    "app/routes/hr/job-positions.tsx",
    "app/routes/settings-roles.tsx",
    "app/routes/access-history.tsx",
    "app/routes/project-members.tsx",
    "app/routes/business-users.tsx",
    "app/routes/business-job-positions.tsx",
    "app/routes/project-list.tsx",
    "app/routes/project-create-wizard.tsx",
    "app/routes/business-setup.tsx",
    "app/routes/settings-org-refs.tsx",
    "app/routes/settings-templates.tsx",
    "app/routes/project-overview.tsx",
    "app/routes/project-settings.tsx",
    "app/routes/project-wbs.tsx",
    "app/routes/project-activities.tsx",
    "app/routes/project-schedule-gantt.tsx",
    "app/routes/business.tsx",
    "app/routes/business-setup-schema.tsx",
    "app/routes/business-table.tsx",
    "app/routes/daily-reports-list.tsx",
    "app/routes/daily-report-view.tsx",
    "components/daily_reports/DailyReportForm.tsx",
    "app/routes/project-execution-locations.tsx",
    "app/routes/project-weather.tsx",
    "app/routes/project-barriers.tsx",
    "app/routes/project-subcontractors.tsx",
    "app/routes/project-subcontractor-detail.tsx",
    "app/routes/project-stakeholders.tsx",
  ];

  for (const rel of completedRouteFiles) {
    const content = readFileSync(path.join(SRC, rel), "utf8");
    assert.match(content, /\buseProductTour\(/, `${rel} must call useProductTour`);
    assert.match(content, /<ProductTourButton\b/, `${rel} must render ProductTourButton`);
  }
});
