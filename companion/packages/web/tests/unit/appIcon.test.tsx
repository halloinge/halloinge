import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IconCalendar, IconMoonFilled } from "@tabler/icons-react";
import { expect, it } from "vitest";
import { AppIcon } from "../../src/ui/AppIcon";

it("renders decorative icons at text size and preserves custom sizes and classes", () => {
  const icon = renderToStaticMarkup(<AppIcon icon={IconCalendar} />);
  expect(icon).toContain('aria-hidden="true"');
  expect(icon).toContain('width="1em"');
  expect(icon).toContain('stroke="currentColor"');
  const printIcon = renderToStaticMarkup(
    <AppIcon icon={IconMoonFilled} className="night" size="3em" />
  );
  expect(printIcon).toContain('height="3em"');
  expect(printIcon).toContain('fill="currentColor"');
  expect(printIcon).toContain("night");
  expect(renderToStaticMarkup(<AppIcon icon={undefined} />)).toBe("");
});
