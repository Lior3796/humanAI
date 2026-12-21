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
