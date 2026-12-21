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

Tasks are issues in `Lior3796/humanAI`, shown as cards on the GitHub Project **HumanAI MVP** (project 9, owner `Lior3796`). The human follows the work on that board, so a card must never lag behind the work. Every task has two status markers, and you keep both in step: the issue's `status: …` label (exactly one at a time) and the card's **Status** column on the board.

| When | Label | Board column |
|---|---|---|
| Not started | `status: backlog` or `status: to do` | Backlog / To do |
| You start the task | `status: in progress` | In progress |
| You finish the task (PR open) | `status: in review` | In review |
| The issue is closed | `status: done` | Done |

**The main agent owns the board.** When you delegate a task to a subagent, you (the main agent) move its card: to In progress before you launch the subagent, and to In review once it reports a finished PR. Subagents update the issue label but never change board columns. After each step, check the board, and fix any card in the wrong column.

1. **Start:** before any work, move the issue to `status: in progress` and its card to In progress. The `UserPromptSubmit` hook in `.claude/hooks/start-task.mjs` sets the label when a prompt starts a task ("complete task 1", "work on #3"); check that it did, and move the card yourself.
2. **Finish:** run lint, format check, typecheck, tests and build, and check the result in the browser. Commit, push and watch CI until it is green. Tick each checkbox in the issue only after you have verified that item, comment how each one was verified, then move the issue to `status: in review` and its card to In review. Do not push work that is not done, and do not close the issue yourself.
3. **Pull request:** open a pull request from the task branch into the default branch (`main`) so a human can review the changes. Its description says what changed, how it was verified and anything left for later, and contains `Closes #<n>` so merging it closes the issue. Do not merge it yourself.
4. **Done:** when the issue is closed, the `.github/workflows/issue-status.yml` action sets `status: done` and the project's built-in workflow moves the card to Done. If either did not happen, do it yourself.

Swap labels with `gh issue edit <n> --repo Lior3796/humanAI --remove-label "<old>" --add-label "<new>"`.

Move a card on the board:

```sh
# the card's item id
gh project item-list 9 --owner Lior3796 --limit 200 --format json \
  --jq '.items[] | select(.content.number==<n>) | .id'
# the Status field and its column ids
gh project field-list 9 --owner Lior3796 --format json \
  --jq '.fields[] | select(.name=="Status")'
# set the column
gh project item-edit --project-id PVT_kwHOBJOkQc4BwoAk --id <item-id> \
  --field-id PVTSSF_lAHOBJOkQc4BwoAkzhujgiQ --single-select-option-id <column-id>
```

Column ids: Backlog `62908a3b`, To do `f36a9e2f`, In progress `1b684a5d`, Done `0f26d6f7`. If the column you need is not in this list, or a call fails, list the column ids again with the `field-list` command above.