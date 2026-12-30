# Auth Pages Specification (Login & Register)

> **Scope:** `/setup`, `/login`, `/register`, `/forgot-password`, `/reset-password`
> **Inherits:** [`design-system/velora/MASTER.md`](../velora/MASTER.md)
> **Implementation:** `apps/web/src/components/layout/auth-page.tsx`, `apps/web/src/app/routes/login.tsx`, `apps/web/src/app/routes/register.tsx`, `apps/web/src/app/app.css`

---

## 1. Layout & Shell (`.auth-shell`)

- **Viewport:** `min-h-svh`, centered flex column with `px-4 pb-8 sm:px-8`.
- **Backdrop:** `.app-canvas` subtle daylight wash with a framed drafting-sheet panel holding the static `ConstructionSite` axonometric elevation beside the form at `lg` and above. On smaller screens the form takes the full available width up to 440px.
- **Top Header Bar:** `max-w-6xl`, horizontal space-between:
  - **Brand Mark (`BrandMark`):** Canonical Velora steel-slate badge (`bg-brand-700` / dark `bg-brand-600`) with `3px` bottom `bg-safety-500` signal strip, paired with `Velora` wordmark and workspace subtitle (`nav.workspaceSubtitle`) — matching the Sidebar lockup on `/projects`.
  - **Preferences Bar:** `AppPreferencesBar` (Theme toggle + `فا / EN` language switcher).

---

## 2. Auth Card Anatomy (`.auth-card`)

| Part | Token / Class | Details |
|------|---------------|---------|
| Container | `.auth-card` | `max-w-[27.5rem]` (440px), `rounded-xl`, `border-border/90`, `bg-card`, `var(--shadow-lg)`, topped with a crisp `3px` two-tone steel + safety-orange structural rule matching `BrandMark` |
| Header | `CardHeader` | `space-y-1.5`; `<h1 class="auth-title">` (`--text-auth-title: 1.5rem`, `700`) + `CardDescription` (`leading-relaxed`) |
| Form Body | `CardContent` | `flex flex-col gap-4`; each field group uses `grid gap-1.5` (label-to-input tighter than group-to-group per Gestalt Proximity) |
| Multi-column Row | Register Name Row | `grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3` (keeps consistent `16px` vertical rhythm on mobile) |
| Footer | `CardFooter` | `flex flex-col gap-3`; full-width primary submit button + `.auth-switch-prompt` (with `border-t border-border/60 pt-4` divider) / `.auth-switch-link` |

---

## 3. Controls & Touch Targets

- **Inputs:** `min-h-12` (48px) on `< 640px`, `min-h-11` (44px) on `>= 640px`; `border-input` (≥ 3:1 WCAG 1.4.11 contrast in light & dark modes); hover feedback `hover:border-brand-400/80`.
- **Password Input (`PasswordInput`):** Forced `dir="ltr"` with `pe-11` clearance for the visibility toggle button (`aria-pressed`, localized `aria-label`, tooltip, `autoCorrect="off"`, `autoCapitalize="none"`, `spellCheck={false}`).
- **Submit Button:** Full-width `variant="default"`, `min-h-12 sm:min-h-11`, uses `loading` to show the three-slab mark, set `aria-busy` and prevent duplicate submissions. Keep the localized label visible.
- **Secondary Links (Forgot Password / Auth Switch):** Always include `py-1.5 px-1.5 -mx-1` for touch comfort and high-contrast `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`.
- **Auth Switch Pattern:** Never wrap the entire prompt sentence in a link. Use muted prompt text (`.auth-switch-prompt`) followed by a distinct primary-colored action link (`.auth-switch-link`).

---

## 4. Feedback, Validation & Accessibility

1. **Global Errors (`.auth-alert`):**
   - Rendered at the top of `CardContent` with `role="alert"`, `aria-live="assertive"`, and a leading `AlertCircle` icon (`size-4`).
   - Styled with `border-destructive/30 bg-destructive/10 px-3.5 py-3 text-sm text-destructive`.
   - On `/register`, backend errors under `mobile` map to `phone_number`, while `username`, `detail`, `non_field_errors`, `error`, and any unmapped server errors surface in `.auth-alert`.
2. **Inline Field Errors (`.field-error`):**
   - Compact `text-xs font-medium text-destructive` with leading `AlertCircle` (`size-3.5`), linked to the input via `aria-describedby` + `aria-invalid="true"`.
   - Must NOT inherit `.auth-alert` box padding/background.
3. **Persistent Hints (`.field-hint`):**
   - Password complexity rules (e.g. "At least 8 characters" / "حداقل ۸ کاراکتر") stay visible below the password input on `/register` and are referenced in `aria-describedby`.
4. **Validation Lifecycle:**
   - Validate edited fields on `blur`.
   - Clear field errors on `input` as soon as the user fixes the value.
   - On `submit`, validate all fields and programmatically `.focus()` the first invalid input.
5. **RTL / LTR & Dark Mode:**
   - Phone, username, and password inputs use `dir="ltr"` even in Persian (`fa`) RTL mode so numbers and Latin characters do not reorder.
   - Labels, descriptions, errors, hints, and footer prompts align naturally to the document direction (`rtl` / `ltr`).
