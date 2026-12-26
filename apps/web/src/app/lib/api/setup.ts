import { apiFetch, apiJson } from "@/app/lib/api-client";
import type { AuthUser } from "@/app/lib/auth-types";

export interface InstanceSetupStatus {
  needs_setup: boolean;
  requires_setup_token: boolean;
  allow_public_registration: boolean;
}

export interface InitialSetupPayload {
  phone_number: string;
  first_name: string;
  last_name: string;
  password: string;
  password_confirm: string;
  setup_token?: string;
}

export interface InitialSetupResponse {
  access: string;
  refresh: string;
  user: AuthUser;
}

export function fetchSetupStatus() {
  return apiJson<InstanceSetupStatus>("/auth/setup/status/");
}

export function submitInitialSetup(payload: InitialSetupPayload) {
  return apiFetch("/auth/setup/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
