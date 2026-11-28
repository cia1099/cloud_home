# Security policy

## Reporting a vulnerability

**Please do not open a public issue, pull request or discussion for a security problem.** Report it privately instead:

1. Open the repository's **Security** tab on GitHub and choose **Report a vulnerability** (private vulnerability reporting), or go straight to <https://github.com/cia1099/cloud_home/security/advisories/new>.
2. Describe what you found, how to reproduce it, which version you tested (Administration, Software Update shows it), and what an attacker could do with it.
3. Leave out real personal data. If you need to show an exploit, use a throwaway installation.

You will get an answer as soon as the maintainers can read your report. Cloud Home is a pre-release project run by a small team, so please allow a few days. We will tell you when the problem is fixed and, if you wish, credit you in the release notes.

## What is in scope

The Cloud Home program, its web app, the installers in `packaging/`, and the update mechanism (signature checks, rollback). Examples: reading or changing another person's files, getting around account approval, tampering with an update, leaking secrets through logs or chat messages.

Out of scope: weaknesses of the network or reverse proxy you run in front of it, attacks that need access to the machine or the drive, and problems in third-party services such as Telegram.

## Supported versions

Cloud Home is pre-release. Fixes go into the newest release, and the box updates itself to it; older versions are not patched separately.

## Good practice when you run it

Use a long random `JWT_SECRET`, set an `ADMIN_PASSWORD` only if you need the administrator features, keep `.env` readable by the service user only, serve it over HTTPS if it is reachable from the internet, and keep the box updated.
