# Owner improvement requests after testing v0.4.0-rc.2 on Ubuntu (2026-12-20)

Verbatim copy of the owner's `improvement.md` (repo root, untracked), moved here by the manager on 2026-12-20. Mapped to SPEC.md rows: item 1 → R-110, item 2 → R-111, item 3 → R-112, item 4 → R-113, item 5 → R-114, item 6 → R-115.

---

# Cloud Home – Improvement Requirements

### 1. Registration Mode Configuration

The `install.sh` script should generate the `.env` file at `/opt/cloud_home/.env` with `REGISTRATION_MODE=open` by default.

When I installed Cloud Home for the first time, I was unable to approve the first user after completing the registration process. I believe the installation script should automatically configure the registration mode as `open`, allowing the first user to register and access the web application successfully without requiring manual approval.

### 2. Move the System Upgrade Page Out of the Admin Page

The Cloud Home system upgrade page should be moved to a separate page instead of being part of the admin page.

All members should be authorized to access the system upgrade functionality. We can add a new item, such as "System Update", to the navigation drawer so that every member can easily access it.

### 3. Redesign the Admin Page for User and Storage Management

I couldn't find the user deletion functionality on the admin page.

I remember that the backend already provides functions for deleting members and checking how much storage each user occupies.

I think we should redesign the admin page to provide better user and storage management. Administrators should be able to monitor each user's storage usage and manage user accounts, including deleting members.

### 4. Improve Multiple File Download Behavior

Currently, when downloading multiple files, the web application automatically compresses them into a `.zip` or `.tar.gz` archive.

I don't think this is a good approach for every situation. For example, when I tried to download two files using my phone, the web application packaged them into an archive. However, I couldn't easily extract the archive on my phone.

I suggest changing the download behavior as follows:

- If the total size of the selected files exceeds a certain threshold (e.g., 1 GB), automatically package them into a `.zip` or `.tar.gz` archive.
- Otherwise, download the selected files individually using asynchronous or concurrent download requests.

This would provide a better mobile experience and allow users to open downloaded files directly without having to extract an archive.

### 5. Fix the Google Maps Display Issue

There is a bug with Google Maps in the web application.

Currently, Google Maps does not display correctly when I first open the map. I have to switch to AMap and then switch back to Google Maps before it displays properly.

If this issue cannot be fixed, I suggest setting AMap as the default map provider in the web application.

The initial map also fails to display correctly in photo mode. This issue should be investigated as well.

### 6. Consolidate Map Configuration into the Main Environment File

I don't understand why the `maps.env` configuration file needs to be stored in a separate location instead of using the main environment file at `/opt/cloud_home/.env`.

Other configurations, such as Firebase and chat application settings, can already be stored in the main `.env` file.

During my initial installation and configuration, I found it difficult to locate and configure the map settings separately.

I suggest consolidating the map configuration into `/opt/cloud_home/.env` so that all application settings can be managed in one place.