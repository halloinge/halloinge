import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IconChevronLeft, IconLoader2 } from "@tabler/icons-react";
import { AppIcon } from "./AppIcon";

test("a navigation icon scales with its label and adds no focus or speech target", () => {
  const icon = renderToStaticMarkup(createElement(AppIcon, { icon: IconChevronLeft }));
  assert.match(icon, /<svg /);
  assert.match(icon, /width="1em"/);
  assert.match(icon, /height="1em"/);
  assert.match(icon, /aria-hidden="true"/);
  assert.match(icon, /focusable="false"/);
  assert.doesNotMatch(icon, /animate-spin/);
});

test("a busy icon respects reduced motion and retains its placement class", () => {
  const icon = renderToStaticMarkup(
    createElement(AppIcon, { icon: IconLoader2, spin: true, className: "statusIcon" }),
  );
  assert.match(icon, /motion-safe:animate-spin/);
  assert.match(icon, /statusIcon/);
});
