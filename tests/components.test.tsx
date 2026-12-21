// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// The app is RTL first: every component is rendered inside dir="rtl".
function renderRtl(ui: ReactElement) {
  return render(<div dir="rtl">{ui}</div>);
}

const classes = (el: Element) => el.className.split(/\s+/);
const hasSignal = (el: Element) => /\bsignal\b/.test(el.className);

afterEach(cleanup);

describe("Button", () => {
  it("default: white with a line border, 40px tall, radius-md", () => {
    renderRtl(<Button>תצוגת רשימה</Button>);
    const btn = screen.getByRole("button", { name: "תצוגת רשימה" });
    expect(btn.closest("[dir]")).toHaveProperty("dir", "rtl");
    expect(btn).toHaveProperty("type", "button");
    expect(btn.dataset.variant).toBe("default");
    expect(classes(btn)).toEqual(
      expect.arrayContaining([
        "border-line",
        "bg-surface-raised",
        "text-ink",
        "min-h-10",
        "px-4",
        "gap-2",
        "rounded-md",
        "font-medium",
        "hover:bg-surface",
      ]),
    );
    expect(hasSignal(btn)).toBe(false);
  });

  it("ink: black fill with ground text", () => {
    renderRtl(<Button variant="ink">כניסה</Button>);
    const btn = screen.getByRole("button", { name: "כניסה" });
    expect(btn.dataset.variant).toBe("ink");
    expect(classes(btn)).toEqual(
      expect.arrayContaining(["bg-ink", "border-ink", "text-ground"]),
    );
    expect(hasSignal(btn)).toBe(false);
  });

  it("signal: lime fill, on-signal text, bold", () => {
    renderRtl(<Button variant="signal">צור והפעל סוכן</Button>);
    const btn = screen.getByRole("button", { name: "צור והפעל סוכן" });
    expect(btn.dataset.variant).toBe("signal");
    expect(classes(btn)).toEqual(
      expect.arrayContaining([
        "bg-signal",
        "border-signal",
        "text-on-signal",
        "font-bold",
      ]),
    );
    // Lime is only ever a fill, never text.
    expect(classes(btn)).not.toContain("text-signal");
  });

  it("ghost: transparent, no border colour", () => {
    renderRtl(
      <Button variant="ghost" size="icon-sm" aria-label="הוספת משימה" />,
    );
    const btn = screen.getByRole("button", { name: "הוספת משימה" });
    expect(classes(btn)).toEqual(
      expect.arrayContaining([
        "bg-transparent",
        "border-transparent",
        "min-h-7",
        "px-1.5",
      ]),
    );
  });

  it.each([
    ["default", "min-h-10"],
    ["lg", "min-h-11"],
    ["icon", "px-2.5"],
  ] as const)("size %s", (size, expected) => {
    renderRtl(<Button size={size}>x</Button>);
    expect(classes(screen.getByRole("button"))).toContain(expected);
  });

  it("has focus-visible and disabled states", () => {
    renderRtl(<Button disabled>מושבת</Button>);
    const btn = screen.getByRole("button", { name: "מושבת" });
    expect(btn).toHaveProperty("disabled", true);
    expect(classes(btn)).toEqual(
      expect.arrayContaining([
        "focus-visible:outline-2",
        "focus-visible:outline-ink",
        "disabled:opacity-50",
        "disabled:pointer-events-none",
      ]),
    );
  });
});

describe("Badge", () => {
  it("default: surface fill, line border, 24px, radius-sm, label type", () => {
    renderRtl(<Badge>שלי</Badge>);
    const chip = screen.getByText("שלי");
    expect(chip.dataset.variant).toBe("default");
    expect(classes(chip)).toEqual(
      expect.arrayContaining([
        "bg-surface",
        "border-line",
        "text-ink",
        "h-6",
        "px-2",
        "gap-1",
        "rounded-sm",
        "text-label",
      ]),
    );
    expect(hasSignal(chip)).toBe(false);
  });

  it("ink: black fill", () => {
    renderRtl(<Badge variant="ink">כולם</Badge>);
    const chip = screen.getByText("כולם");
    expect(classes(chip)).toEqual(
      expect.arrayContaining(["bg-ink", "border-ink", "text-ground"]),
    );
    expect(hasSignal(chip)).toBe(false);
  });

  it("ai: lime fill, bold", () => {
    renderRtl(<Badge variant="ai">רק סוכנים</Badge>);
    const chip = screen.getByText("רק סוכנים");
    expect(chip.dataset.variant).toBe("ai");
    expect(classes(chip)).toEqual(
      expect.arrayContaining([
        "bg-signal",
        "border-signal",
        "text-on-signal",
        "font-bold",
      ]),
    );
  });
});

