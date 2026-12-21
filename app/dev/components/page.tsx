import { Bell, Play, Plus } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";

export const metadata: Metadata = { title: "Components · HumanAI" };

// Development preview of every base component variant. Each block mirrors the
// spot in design/screens that design/components/*.png was cut from, so the
// Playwright comparison in tests/visual can screenshot them one by one.
const taskId = 150;

export default function ComponentsPreview() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className="flex flex-col gap-8 p-8">
      <h1 className="text-h1">קומפוננטות בסיס</h1>

      <section className="flex flex-col gap-4">
        <h2 className="text-h2">Button</h2>
        <div data-preview="button" className="w-100 p-px">
          <Button variant="ink" size="lg" className="w-full">
            כניסה
          </Button>
        </div>
        <div data-preview="button-signal" className="w-fit p-px">
          <Button variant="signal">
            <Play aria-hidden="true" strokeWidth={1.5} />
            לצפייה בריצה
          </Button>
        </div>
        <div data-preview="button-all" className="flex flex-wrap gap-3">
          <Button>תצוגת רשימה</Button>
          <Button variant="ink">
            <Plus aria-hidden="true" strokeWidth={1.5} />
            משימה חדשה
          </Button>
          <Button variant="signal">צור והפעל סוכן</Button>
          <Button size="icon" aria-label="התראות">
            <Bell aria-hidden="true" strokeWidth={1.5} />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="הוספת משימה">
            <Plus aria-hidden="true" strokeWidth={1.5} />
          </Button>
          <Button disabled>מושבת</Button>
          <Button variant="ink" disabled>
            מושבת
          </Button>
          <Button variant="signal" disabled>
            מושבת
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-h2">Badge</h2>
        <div
          data-preview="badge"
          className="flex w-fit items-center gap-2 px-3 py-3"
        >
          <Badge variant="ai" className="h-5">
            3
          </Badge>
          <Badge variant="ink">כולם</Badge>
          <Badge>רק אנשים</Badge>
          <Badge variant="ai">רק סוכנים</Badge>
          <Badge>שלי</Badge>
          <Badge>מחכה להתחלה</Badge>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-h2">Avatar</h2>
        <div
          data-preview="avatar"
          className="flex w-fit items-center gap-3 px-3 py-3"
        >
          <Avatar name="ליאור" tone="light" />
          <Avatar kind="agent" size="sm" />
        </div>
        <div className="flex items-center gap-3">
          <Avatar name="ליאור" />
          <Avatar name="דנה" tone="light" className="border border-line" />
          <Avatar kind="agent" />
          <Avatar kind="agent" size="sm" />
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-h2">Field</h2>
        <div data-preview="field" className="w-100">
          <Field
            id="em"
            label="אימייל"
            type="email"
            placeholder="name@company.com"
            dir="ltr"
          />
        </div>
        <div className="flex w-100 flex-col gap-4">
          <Field
            id="pw"
            label="סיסמה"
            labelAction={<a href="#">שכחתי סיסמה</a>}
            type="password"
            placeholder="••••••••"
          />
          <Field id="err" label="שם" defaultValue="x" error="השם קצר מדי" />
          <Field id="off" label="מושבת" disabled placeholder="לא זמין" />
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-h2">Card</h2>
        <div data-preview="task-card" className="w-62.5">
          <Card className="flex flex-col gap-2.5 p-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-label font-normal text-muted">
                #{taskId}
              </span>
              <Avatar name="ליאור" />
            </div>
            <div className="text-body font-medium">שיחת היכרות עם ספק</div>
          </Card>
        </div>
      </section>
    </main>
  );
}
