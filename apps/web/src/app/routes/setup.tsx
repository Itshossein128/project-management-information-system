import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, Loader2, ShieldCheck } from "lucide-react";
import { Link, useNavigate } from "react-router";
import {
  Button,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  Input,
  Label,
  PasswordInput,
} from "@/components/form";
import { AuthPage } from "@/components/layout/auth-page";
import {
  fetchSetupStatus,
  submitInitialSetup,
  type InitialSetupResponse,
  type InstanceSetupStatus,
} from "@/app/lib/api/setup";
import { useAuth } from "src/app/contexts/auth-context";

type SetupField =
  | "phone_number"
  | "first_name"
  | "last_name"
  | "password"
  | "password_confirm"
  | "setup_token";

type SetupFormState = Record<SetupField, string>;

const MIN_PASSWORD_LENGTH = 8;

const FIELD_ORDER: SetupField[] = [
  "first_name",
  "last_name",
  "phone_number",
  "password",
  "password_confirm",
  "setup_token",
];

export default function InitialSetupPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { establishSession, isAuthenticated, isLoading } = useAuth();

  const [status, setStatus] = useState<InstanceSetupStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [form, setForm] = useState<SetupFormState>({
    phone_number: "",
    first_name: "",
    last_name: "",
    password: "",
    password_confirm: "",
    setup_token: "",
  });
  const [touched, setTouched] = useState<Partial<Record<SetupField, boolean>>>({});
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<SetupField, string>>>({});
  const [submitting, setSubmitting] = useState(false);

  const fieldRefs = useRef<Record<SetupField, HTMLInputElement | null>>({
    phone_number: null,
    first_name: null,
    last_name: null,
    password: null,
    password_confirm: null,
    setup_token: null,
  });

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      navigate("/projects", { replace: true });
    }
  }, [isLoading, isAuthenticated, navigate]);

  useEffect(() => {
    let cancelled = false;
    fetchSetupStatus()
      .then((data) => {
        if (cancelled) return;
        setStatus(data);
        if (!data.needs_setup) {
          navigate("/login", { replace: true });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus({
            needs_setup: true,
            requires_setup_token: false,
            allow_public_registration: false,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setStatusLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const requiresToken = Boolean(status?.requires_setup_token);

  function validateField(field: SetupField, state: SetupFormState): string | undefined {
    const value = state[field];
    switch (field) {
      case "phone_number":
        return value.trim() ? undefined : t("register.phoneRequired");
      case "first_name":
        return value.trim() ? undefined : t("register.firstNameRequired");
      case "last_name":
        return value.trim() ? undefined : t("register.lastNameRequired");
      case "password":
        if (!value) return t("register.passwordRequired");
        if (value.length < MIN_PASSWORD_LENGTH) return t("register.passwordTooShort");
        return undefined;
      case "password_confirm":
        if (!value) return t("register.confirmPasswordRequired");
        if (value !== state.password) return t("common.passwordMismatch");
        return undefined;
      case "setup_token":
        if (requiresToken && !value.trim()) return t("setup.tokenRequired");
        return undefined;
    }
  }

  function handleFieldChange(field: SetupField, value: string) {
    const nextForm = { ...form, [field]: value };
    setForm(nextForm);
    if (error) setError(null);
    setFieldErrors((prev) => {
      let changed = false;
      const next = { ...prev };
      if (prev[field] && !validateField(field, nextForm)) {
        next[field] = undefined;
        changed = true;
      }
      if (
        field === "password" &&
        prev.password_confirm &&
        !validateField("password_confirm", nextForm)
      ) {
        next.password_confirm = undefined;
        changed = true;
      }
      return changed ? next : prev;
    });
  }

  function handleFieldBlur(field: SetupField) {
    if (!touched[field] && !form[field]) return;
    setTouched((prev) => ({ ...prev, [field]: true }));
    setFieldErrors((prev) => ({ ...prev, [field]: validateField(field, form) }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const nextErrors: Partial<Record<SetupField, string>> = {};
    for (const field of FIELD_ORDER) {
      const err = validateField(field, form);
      if (err) nextErrors[field] = err;
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setTouched({
        first_name: true,
        last_name: true,
        phone_number: true,
        password: true,
        password_confirm: true,
        setup_token: requiresToken,
      });
      for (const field of FIELD_ORDER) {
        if (nextErrors[field]) {
          fieldRefs.current[field]?.focus();
          break;
        }
      }
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await submitInitialSetup({
        phone_number: form.phone_number.trim(),
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        password: form.password,
        password_confirm: form.password_confirm,
        ...(requiresToken ? { setup_token: form.setup_token.trim() } : {}),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        const envelope =
          data && typeof data === "object" && "error" in data && data.error && typeof data.error === "object"
            ? (data.error as { code?: string; message?: string })
            : null;
        if (envelope?.code === "setup_already_completed") {
          navigate("/login", { replace: true });
          return;
        }
        if (envelope?.message) {
          setError(envelope.message);
          return;
        }
        const mappedFieldErrors: Partial<Record<SetupField, string>> = {};
        const globalMessages: string[] = [];
        for (const [k, v] of Object.entries(data)) {
          const msg = Array.isArray(v) ? String(v[0] ?? "") : String(v ?? "");
          if (!msg) continue;
          if (k === "mobile" || k === "phone_number") {
            mappedFieldErrors.phone_number = msg;
          } else if (
            k === "first_name" ||
            k === "last_name" ||
            k === "password" ||
            k === "password_confirm" ||
            k === "setup_token"
          ) {
            mappedFieldErrors[k] = msg;
          } else {
            globalMessages.push(msg);
          }
        }
        setFieldErrors(mappedFieldErrors);
        if (globalMessages.length > 0) {
          setError(globalMessages[0]);
        } else if (Object.keys(mappedFieldErrors).length === 0) {
          setError(res.statusText || t("setup.failed"));
        }
        return;
      }

      const data = (await res.json()) as InitialSetupResponse;
      establishSession(data);
      navigate("/projects", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("setup.failed"));
    } finally {
      setSubmitting(false);
    }
  }

  if (statusLoading || isAuthenticated) {
    return (
      <div className="flex min-h-svh items-center justify-center p-4">
        <Loader2
          className="h-8 w-8 animate-spin text-muted-foreground"
          aria-hidden="true"
        />
        <span className="sr-only">{t("setup.loading")}</span>
      </div>
    );
  }

  const busy = submitting || isLoading;

  return (
    <AuthPage>
      <CardHeader className="space-y-1.5">
        <div className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          <span>{t("setup.badge")}</span>
        </div>
        <h1 className="auth-title">{t("setup.title")}</h1>
        <CardDescription className="leading-relaxed">
          {t("setup.description")}
        </CardDescription>
      </CardHeader>
      <form method="post" onSubmit={handleSubmit} aria-busy={busy} noValidate>
        <CardContent className="flex flex-col gap-4">
          {error && (
            <div
              className="auth-alert"
              role="alert"
              aria-live="assertive"
              data-testid="setup-global-error"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="setup-first-name">{t("common.firstName")}</Label>
              <Input
                ref={(el) => {
                  fieldRefs.current.first_name = el;
                }}
                id="setup-first-name"
                data-testid="setup-first-name-input"
                name="first_name"
                autoComplete="given-name"
                disabled={busy}
                value={form.first_name}
                aria-invalid={Boolean(fieldErrors.first_name)}
                onChange={(e) => handleFieldChange("first_name", e.target.value)}
                onBlur={() => handleFieldBlur("first_name")}
                required
              />
              {fieldErrors.first_name && (
                <p className="field-error" role="alert">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>{fieldErrors.first_name}</span>
                </p>
              )}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="setup-last-name">{t("common.lastName")}</Label>
              <Input
                ref={(el) => {
                  fieldRefs.current.last_name = el;
                }}
                id="setup-last-name"
                data-testid="setup-last-name-input"
                name="last_name"
                autoComplete="family-name"
                disabled={busy}
                value={form.last_name}
                aria-invalid={Boolean(fieldErrors.last_name)}
                onChange={(e) => handleFieldChange("last_name", e.target.value)}
                onBlur={() => handleFieldBlur("last_name")}
                required
              />
              {fieldErrors.last_name && (
                <p className="field-error" role="alert">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>{fieldErrors.last_name}</span>
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="setup-phone">{t("common.phoneNumber")}</Label>
            <Input
              ref={(el) => {
                fieldRefs.current.phone_number = el;
              }}
              id="setup-phone"
              data-testid="setup-phone-input"
              name="phone_number"
              type="tel"
              inputMode="tel"
              dir="ltr"
              autoComplete="tel"
              disabled={busy}
              placeholder={t("login.phonePlaceholder")}
              value={form.phone_number}
              aria-invalid={Boolean(fieldErrors.phone_number)}
              onChange={(e) => handleFieldChange("phone_number", e.target.value)}
              onBlur={() => handleFieldBlur("phone_number")}
              required
            />
            {fieldErrors.phone_number && (
              <p className="field-error" role="alert">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.phone_number}</span>
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="setup-password">{t("common.password")}</Label>
            <PasswordInput
              ref={(el) => {
                fieldRefs.current.password = el;
              }}
              id="setup-password"
              data-testid="setup-password-input"
              name="password"
              autoComplete="new-password"
              disabled={busy}
              value={form.password}
              aria-invalid={Boolean(fieldErrors.password)}
              onChange={(e) => handleFieldChange("password", e.target.value)}
              onBlur={() => handleFieldBlur("password")}
              required
            />
            <p className="text-xs text-muted-foreground">{t("register.passwordHint")}</p>
            {fieldErrors.password && (
              <p className="field-error" role="alert">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.password}</span>
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="setup-password-confirm">{t("common.confirmPassword")}</Label>
            <PasswordInput
              ref={(el) => {
                fieldRefs.current.password_confirm = el;
              }}
              id="setup-password-confirm"
              data-testid="setup-password-confirm-input"
              name="password_confirm"
              autoComplete="new-password"
              disabled={busy}
              value={form.password_confirm}
              aria-invalid={Boolean(fieldErrors.password_confirm)}
              onChange={(e) => handleFieldChange("password_confirm", e.target.value)}
              onBlur={() => handleFieldBlur("password_confirm")}
              required
            />
            {fieldErrors.password_confirm && (
              <p className="field-error" role="alert">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.password_confirm}</span>
              </p>
            )}
          </div>

          {requiresToken && (
            <div className="grid gap-1.5">
              <Label htmlFor="setup-token">{t("setup.tokenLabel")}</Label>
              <Input
                ref={(el) => {
                  fieldRefs.current.setup_token = el;
                }}
                id="setup-token"
                data-testid="setup-token-input"
                name="setup_token"
                type="password"
                dir="ltr"
                autoComplete="off"
                disabled={busy}
                value={form.setup_token}
                aria-invalid={Boolean(fieldErrors.setup_token)}
                onChange={(e) => handleFieldChange("setup_token", e.target.value)}
                onBlur={() => handleFieldBlur("setup_token")}
                required
              />
              <p className="text-xs text-muted-foreground">{t("setup.tokenHint")}</p>
              {fieldErrors.setup_token && (
                <p className="field-error" role="alert">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>{fieldErrors.setup_token}</span>
                </p>
              )}
            </div>
          )}
        </CardContent>
        <CardFooter className="flex flex-col gap-3">
          <Button
            type="submit"
            data-testid="setup-submit-btn"
            className="w-full"
            disabled={busy}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {busy ? t("setup.submitting") : t("setup.submit")}
          </Button>
          <p className="auth-switch-prompt">
            <span>{t("register.hasAccount")}</span>
            <Link to="/login" className="auth-switch-link">
              {t("register.signInLink")}
            </Link>
          </p>
        </CardFooter>
      </form>
    </AuthPage>
  );
}
