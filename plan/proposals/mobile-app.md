# Mobile app: changes needed in cloud_home

**Draft, 2026-12-31. Not to be acted on until the owner starts it.**

The iOS and Android app lives in its own repo, `../cloud_home_mobile`, built with DartNative.

## Owner's decisions

- Separate repo for the app's code.
- The mobile repo has its own engineer and tester.
- The app covers most web features, and adds what the web cannot do: phone backup and push notifications.
- One user experience: no second designer. The manager, designer, `SPEC.md` and `design/` stay shared here.

## Proposed changes here

1. **`SPEC.md`:** take native mobile apps out of "Out of scope"; add a mobile section and the feature table below. Every new web feature also gets a mobile decision.
2. **`CLAUDE.md`, code rule 4:** endpoints the app uses may gain things, but nothing is removed or changed without the owner's approval, because app and box update separately. The web UI keeps today's rule.
3. **`manager.md`:** issues labelled `mobile-api` or `mobile-design` are requests from the mobile team, even though `cia1099` is the author. Review them; they are not owner decisions. Reply on the issue with the version that contains the result.
4. **`designer.md`:** design the mobile screens in `design/` from the same design system, with native controls, and review the built screens from screenshots.

## Feature table (first draft)

| Web feature | Mobile | Phase |
|---|---|---|
| Sign in, register, Google sign-in, forgot password, new-device approval | Adapted | 1 |
| Browse, search, new folder, rename, move, folder colours | Adapted | 1 |
| Upload and download | Adapted: system pickers and share sheet | 1 |
| Preview: images, video, audio, PDF, text | Adapted | 1 |
| Share links, Shared with you, trash | Same | 1 |
| Photos by date | Adapted | 1 |
| Automatic photo backup | Mobile only | 2 |
| Backup of folders the user chooses | Mobile only | 2 |
| Push notifications | Mobile only | 2 |
| Albums, favourites, hidden, categories, duplicates | Same | 3 |
| Photos by place, map | Adapted | 3 |
| Account settings, devices, linked chat | Same | 3 |
| Members, approval, storage, system update | Adapted | 3 |
| Markdown editing | Later | - |
| ffmpeg installation | Web only: rare, done once by the owner | - |

## Backend work to assess

- Upload of a raw file body; Apple's photo upload extension appears unable to send our multipart form.
- "Is this already uploaded?" check, so a retry does not create `photo(1).jpg`.
- Resumable upload for large videos.
- Per-device sign-in and sign-out already exist (`/me/sessions`). Check that they suit an app: devices are recognised by the `device_token` cookie, and the label comes from the User-Agent.
- Push: Apple and Google need secret keys that must not be on a family's box, so a relay run by the owner is needed. Message contents should be encrypted so the relay cannot read them.

## Order

1. Prototype in the mobile repo (its tests are in that repo's `CLAUDE.md`).
2. Design of the phase 1 screens, and the backend work the prototype proves necessary.
3. Phases 1, 2, 3.
