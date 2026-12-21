import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import tokens from "../design/tokens.json";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const tokensCss = read("design/tokens.css");
const globalsCss = read("app/globals.css");
const themeBlock = globalsCss.match(/@theme[^{]*\{([\s\S]*?)\n\}/)?.[1] ?? "";

function sourceFiles(dir: string): string[] {
  if (!existsSync(join(root, dir))) return [];
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

describe("design tokens", () => {
  it("globals.css imports design/tokens.css", () => {
    expect(globalsCss).toMatch(/@import "\.\.\/design\/tokens\.css"/);
  });

  it.each(tokens.color.tokens.map((t) => t.name))(
    "colour %s is a Tailwind colour backed by its token",
    (name) => {
      expect(tokensCss).toContain(`--${name}:`);
      expect(themeBlock).toContain(`--color-${name}: var(--${name});`);
    },
  );

  it.each(tokens.radius.tokens.map((t) => t.name))(
    "%s is a Tailwind radius backed by its token",
    (name) => {
      expect(themeBlock).toContain(`--${name}: var(--${name});`);
    },
  );

  it.each(["display", "sans", "mono"])("font-%s comes from the token", (f) => {
    expect(themeBlock).toContain(`--font-${f}: var(--font-${f});`);
  });

  it("spacing unit is the space-1 token", () => {
    expect(themeBlock).toContain("--spacing: var(--space-1);");
  });

  it("type scale matches tokens.json", () => {
    for (const group of tokens.type.groups) {
      for (const style of group.styles) {
        expect(themeBlock).toContain(
          `--text-${style.name}: ${style.fontSize};`,
        );
        expect(themeBlock).toContain(
          `--text-${style.name}--line-height: ${style.lineHeight};`,
        );
      }
    }
  });

  it("app code has no raw colour values", () => {
    const files = [...sourceFiles("app"), ...sourceFiles("components")];
    const offenders = files.filter((file) =>
      /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\(/i.test(read(file)),
    );
    expect(offenders).toEqual([]);
  });
});
