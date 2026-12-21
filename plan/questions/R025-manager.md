# Questions from the manager: verifying an email or phone before approval (R-025a)

Source: SPEC.md R-025a (gap found while building R-024 approval).

## Q-R025-manager-1: (R-025a) Should a person waiting for approval be able to confirm their email or phone?
**Context:** Today a new account waits for an administrator's Approve. While it waits, it cannot confirm its email address or phone number, because confirming needs a signed-in, approved account. It can confirm right after approval. The only thing an early check would add is that the administrator sees "email confirmed" before tapping Approve. Codes still have no real delivery channel (R-022 is blocked until you pick an email/SMS provider), so an early check could not be used for real yet.
**Options:**
1. Skip it: approval already vouches for the person (you or another admin know who they are). R-025a is dropped and nothing changes.
2. Build it: a small sign-in-free "confirm" step for waiting accounts (email or phone plus password plus code), and the approval message shows whether the address is confirmed. Useful only once R-022 delivers real codes.
**Default in use:** option 1 (nothing is built; R-025a stays waiting).
**Blocking:** no
**Status:** answered 2026-12-21 — owner (#129): "option 1" (skip it). → R-025a dropped.
