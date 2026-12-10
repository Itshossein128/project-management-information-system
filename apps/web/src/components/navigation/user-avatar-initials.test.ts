import assert from "node:assert/strict";
import test from "node:test";
import { getUserAvatarInitials } from "./user-avatar-initials.ts";

test("returns single initial for Persian names to prevent joined ligature artifacts", () => {
  assert.equal(getUserAvatarInitials("حسین رضایی"), "ح");
  assert.equal(getUserAvatarInitials("  علی  "), "ع");
});

test("returns up to two uppercase initials for Latin names", () => {
  assert.equal(getUserAvatarInitials("Sara Ahmadi"), "SA");
  assert.equal(getUserAvatarInitials("velora"), "V");
  assert.equal(getUserAvatarInitials("Jane Mary Doe"), "JD");
});

test("returns null for phone numbers or empty strings so icon fallback renders", () => {
  assert.equal(getUserAvatarInitials("+989121234567"), null);
  assert.equal(getUserAvatarInitials("0912 000 0000"), null);
  assert.equal(getUserAvatarInitials("   "), null);
});
