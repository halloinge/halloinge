import assert from "node:assert/strict";
import test from "node:test";
import { DRAWING_BACKGROUNDS } from "./drawingBackgrounds";

test("offers a blank canvas and fifteen generated coloring-page backgrounds", () => {
  assert.equal(DRAWING_BACKGROUNDS[0].src, null);
  assert.deepEqual(
    DRAWING_BACKGROUNDS.slice(1).map((background) => background.src),
    [
      "/coloring-pages/garten.png",
      "/coloring-pages/kueste.png",
      "/coloring-pages/vogelhaus.png",
      "/coloring-pages/bergsee.png",
      "/coloring-pages/teezeit.png",
      "/coloring-pages/fahrrad.png",
      "/coloring-pages/katze.png",
      "/coloring-pages/herbsternte.png",
      "/coloring-pages/grammophon.png",
      "/coloring-pages/obstgarten.png",
      "/coloring-pages/windmuehle.png",
      "/coloring-pages/backstube.png",
      "/coloring-pages/naehzimmer.png",
      "/coloring-pages/ententeich.png",
      "/coloring-pages/oldtimer.png",
    ],
  );
  assert.equal(new Set(DRAWING_BACKGROUNDS.map(({ id }) => id)).size, 16);
});
