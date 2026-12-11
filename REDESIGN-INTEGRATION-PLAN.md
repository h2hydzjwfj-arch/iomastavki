# IOMASTAVKA redesign — integration audit

Status: initial repository map, 2026-12-11.
Base: `v138-clean`.
Working branch: `redesign/integration-2026-12-11`.

## Safety boundaries

- Production branch `v138-clean` is read-only during this phase.
- No production deployment, database migration, data rewrite, secrets change, or live API mutation.
- The existing `concept/premium-home-2026-12` branch and PR #67 remain a visual prototype; its `design-preview/index.html` is not the production application.
- New interface work must be validated on an isolated preview before any production switch.

## Confirmed architecture from repository source

### Runtime and server
- Node.js 20+, Express entry point: `server.js`.
- The server configures security headers/CSP, request limits, guards, resilience handling, and API routes.
- `portal.js` wires the authenticated portal, roles, CRM modules, logistics, robot/knowledge, journal, and related services.
- `cloud.js` implements private Supabase Storage persistence; the project architecture document identifies portal state, rates, and agents as stored there.
- `security.js`, `guard.js`, `sentinel.js`, and `resilience.js` are critical infrastructure and must not be bypassed by the redesign.

### Browser application
- `index.html` is the existing application shell.
- `pages.js` and `pages-ui.js` manage the single-page section navigation and browser back behavior.
- The current application loads many dedicated modules for home, calculator, tracking, tools, portal, maps, translations, CRM, ETрН, reminders, and the assistant.
- The architecture document distinguishes public browser modules from admin-only modules. Server-side access restrictions must remain authoritative; hiding a menu item is not security.

### Assistant and learning/memory
- `assistant.js` contains shared conversation behavior used by the website assistant and Telegram bot.
- `knowledge.js` manages learned rules/knowledge, including creating, approving, revising, archiving, and role-aware context.
- `assistant-memory.js` stores versioned knowledge records in the shared store, with visibility levels and admin approval.
- `tgbot.js` is the Telegram integration and shares the knowledge system with the site assistant.
- `ai-providers.js` explicitly restricts model routing to configured free providers; the redesign must not change provider policy or expose credentials.

### Existing verification
- `package.json` defines a Node test suite covering assistant memory, AI, portal, CRM, security, ETрН, documents, estimates, reminders, and other critical subsystems.
- The repository also documents browser end-to-end testing. These checks should be run before and after any integration change where the execution environment permits.

## Integration strategy

1. Map the actual navigation/state lifecycle in `pages.js`, `pages-ui.js`, `app.js`, and `index.html`.
2. Inventory the real API contracts used by each visible section. Do not substitute mock values or invent endpoint behavior.
3. Map role-based visibility and server authorization for guest, client, staff, and admin flows.
4. Identify persistent state boundaries and assistant knowledge lifecycle; preserve storage schema and existing data.
5. Integrate the visual system incrementally into the existing shell. Preserve existing section IDs, data attributes, event hooks, and module load order unless a verified migration is designed.
6. Add shared navigation and page transition behavior only after understanding the existing navigation lifecycle. Respect `prefers-reduced-motion`, preserve browser history and form state, and avoid blocking interaction.
7. Validate each section against real API responses and run relevant automated tests.
8. Deploy only to an isolated preview service/branch. Production deployment requires a separate explicit approval.

## First implementation milestone

No functional application files are changed by this audit commit. The next code milestone is a navigation and shell integration spike on this branch, with a small, reversible diff and tests. It must not replace the production `index.html` wholesale or touch server-side data and assistant modules.
