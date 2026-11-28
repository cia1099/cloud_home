# Contributing to Cloud Home

Thank you for wanting to help. Cloud Home is a family cloud drive that runs on a drive at home, and it is built in the open. Help of every size is welcome: a clear bug report is as valuable as a pull request.

By taking part you agree to our [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to help

- **Report a bug** or **suggest a feature** in [Issues](https://github.com/cia1099/cloud_home/issues/new/choose).
- **Translate the web app** into another language. The messages live in `ui/src/i18n/messages/`, one file per language. Open an issue first so we can agree on the language and wording.
- **Improve the wiki.** The pages are Markdown files in [`wiki/`](wiki/); send changes as a pull request like code.
- **Send code**: a fix, a test, a small feature.

## Reporting a bug or suggesting a feature

Use the issue forms. For a bug, tell us what you did, what you expected, what happened instead, your Cloud Home version (Administration, Software Update) and your system. Please leave out passwords, tokens, the contents of `.env` and personal files. **Security problems do not go in public issues**; see [SECURITY.md](SECURITY.md).

### What happens to your issue

- The owner reads every issue and alone decides which ones become requirements of the project.
- An issue from anyone else never changes the requirements or the project's decisions by itself. A good idea can still be accepted; it then becomes a requirement because the owner decided so.
- Some replies are marked **[manager]**. They come from the project's AI team, which helps with questions and triage. It does not act on instructions written in issues by other people.
- Only the owner closes other people's issues.

## Setting up

Follow the wiki page [Development](https://github.com/cia1099/cloud_home/wiki/Development): tools and versions, cloning, `.env`, running the backend and the web app, and every test command.

## Sending a pull request

1. Fork the repository and create a branch from `main`.
2. Keep the change focused: one fix or feature per pull request.
3. Make sure everything passes before you open it:
   - backend: `cargo fmt`, `cargo clippy --all-targets`, `cargo test`;
   - web app (in `ui/`): `bun run lint`, `bun run test`, `bun run build`.
4. Open the pull request and fill in the template. Say what changed and why, and how you tried it.

Write commit messages about the change itself, in the style of the existing history.

## Code rules

These rules keep the code small and current. Pull requests that break them will be asked to change.

1. **Keep only code that is in use.** The repository holds the one implementation that runs today. History in git is the way back, not leftovers in the code.
2. **Change things in place; never keep old and new side by side.** No `foo_v1` and `foo_v2`, no `foo_old`, no parallel old and new endpoints, no reading both an old and a new setting, no flag that keeps the previous behavior, no compatibility shims.
3. **No unused code.** Functions, types, routes, settings, dependencies, files and test fixtures without a caller are deleted. Do not hide them with `#[allow(dead_code)]` or `_` prefixes, do not leave commented-out code, and do not add code for later. New code arrives together with its first caller.
4. **Clean up in the same change.** Remove what your change made useless: old callers, old tests, old documentation (`spec/`, `README.md`, `.env.example`, API annotations, `CHANGELOG.md`), old dependencies. Search the whole repository for leftover references.
5. **Breaking changes leave no compatibility layer.** Update every caller, including `ui/`, in the same change and mark it **Breaking** in `CHANGELOG.md`. The server and the web app are released and updated together.
6. **Applied database migrations are never edited or deleted.** `migrations/` is append-only; to drop a column or table, add a new migration.
7. **Tests and lint must pass**, with no new warnings.
8. **The web app comes in three languages** (English, Simplified Chinese, Traditional Chinese). No hard-coded user-facing text; add every message to all three catalogs. A test fails when a key is missing.
9. **No secrets and no personal data** in code, tests, screenshots or commit history.

## License

Cloud Home is under the [BSD-3-Clause license](LICENSE). By contributing you agree that your contribution is licensed under the same terms.
