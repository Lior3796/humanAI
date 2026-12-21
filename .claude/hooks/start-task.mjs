// UserPromptSubmit hook: when a prompt starts a task ("complete task 1",
// "start task #3", "work on issue 5", "התחל משימה 2"), move that GitHub issue
// to the "status: in progress" label. Never blocks the prompt.
import { execFileSync } from "node:child_process";

const STATUS_PREFIX = "status: ";
const IN_PROGRESS = "status: in progress";
const DONE = "status: done";

const START =
  /\b(?:start|begin|complete|finish|do|work on|pick up|continue|implement|build)\s+(?:on\s+)?(?:the\s+)?(?:task|issue|ticket)?\s*#?(\d+)\b/i;
const START_HE =
  /(?:התחל|תתחיל|בצע|תבצע|עבוד על|תעבוד על|השלם|תשלים|סיים|תסיים)\s+(?:את\s+)?(?:משימה|טסק|איסיו)?\s*#?(\d+)/;

const gh = (args) =>
  execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

function repoFromOrigin() {
  const url = execFileSync("git", ["remote", "get-url", "origin"], {
    encoding: "utf8",
  }).trim();
  const m = url.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/);
  if (!m) throw new Error(`origin is not a GitHub repo: ${url}`);
  return m[1];
}

function reply(message) {
  process.stdout.write(
    JSON.stringify({
      systemMessage: message,
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext: message,
      },
    }),
  );
}

let input = "";
for await (const chunk of process.stdin) input += chunk;

try {
  const prompt = String(JSON.parse(input || "{}").prompt ?? "");
  // Ignore harness/agent notifications (e.g. a finished subagent's report):
  // only a message typed by the user starts a task.
  if (
    /<task-notification>|\[SYSTEM NOTIFICATION|<agent-message\b|<cross-session-message\b|^\s*Another Claude session sent a message/.test(
      prompt,
    )
  ) {
    process.exit(0);
  }
  const number = (prompt.match(START) ?? prompt.match(START_HE))?.[1];
  if (!number) process.exit(0);

  const repo = repoFromOrigin();
  const issue = JSON.parse(
    gh(["issue", "view", number, "--repo", repo, "--json", "state,title,labels"]),
  );
  const labels = issue.labels.map((l) => l.name);

  if (issue.state !== "OPEN") process.exit(0);
  if (labels.includes(IN_PROGRESS) || labels.includes(DONE)) process.exit(0);

  const args = ["issue", "edit", number, "--repo", repo, "--add-label", IN_PROGRESS];
  for (const label of labels.filter((l) => l.startsWith(STATUS_PREFIX))) {
    args.push("--remove-label", label);
  }
  gh(args);
  reply(`Issue #${number} "${issue.title}" moved to "${IN_PROGRESS}".`);
} catch (error) {
  // Report, but never block the user's prompt.
  reply(`start-task hook: could not update the issue status (${error.message.split("\n")[0]}).`);
}
