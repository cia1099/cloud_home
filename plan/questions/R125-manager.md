# Questions from the manager: two ideas from the first layout review (R-125)

Source: `design/reviews/R-125-settings-layout.md` (ST-15) and `design/reviews/R-125-signin-layout.md` (SI-11). Both change how the app is organised, so they are not treated as faults and are not being built.

## Q-R125-manager-1: May the designer put Settings in a new order?
**Context:** Today the technical details of video conversion fill about a third of the page and stand above Storage, System Update and Sign Out. The designer proposes: Profile, Security (Chat Apps and Devices together), Ways to Sign In with Password, Language, Appearance, Downloads, Photos, Storage and System, Account. *Video and Audio* becomes one row that opens its own page. Nothing is removed. I recommend yes.
**Options:**
- Yes, use the new order
- No, keep today's order
**Default in use:** today's order stays; only the faults on the page are fixed.
**Status:** answered 2026-12-31 (issue #167)
Option 1: yes, use the new order. (R-127 added to SPEC.md.)

## Q-R125-manager-2: Should a new box without any account open on "Create the first account"?
**Context:** Today the first person sees "Sign in to Cloud Home" and has to find *Create Account* in the last line. The proposal shows "Welcome to Cloud Home" with the form for the first account instead. To know this, the box must tell any visitor that no account exists yet; anyone who can reach a new box can already create the first account, so little changes. I recommend yes.
**Options:**
- Yes, open on the first account
- No, always open on sign-in
**Default in use:** the box always opens on sign-in.
**Status:** answered 2026-12-31 (issue #168)
Option 1: yes, open on the first account. (R-128 added to SPEC.md.)
