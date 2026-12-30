import { storagePrefix } from "./environment";
/**
 * Auth types shared by storage, API client, and context.
 * Uses phone_number as identifier; display name is first_name + last_name.
 * Roles: visitor, manager, commentor, business-setup (extensible for future roles).
 * business-setup: add business and control features per business; support team only.
 */

import type { ROLES } from "@/config/roles";

export interface AuthUser {
  /** Backend User PK is UUID (string). */
  id: string;
  phone_number: string;
  first_name: string;
  last_name: string;
  full_name: string;
  roles: ROLES[];
  is_superuser?: boolean;
  date_joined?: string;
}


export interface AuthTokens {
  access: string;
  refresh: string;
}

export const AUTH_STORAGE_KEYS = {
  accessToken: storagePrefix + "auth_access_token",
  refreshToken: storagePrefix + "auth_refresh_token",
  user: storagePrefix + "auth_user",
} as const;
