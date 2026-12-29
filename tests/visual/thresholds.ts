// Largest share of pixels of each screen that may differ from design/screenshots:
// what a clean seed measured in CI when this was set (issue #20), plus about one
// point for rendering noise. What is left is mostly text anti-aliasing and
// native form controls. 08 is high for a known reason: the app keeps the
// sidebar behind the dialog and the dialog is taller than in the design.
// Lower a limit when a screen gets closer to the design.
export const MAX_DIFF = {
  "01-auth": 0.060,
  "02-onboarding": 0.036,
  "03-dashboard": 0.050,
  "04-projects": 0.038,
  "05-board-kanban": 0.035,
  "06-board-list": 0.043,
  "07-task-detail": 0.060,
  "08-create-agent": 0.210,
  "09-agent-run": 0.055,
  "10-agent-tree": 0.034,
  "11-approvals": 0.035,
  "12-agents": 0.041,
  "13-settings": 0.035,
  "14-profile": 0.028,
};
