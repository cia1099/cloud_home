<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# Firebase: “Continue with Google” on the box

*Works today.* Approved by [A-015](https://report.cia1099.cloudns.ch/decisions/#A-015), [A-005](https://report.cia1099.cloudns.ch/decisions/#A-005).

Google sign-in goes through your own Firebase project, so the box needs no secret from Google. You add a Web app in the Firebase console, copy four public values into one file, and enable the Google sign-in method (free, no credit card, about ten minutes).

## Before you start

- A Firebase project (console.firebase.google.com, signed in with your Google account). Use the one you already created for Cloud Home, or create a new one.
- No secret is needed. The four values below are public by design: they are visible in every web page that uses Firebase, so they are safe to keep in a file on the box.
- Do NOT create or download an Admin SDK key (the “service account” file whose name contains `adminsdk`). The box neither needs nor wants it: it checks sign-ins only with Google’s public keys. If you already downloaded one, keep it off the box and out of the repository, and delete it if you do not use it elsewhere.

## Get it from Firebase

### 1. Add a Web app

Open the project, press the gear next to Project overview, then Project settings. On the General tab scroll to “Your apps”.

Press the web icon `</>` (Add app, Web). Give it a nickname such as “Cloud Home” and register it. Leave “Firebase Hosting” unticked, and skip the “install the SDK” step: the box already contains the code.

### 2. Copy the four values

Back in Project settings, under “Your apps”, pick the app and choose Config. Firebase shows a block called `firebaseConfig`. Copy these four fields into the four setting names, and ignore the rest:

```sh
projectId   ->  FIREBASE_PROJECT_ID
apiKey      ->  FIREBASE_API_KEY
authDomain  ->  FIREBASE_AUTH_DOMAIN
appId       ->  FIREBASE_APP_ID
```

The apiKey starts with “AIza”; despite the name it is public, not a secret. The authDomain looks like `<project-id>.firebaseapp.com` and the appId like `1:<digits>:web:<letters and digits>`. The other fields (storageBucket, messagingSenderId, measurementId) are not used: do not add them.

### 3. Turn Google sign-in on

In the left menu choose Build, then Authentication. If you see “Get started”, press it.

Open the Sign-in method tab, choose Google, switch Enable on, pick your own email as the “Project support email”, and save. Firebase creates the Google web client for you; you do not need the Google Cloud console.

### 4. Add the authorized domains

Authentication, Settings tab, Authorized domains, Add domain. Add every address you open the box from, host name only (no https://, no port, no path):

`localhost` (the computer the box runs on), its address on your home network (for example `192.168.1.20`; Firebase accepts an exact IP address, but an address the router hands out automatically can change, so reserve a fixed address for the box in the router or prefer its `.local` name), its name if you use one, and your own domain if you have one. `localhost` and the project’s own `firebaseapp.com` domain are normally listed already.

A page opened from a host that is not on this list cannot sign in: add the exact host you open the box with, an IP address or a name, without the port. Changes in the Firebase console can take a few minutes. A browser that tried before may keep the old settings, so retry in a private window, or clear the site data of `<project>.firebaseapp.com` and of the box’s address. The sign-in screen tells you which host it was opened from when this happens.

## Put it on the box

Use exactly these four lines, replacing each placeholder with the value you copied. No spaces around the equals sign, no quotes. All four or none: if some are set and others missing the box refuses to start, and if none is set Google sign-in simply stays off while password sign-in works as before.

```sh
FIREBASE_PROJECT_ID=<your-project-id>
FIREBASE_API_KEY=<your-web-api-key>
FIREBASE_AUTH_DOMAIN=<your-project-id>.firebaseapp.com
FIREBASE_APP_ID=<your-web-app-id>
```

On an installed box (the normal case) these lines go into the box’s main settings file, `/opt/cloud_home/.env`, which only the service user and root can read. Open it with `sudo nano /opt/cloud_home/.env` (or the editor you use, with `sudo`), add the lines at the end and save. Then restart, because the box reads its settings only when it starts:

**Linux**

```sh
sudo systemctl restart cloud_home
```

**macOS**

```sh
sudo launchctl kickstart -k system/com.cloudhome.server
```

Running from source or while developing instead? Then keep these lines in a small file of their own and load it before you start the box.

Save it in a file only you can read: `~/.config/cloud_home/firebase.env`. Create the folder and lock the file with `mkdir -p ~/.config/cloud_home` then `chmod 600 ~/.config/cloud_home/firebase.env` (mode 600 means “you can read and write it, nobody else can do anything”).

The box reads its settings from its environment when it starts, so load the file first and start the box in the same terminal. Restart it whenever you change the file. (An installed service does not read this file; it reads `/opt/cloud_home/.env`, see above and [Settings files and how to load them](Setup-Env-files).)

```sh
set -a; . ~/.config/cloud_home/firebase.env; set +a
./cloud_home
```

Nothing else goes on the box: no Admin SDK key, no service-account file, no password. The box fetches Google’s public signing keys itself and keeps a copy on disk.

> **Keep it secret.** Never paste a token, secret or key into a chat, a GitHub issue, a report or the repository. Those places are public or kept forever. The only place for it is the file on the box, readable by you alone.

## Check it works

### 1. Ask the box

Open `http://<box-address>:8080/api/v1/auth/providers` in a browser, or use curl. The answer says `"status":"available"` and lists `google`. “off” means the four values were not loaded; “unavailable” means the box could not reach Google’s public keys yet.

```sh
curl http://<box-address>:8080/api/v1/auth/providers
```

### 2. Sign in once

Open the sign-in screen from an address you added as an authorized domain: a “Continue with Google” button appears. Press it, choose your Google account, and you land signed in. If the Google email already belongs to an account on the box (with its email verified), you are signed in to that account. If not, a new account is created under the box’s registration rule (the New Accounts switch on the Administration page: `approval` waits for you to approve it, `open` is active at once, `closed` is refused). See [First run and account approval](First-run-and-account-approval).

Repeat from each address you plan to use, and note which ones work. A real Google sign-in has worked from `http://127.0.0.1:8080` in a private window (owner test, [A-015](https://report.cia1099.cloudns.ch/decisions/#A-015)); other addresses depend on the authorized domains above.

## If it fails

**The box refuses to start with “Firebase 配置不完整：缺少 FIREBASE_…”**

Some of the four values are set and the named one is missing or empty (the message is in Chinese; the name at the end tells you which). Fill it in, or remove all four lines to switch Google sign-in off. Also check you loaded the file with the `set -a` command above, and that there is no space around the equals sign.

**No Google button, and the providers answer says “off”**

The four values were not in the box’s environment when it started. Load the file and restart in the same terminal.

**The providers answer says “unavailable”, or sign-in answers “Google 登录暂时不可用，请改用密码登录”**

The box has no usable copy of Google’s public signing keys yet. Check that it can reach the internet; it retries in the background and the answer turns to “available” by itself. Password sign-in is unaffected meanwhile.

**Pressing “Continue with Google” opens an error page, or the sign-in screen says the address is not an authorized domain (`auth/unauthorized-domain`)**

The address in your browser’s address bar is not in Authorized domains. Add its host name (no port) under Authentication, Settings. This works for an IP address such as 192.168.1.20 as well as for a name. If you just added it, wait a few minutes, then retry in a private window or clear the site data of `<project>.firebaseapp.com` and of the box’s address. Password sign-in works from any address.

**The sign-in screen says the address cannot open the Google window (`auth/operation-not-supported-in-this-environment`)**

The browser or page does not allow the Google window. Retry in a private window, or clear the site data of `<project>.firebaseapp.com` and of the box’s address.

**The sign-in screen says the browser blocked the Google window (`auth/popup-blocked`)**

Allow pop-ups for the box’s address in the browser and press the button again.

**The sign-in screen says Firebase rejected the settings (`auth/invalid-api-key`, `auth/invalid-app-credential`, `auth/configuration-not-found`, `auth/internal-error`)**

One of `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN` and `FIREBASE_APP_ID` does not match the Web app, or the API key is restricted (Google Cloud console, Credentials) to websites that do not include the address you opened the box from. Copy the values again and loosen or correct the restriction, then restart the box.

**The sign-in screen says Google is not switched on (`auth/operation-not-allowed`)**

Google is not switched on under Authentication, Sign-in method. Enable it and save.

**Google sign-in succeeds but the box does not let you in**

The box applies its registration rule to a new Google account: in `approval` mode it waits until you approve it (“The administrator has not approved this account yet”), in `closed` mode it is refused (“This Cloud Home is not accepting new accounts”). If the email already belongs to an account whose address is not verified yet, the box refuses to merge them: sign in with the password and verify the email first.

**The box rejects the sign-in after the popup closes**

The project ID in the file does not match the Firebase project the Web app belongs to, or the box clock is wrong. Compare projectId character for character and check the date and time on the box.

Back to [Setup](Setup).
