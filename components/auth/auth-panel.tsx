import { Bot } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

/** Demo activity on the auth screen, as in design/screens/01-auth.html. */
const ACTIVITY = [
  { id: 1, who: "human", text: "דנה פתחה משימה: מחקר מתחרים" },
  { id: 2, who: "agent", text: "סוכן מחקר יצר 3 סוכני משנה", running: true },
  { id: 3, who: "human", text: "דנה אישרה את הדוח והמשימה נסגרה" },
] as const;

/** The black (`chrome`) half of the sign-in screen. */
export function AuthPanel() {
  return (
    <section className="box-border flex grow basis-130 flex-col justify-between gap-10 bg-chrome p-14 text-chrome-ink">
      <div className="flex items-center gap-2.5">
        <span className="inline-flex size-7 items-center justify-center rounded-sm bg-signal text-on-signal">
          <Bot aria-hidden size={18} strokeWidth={1.5} />
        </span>
        <span className="font-sans text-h2 font-extrabold">HumanAI</span>
      </div>

      <div className="flex max-w-120 flex-col gap-6">
        <h2 className="m-0 text-display">
          אנשים וסוכני AI.
          <br />
          לוח אחד.
        </h2>
        <p className="m-0 text-body text-chrome-ink/80">
          כל משימה יכולה לקבל סוכן משלה. הסוכן מפרק, מבצע ומחכה לאישור שלך לפני
          שהוא סוגר.
        </p>
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {ACTIVITY.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-3 rounded-md border border-chrome-ink/12 bg-chrome-ink/6 p-3"
            >
              {item.who === "agent" ? (
                <Avatar kind="agent" name="סוכן מחקר" />
              ) : (
                <Avatar kind="human" tone="light" name="דנה" />
              )}
              <span className="flex-1 text-body">{item.text}</span>
              {"running" in item ? <Badge variant="ai">רץ</Badge> : null}
            </li>
          ))}
        </ul>
      </div>

      <div className="text-small text-chrome-muted">© HumanAI</div>
    </section>
  );
}
