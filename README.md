# PULSE Delivery Board

This is the board we use to track the PULSE project at Capitabel. It has four screens:

- **Roadmap & Milestones:** a timeline of scheduled tasks, with what's coming up and what's late.
- **Backlog:** unfinished work that isn't in the current sprint.
- **Active Work:** the current sprint, from To Do through to Done.
- **Ideas triage:** a place to park ideas until we decide whether to build them.

Each task also has its own discussion, so decisions stay next to the work.

The app began as a Claude artifact and was moved into a normal web project. It's written in plain JavaScript (no React or other framework) and built with Vite. Firebase handles sign-in and stores the data.

## What you need

- **Node.js.** Version 24.15 or newer is a safe choice (22.22.2 or newer on version 22 also works). Check yours with `node -v`.
- **A Firebase project**, if you want a shared board. You don't need one just to try the app.
- **Java 21 or newer**, only if you want to run the database rules tests.

## Running it on your computer

```bash
npm install
npm run dev
```

Open the address shown in the terminal, usually http://localhost:5173.

The app can run in two ways:

| Mode | When you get it | Where changes are saved |
|---|---|---|
| **Local mode** | No Firebase settings, or `VITE_BACKEND=local` | Only in your browser |
| **Firebase mode** | Firebase settings filled in | In Firestore, shared with your team |

Local mode starts with made-up sample tasks. You can load another data file with **Import data**, download your work with **Export data**, and go back with **Reset to original**.

## Settings

Your settings live in a file called `.env.local` in this folder. It isn't in the repository, so on a new computer you create it yourself: copy `.env.example`, rename the copy to `.env.local` and fill it in. Restart `npm run dev` after changing it.

| Setting | What it's for |
|---|---|
| `VITE_BACKEND` | `firebase` or `local` |
| `VITE_FIREBASE_...` (six settings) | Which Firebase project the app talks to |
| `VITE_OWNER_EMAILS` | The **permanent owners**. Separate several with commas. |
| `FIREBASE_SERVICE_ACCOUNT` | **Secret.** The service account key, used only by the server |
| `GOOGLE_APPLICATION_CREDENTIALS` | Instead of the line above: the path to the key file |
| `APP_URL` | Optional. The app's address, offered as a link after someone sets a password |

Anything that starts with `VITE_` ends up in the website, where anyone can read it. That's expected for the Firebase web settings. **Never give a secret a name that starts with `VITE_`.**

## Setting up Firebase