describe("Avatar", () => {
  it("human: a black circle with the first letter of the name", () => {
    renderRtl(<Avatar name="ליאור" />);
    const av = screen.getByRole("img", { name: "ליאור" });
    expect(av.dataset.kind).toBe("human");
    expect(av.textContent).toBe("ל");
    expect(classes(av)).toEqual(
      expect.arrayContaining([
        "rounded-pill",
        "bg-ink",
        "text-ground",
        "size-7",
        "font-bold",
      ]),
    );
    expect(hasSignal(av)).toBe(false);
  });

  it("human light tone: white circle with ink text", () => {
    renderRtl(<Avatar name="דנה" tone="light" />);
    const av = screen.getByRole("img", { name: "דנה" });
    expect(classes(av)).toEqual(
      expect.arrayContaining(["rounded-pill", "bg-surface-raised", "text-ink"]),
    );
    expect(classes(av)).not.toContain("bg-ink");
  });

  it("agent: a lime rounded square labelled AI", () => {
    renderRtl(<Avatar kind="agent" />);
    const av = screen.getByRole("img", { name: "סוכן AI" });
    expect(av.dataset.kind).toBe("agent");
    expect(av.textContent).toBe("AI");
    expect(classes(av)).toEqual(
      expect.arrayContaining([
        "rounded-sm",
        "bg-signal",
        "text-on-signal",
        "size-7",
      ]),
    );
    expect(classes(av)).not.toContain("rounded-pill");
  });
});

describe("Avatar sizes", () => {
  it.each([
    ["default", "size-7"],
    ["sm", "size-5.5"],
  ] as const)("size %s", (size, expected) => {
    renderRtl(<Avatar kind="agent" size={size} />);
    expect(classes(screen.getByRole("img"))).toContain(expected);
  });
});

describe("Field and Label", () => {
  it("Label: block, label type, 6px above the field", () => {
    renderRtl(<Label htmlFor="x">אימייל</Label>);
    const label = screen.getByText("אימייל");
    expect(classes(label)).toEqual(
      expect.arrayContaining(["block", "text-label", "mb-1.5"]),
    );
  });

  it("Input: 44px tall, radius-sm, line border, body type", () => {
    renderRtl(<Input aria-label="שם" />);
    const input = screen.getByRole("textbox", { name: "שם" });
    expect(classes(input)).toEqual(
      expect.arrayContaining([
        "min-h-11",
        "w-full",
        "px-3",
        "rounded-sm",
        "border-line",
        "bg-surface-raised",
        "text-body",
        "placeholder:text-muted",
      ]),
    );
    expect(hasSignal(input)).toBe(false);
  });

  it("Field: ties the label to the input", () => {
    renderRtl(
      <Field
        id="em"
        label="אימייל"
        type="email"
        placeholder="name@company.com"
        dir="ltr"
      />,
    );
    const input = screen.getByLabelText("אימייל");
    expect(input.id).toBe("em");
    expect(input.getAttribute("dir")).toBe("ltr");
    expect(input.getAttribute("placeholder")).toBe("name@company.com");
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it("Field: label action sits at the end of the label row", () => {
    renderRtl(
      <Field
        id="pw"
        label="סיסמה"
        type="password"
        labelAction={<a href="#">שכחתי סיסמה</a>}
      />,
    );
    expect(screen.getByLabelText("סיסמה").id).toBe("pw");
    expect(screen.getByRole("link", { name: "שכחתי סיסמה" })).toBeDefined();
  });

  it("Field: error marks the input invalid and describes it", () => {
    renderRtl(<Field id="n" label="שם" error="השם קצר מדי" />);
    const input = screen.getByLabelText("שם");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("n-error");
    const error = screen.getByText("השם קצר מדי");
    expect(error.id).toBe("n-error");
    expect(classes(error)).toContain("text-danger");
  });
});

describe("Card", () => {
  it("has a line border and radius-md, and no shadow", () => {
    renderRtl(<Card>תוכן</Card>);
    const card = screen.getByText("תוכן");
    expect(classes(card)).toEqual(
      expect.arrayContaining([
        "border",
        "border-line",
        "rounded-md",
        "bg-surface-raised",
      ]),
    );
    expect(card.className).not.toMatch(/\bshadow/);
  });
});
