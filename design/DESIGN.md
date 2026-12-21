# HumanAI design (v3: lime + Frank Ruhl Libre)

This folder is the single source of truth for how HumanAI looks. Every screen and component in the app is built 1:1 from it.

- Live design canvas (all versions): https://claude.ai/artifact/6QwNVvDWxHX7QD48fSuppm (page "v3")
- Live design system: https://claude.ai/artifact/Nbt1MAsqWeXkPpRFWBKpuH
- Product spec (Hebrew): https://docs.google.com/document/d/1VZ2YYVcXl2CaTcX2RhUWTlgmkfhx-eGWM0PGtkuRlso/edit

## What is in this folder

| Path | What it is | How to use it |
|---|---|---|
| `screens/NN-name.html` | The exact HTML and CSS of each screen, 1440px wide, RTL | The reference for structure, spacing, sizes and copy. Read the markup and the `<style>` block; the numbers in it are the spec. |
| `screenshots/NN-name.png` | A render of each screen | Look at it before building and compare your result with it after. |
| `tokens.json` | Every token: colours (light and dark), type, spacing, radius | The source. Never invent a value that is not here. |
| `tokens.css` | The same tokens as CSS variables | Import once in the app's global CSS. |

## Screen map

| # | Screen | Reference | Route |
|---|---|---|---|
| 1 | Sign up and sign in | `screens/01-auth.html` | `/login`, `/signup` |
| 2 | Onboarding | `screens/02-onboarding.html` | `/onboarding` |
| 3 | Main dashboard | `screens/03-dashboard.html` | `/` |
| 4 | Projects list | `screens/04-projects.html` | `/projects` |
| 5 | Kanban board | `screens/05-board-kanban.html` | `/projects/[id]/board` |
| 6 | List view | `screens/06-board-list.html` | `/projects/[id]/list` |
| 7 | Task detail (drawer) | `screens/07-task-detail.html` | `/tasks/[id]` |
| 8 | Create agent wizard (modal) | `screens/08-create-agent.html` | `/tasks/[id]/agent/new` |
| 9 | Agent run view | `screens/09-agent-run.html` | `/runs/[id]` |
| 10 | Agent tree | `screens/10-agent-tree.html` | `/tasks/[id]/agents` |
| 11 | Approvals queue | `screens/11-approvals.html` | `/approvals` |
| 12 | Agents management | `screens/12-agents.html` | `/agents` |
| 13 | Workspace settings | `screens/13-settings.html` | `/settings` |
| 14 | Profile and notifications | `screens/14-profile.html` | `/profile` |

## The rules

1. **Black, white and one breaking colour.** `signal` (#C6F432 lime) means AI. Use it only as a fill: agent avatars, agent chips, a live run, and at most one main button per screen. Text on it is `on-signal` black. Never lime text on white.
2. **Humans are circles, agents are rounded squares.** Human avatar: `radius-pill`, black or grey. Agent avatar: `radius-sm`, on `signal`, with the label "AI".
3. **Borders, not shadows.** Cards: `surface-raised` + 1px `line` border + `radius-md`. Only modals and drawers get a shadow.
4. **The sidebar (`chrome`) is always black**, in both themes.
5. `danger` is the only other colour: errors, rejected approvals, over budget.
6. **Type.** Headings and display: Frank Ruhl Libre 900 (`--font-display`). All UI and body text: Assistant (`--font-sans`). Logs, tool names, costs and IDs: IBM Plex Mono (`--font-mono`).
7. **RTL first.** `<html lang="he" dir="rtl">`. Use logical CSS (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`), never `left`/`right`, so LTR also works.
8. **Icons.** Lucide, 1.5px stroke, 16 to 20px, `ink` or `muted`. No emoji.
9. **Copy.** Short, verb first ("צור סוכן", "אשר", "עצור ריצה"). Every agent action shows its cost in dollars.

## Components to extract (shared across screens)

These classes in the screen files are the component inventory. Build each once in `components/ui/` and reuse it everywhere.

| Class in screens | Component | Notes |
|---|---|---|
| `.btn`, `.btn-ink`, `.btn-signal` | `Button` variants `default`, `primary` (black), `ai` (lime) | min-height 40, radius-md, 14px/500 |
| `.chip`, `.chip-ai`, `.chip-ink` | `Badge` / `StatusChip` | height 24, radius-sm, 12px/500 |
| `.av`, `.av-ai` | `Avatar` with `kind="human" \| "agent"` | 28px; circle vs rounded square |
| `.card` | `Card` | border, radius-md, no shadow |
| `.field`, `.lbl` | `Input`, `Label` | min-height 44, radius-sm |
| `.nav`, `.nav-on` | `SidebarNavItem` | inside the black `Sidebar` |
| `.th`, `.td` | `DataTable` head and cell | header on `surface` |
| `.mono` | `Mono` text / cost display | IBM Plex Mono |

Larger shared pieces: `AppShell` (black sidebar on the right + top bar with title, breadcrumb, search, bell, main action), `TaskCard`, `KanbanColumn`, `AgentRunCard` (the black card with progress), `RunLog`, `AgentTreeNode`, `ApprovalItem`, `StatCard`.

## Component screenshots

`design/components/*.png` are cut from the screens (2x). Use them next to the screen HTML when you build a component: button, button-signal, badge, avatar, field, app-shell-sidebar, stat-card, task-card, kanban-column, data-table, agent-run-card, agent-form, run-log, usage-card, subagents-list, agent-tree-node, approval-item.
