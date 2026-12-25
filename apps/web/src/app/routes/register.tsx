import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, Loader2 } from "lucide-react";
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
import { fetchSetupStatus } from "@/app/lib/api/setup";
import { apiFetch } from "~/lib/api-client";
import { useAuth } from "src/app/contexts/auth-context";
import type { AuthUser } from "src/app/lib/auth-types";

interface RegisterAuthResponse {
  access: string;
  refresh: string;
  user: AuthUser;
}

type RegisterField =
  | "phone_number"
  | "first_name"
  | "last_name"
  | "password"
  | "password_confirm";

type RegisterFormState = Record<RegisterField, string>;

const MIN_PASSWORD_LENGTH = 8;

const FIELD_ORDER: RegisterField[] = [
  "phone_number",
  "first_name",
  "last_name",
  "password",
  "password_confirm",
];

export default function Register() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { establishSession, isAuthenticated, isLoading } = useAuth();
  const [form, setForm] = useState<RegisterFormState>({
    phone_number: "",
    first_name: "",
    last_name: "",
    password: "",
    password_confirm: "",
  });
  const [touched, setTouched] = useState<Partial<Record<RegisterField, boolean>>>({});
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<RegisterField, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [policyLoading, setPolicyLoading] = useState(true);
  const [registrationAllowed, setRegistrationAllowed] = useState(false);

  const fieldRefs = useRef<Record<RegisterField, HTMLInputElement | null>>({
    phone_number: null,
    first_name: null,
    last_name: null,
    password: null,
    password_confirm: null,
  });

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      navigate("/home", { replace: true });
    }
  }, [isLoading, isAuthenticated, navigate]);

  useEffect(() => {
    if (isAuthenticated) return;
    let cancelled = false;
    fetchSetupStatus()
      .then((data) => {
        if (cancelled) return;
        if (data.needs_setup) {
          navigate("/setup", { replace: true });
          return;
        }
        setRegistrationAllowed(Boolean(data.allow_public_registration));
      })
      .catch(() => {
        if (!cancelled) setRegistrationAllowed(false);
      })
      .finally(() => {
        if (!cancelled) setPolicyLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, navigate]);

  function validateField(
    field: RegisterField,
    state: RegisterFormState,
  ): string | undefined {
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
    }
  }

  function handleFieldChange(field: RegisterField, value: string) {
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

  function handleFieldBlur(field: RegisterField) {
    if (!touched[field] && !form[field]) return;
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateField(field, form);
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  }

  function focusFirstInvalid(errors: Partial<Record<RegisterField, string>>) {
    for (const field of FIELD_ORDER) {
      if (errors[field]) {
        fieldRefs.current[field]?.focus();
        return;
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const nextErrors: Partial<Record<RegisterField, string>> = {};
    for (const field of FIELD_ORDER) {
      const err = validateField(field, form);
      if (err) nextErrors[field] = err;
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setTouched({
        phone_number: true,
        first_name: true,
        last_name: true,
        password: true,
        password_confirm: true,
      });
      focusFirstInvalid(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await apiFetch("/auth/register/", {
        method: "POST",
        body: JSON.stringify({
          phone_number: form.phone_number.trim(),
          first_name: form.first_name.trim(),
          last_name: form.last_name.trim(),
          password: form.password,
          password_confirm: form.password_confirm,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as Record<
          string,
          string[] | string
        >;
        if (data && typeof data === "object" && !Array.isArray(data)) {
          const mappedFieldErrors: Partial<Record<RegisterField, string>> = {};
          const globalMessages: string[] = [];

          for (const [k, v] of Object.entries(data)) {
            const msg = Array.isArray(v) ? (v[0] ?? "") : String(v);
            if (!msg) continue;
            if (k === "mobile" || k === "phone_number") {
              mappedFieldErrors.phone_number = msg;
            } else if (
              k === "first_name" ||
              k === "last_name" ||
              k === "password" ||
              k === "password_confirm"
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
            setError(res.statusText || t("register.failed"));
          } else {
            focusFirstInvalid(mappedFieldErrors);
          }
        } else {
          setError(res.statusText || t("register.failed"));
        }
        return;
      }
      const data = (await res.json()) as RegisterAuthResponse;
      establishSession(data);
      navigate("/home", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("register.failed"));
    } finally {
      setSubmitting(false);
    }
  }

  if (isAuthenticated || policyLoading) {
    return (
      <div className="flex min-h-svh items-center justify-center p-4">
        <Loader2
          className="h-8 w-8 animate-spin text-muted-foreground"
          aria-hidden="true"
        />
        <span className="sr-only">{t("register.creating")}</span>
      </div>
    );
  }

  if (!registrationAllowed) {
    return (
      <AuthPage>
        <CardHeader className="space-y-1.5">
          <h1 className="auth-title">{t("register.disabledTitle")}</h1>
          <CardDescription className="leading-relaxed">
            {t("register.disabledDescription")}
          </CardDescription>
        </CardHeader>
        <CardFooter className="flex flex-col gap-3">
          <Link to="/login" className="w-full">
            <Button type="button" className="w-full">
              {t("forgotPassword.backToSignIn")}
            </Button>
          </Link>
        </CardFooter>
      </AuthPage>
    );
  }

  return (
    <AuthPage>
      <CardHeader className="space-y-1.5">
        <h1 className="auth-title">{t("register.title")}</h1>
        <CardDescription className="leading-relaxed">
          {t("register.description")}
        </CardDescription>
      </CardHeader>
      <form method="post" onSubmit={handleSubmit} aria-busy={submitting} noValidate>
        <CardContent className="flex flex-col gap-4">
          {error && (
            <div
              className="auth-alert"
              role="alert"
              aria-live="assertive"
              data-testid="register-global-error"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="reg-phone">{t("common.phoneNumber")}</Label>
            <Input
              ref={(el) => {
                fieldRefs.current.phone_number = el;
              }}
              id="reg-phone"
              name="phone_number"
              aria-invalid={Boolean(fieldErrors.phone_number)}
              aria-describedby={
                fieldErrors.phone_number ? "error-phone_number" : undefined
              }
              type="tel"
              inputMode="tel"
              dir="ltr"
              autoComplete="tel"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              disabled={submitting}
              placeholder="+989123456789"
              value={form.phone_number}
              onChange={(e) => handleFieldChange("phone_number", e.target.value)}
              onBlur={() => handleFieldBlur("phone_number")}
              required
            />
            {fieldErrors.phone_number && (
              <p id="error-phone_number" role="alert" className="field-error">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.phone_number}</span>
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="reg-first">{t("common.firstName")}</Label>
              <Input
                ref={(el) => {
                  fieldRefs.current.first_name = el;
                }}
                id="reg-first"
                name="first_name"
                aria-invalid={Boolean(fieldErrors.first_name)}
                aria-describedby={
                  fieldErrors.first_name ? "error-first_name" : undefined
                }
                autoComplete="given-name"
                enterKeyHint="next"
                disabled={submitting}
                value={form.first_name}
                onChange={(e) => handleFieldChange("first_name", e.target.value)}
                onBlur={() => handleFieldBlur("first_name")}
                required
              />
              {fieldErrors.first_name && (
                <p id="error-first_name" role="alert" className="field-error">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>{fieldErrors.first_name}</span>
                </p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="reg-last">{t("common.lastName")}</Label>
              <Input
                ref={(el) => {
                  fieldRefs.current.last_name = el;
                }}
                id="reg-last"
                name="last_name"
                aria-invalid={Boolean(fieldErrors.last_name)}
                aria-describedby={
                  fieldErrors.last_name ? "error-last_name" : undefined
                }
                autoComplete="family-name"
                enterKeyHint="next"
                disabled={submitting}
                value={form.last_name}
                onChange={(e) => handleFieldChange("last_name", e.target.value)}
                onBlur={() => handleFieldBlur("last_name")}
                required
              />
              {fieldErrors.last_name && (
                <p id="error-last_name" role="alert" className="field-error">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>{fieldErrors.last_name}</span>
                </p>
              )}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="reg-password">{t("common.password")}</Label>
            <PasswordInput
              ref={(el) => {
                fieldRefs.current.password = el;
              }}
              id="reg-password"
              name="password"
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password
                  ? "hint-password error-password"
                  : "hint-password"
              }
              autoComplete="new-password"
              enterKeyHint="next"
              minLength={MIN_PASSWORD_LENGTH}
              disabled={submitting}
              value={form.password}
              onChange={(e) => handleFieldChange("password", e.target.value)}
              onBlur={() => handleFieldBlur("password")}
              required
            />
            <p id="hint-password" className="field-hint">
              {t("register.passwordHint")}
            </p>
            {fieldErrors.password && (
              <p id="error-password" role="alert" className="field-error">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.password}</span>
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="reg-password-confirm">
              {t("common.confirmPassword")}
            </Label>
            <PasswordInput
              ref={(el) => {
                fieldRefs.current.password_confirm = el;
              }}
              id="reg-password-confirm"
              name="password_confirm"
              aria-invalid={Boolean(fieldErrors.password_confirm)}
              aria-describedby={
                fieldErrors.password_confirm ? "error-password_confirm" : undefined
              }
              autoComplete="new-password"
              enterKeyHint="done"
              minLength={MIN_PASSWORD_LENGTH}
              disabled={submitting}
              value={form.password_confirm}
              onChange={(e) =>
                handleFieldChange("password_confirm", e.target.value)
              }
              onBlur={() => handleFieldBlur("password_confirm")}
              required
            />
            {fieldErrors.password_confirm && (
              <p id="error-password_confirm" role="alert" className="field-error">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.password_confirm}</span>
              </p>
            )}
          </div>
        </CardContent>
        <CardFooter className="flex flex-col gap-3">
          <Button
            type="submit"
            data-testid="register-submit-btn"
            className="w-full"
            disabled={submitting}
          >
            {submitting && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            {submitting ? t("register.creating") : t("common.register")}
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