1. Create a project at [console.firebase.google.com](https://console.firebase.google.com). The free Spark plan is enough to start.
2. Create a **Firestore** database in **production mode**. Pick the location carefully, because you can't simply change it later.
3. In **Authentication**, turn on **Email/Password** (leave "Email link" off) and turn off any other sign-in methods.
4. Still in Authentication, go to **Settings → User actions** and turn off **Enable create (sign-up)**. People should only join by invitation. Check the password policy while you're there.
5. In **Project settings**, add a web app and copy its values into `.env.local`.
6. Put your own email in `VITE_OWNER_EMAILS`.
7. Publish the database rules and index:

   ```bash
   npx firebase login
   npx firebase use --add
   npm run deploy:rules
   ```

8. As the owner, you need a password. If your email isn't listed under **Authentication → Users**, add it there. Then use **Forgot password?** on the app's sign-in screen.

When you first sign in to an empty board, the app asks for a data file. Choose it, check the number of tasks and sprints it shows, and then import. It only offers this while the board is empty.

## Team invitations

Only owners can add people. In the app, open **Team access**, enter an email, choose a role and click **Add and invite**. The person gets an email for setting their own password (it's Firebase's password reset email, so it may look like one). Send them the app address too. You never see their password.

This needs a small piece of server code (the `server/` folder), because creating accounts shouldn't be possible from the browser. To make it work:

1. In Firebase, go to **Project settings → Service accounts** and generate a new private key.
2. On your computer, save the file somewhere **outside this folder** and set `GOOGLE_APPLICATION_CREDENTIALS` to its path. You can paste the whole key into `FIREBASE_SERVICE_ACCOUNT` instead (one line, in single quotes), but the file is safer.
3. On your web host, use `FIREBASE_SERVICE_ACCOUNT` (see below).

> **Treat that key like the master password.** It gives full access to your project's data and users. Don't commit it, email it, paste it into a chat or show it in a screenshot. If it ever leaks, delete it in Google Cloud and create a new one.

Good to know:

- If you invite an email that already has an account but isn't on the team, its password is replaced and it's signed out. This stops someone who registered the address earlier from getting in.
- Removing someone takes away their access and disables their account. If the account can't be disabled, the app tells you. A saved copy of the board may stay in the browser on their device.
- You have to wait a minute before resending an invite. Firebase also limits how many emails it sends, and they can land in spam.

## Roles

**All owners have the same rights**, including giving and removing Owner access in **Team access**. An owner listed in `VITE_OWNER_EMAILS` is permanent and can't be removed from inside the app. Nobody can change or remove their own access.

| | Viewer | Contributor | Editor | Owner |
|---|:-:|:-:|:-:|:-:|
| See the board | ✅ | ✅ | ✅ | ✅ |
| Create, edit and move tasks | | ✅ | ✅ | ✅ |
| Add and triage ideas, write comments | | ✅ | ✅ | ✅ |
| Delete their own comments | | ✅ | ✅ | ✅ |
| Delete tasks and anyone's comments | | | ✅ | ✅ |
| Change the current sprint and work limit | | | ✅ | ✅ |
| Import and export data in the app | | | ✅ | ✅ |
| Manage the team | | | | ✅ |
| Add, rename and delete epics | | | | ✅ |

Anyone who can see the board can also copy what's on it, so only invite people who are allowed to see the data.

## Putting it online with Render

The app runs on Render as one **Web Service** (not a Static Site, because invitations need the server).

1. Push this folder to a **private** GitHub repository using Git. Don't drag the files onto GitHub's website, because that skips the list of files Git is told to ignore.
2. In Render, create a **Web Service** from the repository, with these settings:

   | Setting | Value |
   |---|---|
   | Language | Node |
   | Branch | `main` |
   | Root Directory | leave empty |
   | Build Command | `npm ci --include=dev && npm run build` |
   | Start Command | `npm start` |

3. Add these environment variables one by one: `VITE_BACKEND`, the six `VITE_FIREBASE_...` settings, `VITE_OWNER_EMAILS` and `FIREBASE_SERVICE_ACCOUNT`. For the last one, paste the key from `{` to `}` without any quotes around it.
4. Deploy.
5. In Firebase, add the new web address (without `https://`) under **Authentication → Settings → Authorised domains**.
6. Add `APP_URL` in Render with the full address, and redeploy.
7. On the live site, test the owner sign-in, then invite one test address and check what it can and can't do. Do this before sharing the app with your team.

`VITE_` settings are built into the website, so rebuild and redeploy after changing one. If auto-deploy is on, **every push to `main` updates the live site**, so test first.

Free instances go to sleep when idle and are slow to wake. Render says they aren't meant for production, so use a paid instance for the team. Check Render's current prices and terms.

### Using Vercel instead

`api/team.js` and `vercel.json` let the same code run on Vercel, with the same environment variables. Check that your Vercel plan allows company use. Other hosts either need to run `npm start` as a Node server, or need their own small adapter.

## Testing

```bash
npm test              # quick tests, no Firebase needed
npm run test:e2e      # clicks through the app in a browser, using local mode
npm run test:rules    # checks the database rules on a local emulator (needs Java 21+)
npm run build         # makes the production build in dist/
npm start             # serves that build the way Render does
```

For the browser tests, install the test browser once with `npx playwright install chromium`. To use the Chrome you already have, set `PW_CHROME_PATH` to its location instead. In PowerShell:

```powershell
$env:PW_CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

The rules tests download a Firestore emulator the first time. They use made-up data, not your real database. They also rewrite `firebase/firestore.rules` with a test owner, so run `npm run rules:build` afterwards.

## Keeping data private

- The real task data is **not** part of the app. The only data built into the website is the made-up sample in `src/data/sample-board.json`.
- If you keep a data file here, put it in `private-data/`. Git ignores that folder, so keep your own secure backup. The folder isn't encrypted, so leave it out if you zip or share the project.
- Don't import real data from the code or copy it into `src/` or `public/`. Anything built into the site can be downloaded without signing in.
- Epic names, task owner names and the page heading *are* part of the code (`src/config/constants.js` and `index.html`), so anyone who can load the site can see them.

## Epics

Owners can change epics in the app with **Manage epics** (in local mode it's always available).

- **Add:** the new epic appears in the task form, the Backlog filter and the Roadmap.
- **Edit:** click Edit, change the name and click Rename. Its tasks are updated at the same time. Click Edit also to see the tasks under the epic, and select one to edit it.
- **Delete:** you choose another epic and its tasks move there. No task is deleted, and the last epic can't be removed.

The list is stored in the `config/epics` document. Until someone changes it, the board uses the built-in list in `src/config/constants.js`.

## Changing the other lists

Owners, statuses, priorities, task types and idea sources are in `src/config/constants.js`. The database rules only accept the values in these lists, so after changing them run `npm run deploy:rules` again. Sprints are stored as data, in the `config/board` document.

## Known limitations

It's worth knowing these before relying on the board:

- Change epics one person at a time. If two owners edit the list at the same moment, one change can overwrite the other. A task saved in an old epic during a rename stays visible on the Roadmap under the old name until you move it.
- The "In Progress" limit is checked by the app, not the database. It can be bypassed, or exceeded if two people move tasks at the same moment.
- There's no history of who changed what, and no automatic backup. Export the data regularly.
- If two people move the same task, the later move wins. When saving the task panel, the app does stop you from overwriting someone else's change to the same field.
- The database checks that dates are written correctly, but not that they're real calendar dates or that a sprint exists. It also doesn't check that a comment count matches the comments.
- A backup containing other people's comments can't be restored with the in-app import.
- The browser keeps an offline copy of the board, which matters on shared computers.
- Saving a task panel and adding or deleting comments need an internet connection.
- `npm audit` reports some package warnings that haven't been resolved. Review them before going live, and don't run `npm audit fix --force` without checking what it will change.

## Where things are

```
server/              invitation logic and the web server used by `npm start`
api/team.js          the same invitations as a Vercel function
src/pages/           the four screens
src/components/      task panel, sign-in, team access, import
src/services/        Firebase, local mode, saving and export
src/config/          lists and settings
src/utils/           small helpers
src/styles/          styling
firebase/            database rules template and index
scripts/             builds the rules file with your owner email
tests/               unit, browser and rules tests
```

To change the database rules, edit `firebase/firestore.rules.template`. The `firebase/firestore.rules` file is generated from it.
