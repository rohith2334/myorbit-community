# MyOrbit Community

MyOrbit brings daily habits, expenses and personal finances together in one private dashboard. Host your own copy on Firebase and sign in from your phone or computer. Each installation has one owner and keeps its records in that owner's Firebase project.

- **Today** lets you check in on habits and quickly record income and spending.
- **Habits** tracks streaks, schedules, goals and progress over time.
- **Expenses and People** covers budgets, reports, split bills and settlements.
- **Accounts and goals** covers accounts, cards, savings and recurring items.
- **Data and settings** exports backups. The app uses INR and Asia/Kolkata for calendar boundaries.

## Install

Get [Git](https://git-scm.com/downloads) and [Node.js 22 or newer](https://nodejs.org/) with npm. Use a Google account with permission to create or manage a Firebase project. Run these commands in a terminal.

```sh
git clone https://github.com/rohith2334/myorbit-community.git
cd myorbit-community
npm ci
npm run setup
```

1. Sign in to Firebase in the browser. The terminal displays the active Google account.
2. Create a new project or choose an existing project **dedicated to this installation**. Deployment replaces the default website and the default database's Firestore rules. Choose a new project if another app uses either.
3. Choose a database location if prompted. Check it carefully before creation.
4. Create a MyOrbit email/password account or sign in to the existing owner account. This is the login you will use in the app. Keep the password in a password manager.
5. Confirm the displayed project and site. When setup finishes, open the printed link and sign in.

Setup uses the bundled Firebase CLI, enables email/password sign-in, configures the web app, builds MyOrbit, and deploys owner-only Firestore rules before Hosting. It never opts into billing. Check [Firebase quotas](https://firebase.google.com/pricing) for your own project. You do not need a service account key, Java or a GitHub fork to install.

**Privacy.** Anyone with the URL can load the sign-in page. Firestore rules limit data access to the configured Firebase user ID and its own records. The web configuration and owner ID are visible in the browser. Keep your Firebase admin access secure. An ignored local file at `.myorbit/installation.json` remembers the target and last successful release. It contains no passwords. Firebase CLI manages its own login session.

## Update

Back up your data in **Data and settings**, then run this from your original clone.

```sh
npm run update
```

Check the release, upgrade notes and target before continuing. This fast-forwards a clean `main` branch, installs locked dependencies and redeploys your saved installation. Your project, owner account and records stay in place. The command skips a release you already deployed. Updates are opt-in.

## Troubleshooting

| Situation | How to continue |
| --- | --- |
| Setup stopped | Complete the console step shown and rerun `npm run setup`. If the account already exists, choose **Sign in**. |
| Firestore API or database unavailable | In the selected project's Firebase console, create the default Firestore Native database in production mode. Retry setup. |
| Wrong Google account | Cancel, run `npx firebase login --reauth`, then retry. |
| Forgot your password | Send a reset email from Firebase Authentication → Users. Keep the original user ID. |
| Interrupted update | Run `npm ci` if dependency installation stopped, then `npm run update`. Hosting and rules are separate deployments. |
| New computer or local edits | Use a clean clone. Select the same dedicated project and web app, and sign in to the **same owner account**. Creating a different account changes which records you can access. |

The installer expects a Git clone of this repository. Keep custom changes in a separate branch or fork. Review [upgrade notes](UPGRADE.md) before merging custom changes.

## Development

Run `npm ci` and copy `.env.example` to `.env.local` for local development. Fill in the Firebase web settings and `VITE_FIREBASE_OWNER_UID` from Authentication → Users. Leave the owner email blank. Cloud Storage is optional. Use a dedicated development project with owner rules installed. Never put admin credentials in browser settings. Use `npm run setup` for deployment because the checked-in rules are a template.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run lint` | Check code quality |
| `npm test` | Run unit and interface tests |
| `npm run test:installer` | Exercise setup, production build and Git updates locally |
| `npm run test:rules` | Test access in the Firestore emulator with Java 21+ |
| `npm run build` | Build the static site in `dist/` |

See the [MIT license](LICENSE).
