# HumanAI

A task manager (like Jira / ClickUp) where people and AI agents work on the same board. Any task can get an AI agent, and an agent can spawn sub-agents.

## Design is the source of truth

All UI work follows `design/`. Before you create or change any screen, page, layout or component:

1. Read `design/DESIGN.md` (rules, screen map, component inventory).
2. Find the screen in the screen map. Read its `design/screens/NN-name.html` and look at `design/screenshots/NN-name.png`.
3. Build it 1:1: same structure, copy, sizes, spacing and colours. Take every value from `design/tokens.json` / `design/tokens.css`; never invent a colour, font, radius or spacing.
4. Reuse the components in `components/ui/` first. If one is missing, build it once there from the component inventory in `DESIGN.md`.
5. When done, compare your result with the screenshot and fix differences.

For a full screen or component build, use the `build-from-design` skill (`.claude/skills/build-from-design/SKILL.md`).

If the design and a request conflict, follow the request and say which part of the design you changed. Do not edit files in `design/` unless asked.

## Stack (planned)

Next.js (App Router) + TypeScript, Tailwind CSS + shadcn/ui, dnd-kit, React Flow, TanStack Query, Zustand, Zod; Supabase (Postgres, Auth, Realtime, pgvector) with Drizzle; Vercel AI SDK over OpenRouter; Inngest for agent runs. Tests: Vitest, React Testing Library, Playwright.

## Github

Each branch should have the name of the relevant task according to the Github projects tasks.
Make sure the UI matches to the ui in the task before you submit your work.

### Task status

Tasks are issues in `Lior3796/humanAI`. Their status is a label, and an issue has exactly one `status: …` label at a time. Move it as you work:

| When | Status label |
|---|---|
| Not started | `status: backlog` or `status: to do` |
| You start the task | `status: in progress` |
| You finish the task | `status: in review` |
| The issue is closed | `status: done` |

1. **Start:** before any work, move the issue to `status: in progress`. The `UserPromptSubmit` hook in `.claude/hooks/start-task.mjs` does this when a prompt starts a task ("complete task 1", "work on #3"); if it did not, do it yourself.
2. **Finish:** run lint, format check, typecheck, tests and build, and check the result in the browser. Commit, push and watch CI until it is green. Tick each checkbox in the issue only after you have verified that item, comment how each one was verified, then move the issue to `status: in review`. Do not push work that is not done, and do not close the issue yourself.
3. **Pull request:** open a pull request from the task branch into the default branch so a human can review the changes. Its description says what changed, how it was verified and anything left for later, and contains `Closes #<n>` so merging it closes the issue. Do not merge it yourself.
4. **Done:** when the issue is closed, the `.github/workflows/issue-status.yml` action moves it to `status: done`. If it did not, do it yourself.

Swap labels with `gh issue edit <n> --repo Lior3796/humanAI --remove-label "<old>" --add-label "<new>"`.