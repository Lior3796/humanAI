import { createCn } from "cn/config";

/**
 * Tailwind class merging that knows the design's type scale. Without this,
 * custom sizes such as `text-body` look like colours and get dropped when a
 * colour class (`text-ink`) is merged with them, and `rounded-pill` would not
 * be replaced by `rounded-sm`.
 */
export const cn = createCn({
  extend: {
    theme: { radius: ["pill"] },
    classGroups: {
      "font-size": [
        { text: ["display", "h1", "h2", "body", "small", "label", "mono"] },
      ],
    },
  },
});
