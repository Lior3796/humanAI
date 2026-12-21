// Static demo data for the app shell, copied from design/screens/03-dashboard.html.
// Replace with real workspace, user and agent-run data when the backend lands.

export const DEMO_WORKSPACE = "SOLID";

export const DEMO_USER = { name: "ליאור", initial: "ל" };

export const DEMO_PENDING_APPROVALS = 3;

export type ActiveAgent = { id: string; name: string; taskNumber: number };

export const DEMO_ACTIVE_AGENTS: readonly ActiveAgent[] = [
  { id: "research", name: "סוכן מחקר", taskNumber: 142 },
  { id: "content", name: "סוכן תוכן", taskNumber: 151 },
];

/** The demo task used by the placeholder pages' titles. */
export const DEMO_TASK_NUMBER = 142;
