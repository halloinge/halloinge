import assert from "node:assert/strict";
import test from "node:test";
import {
  COACH_CALIBRATION_FRAMES,
  COACH_STAR_POSITIONS,
  advanceCoachState,
  applyCalibration,
  calibrationProgress,
  collectCalibrationFrame,
  createCalibrationAccumulator,
  createCoachState,
  finishCalibration,
  getCoachVisual,
  selectPrimaryPose,
  starTargetSide,
  type PoseDetection,
  type PosePoint,
} from "./movementCoachEngine";

function pose(
  changes: Partial<Record<number, Partial<PosePoint>>> = {},
): PoseDetection {
  const keypoints: PosePoint[] = Array.from({ length: 17 }, () => ({
    x: 100,
    y: 100,
    confidence: 0.95,
  }));
  const positions: Record<number, Pick<PosePoint, "x" | "y">> = {
    0: { x: 100, y: 50 },
    5: { x: 80, y: 100 },
    6: { x: 120, y: 100 },
    7: { x: 70, y: 130 },
    8: { x: 130, y: 130 },
    9: { x: 70, y: 160 },
    10: { x: 130, y: 160 },
    11: { x: 90, y: 200 },
    12: { x: 110, y: 200 },
    13: { x: 90, y: 280 },
    14: { x: 110, y: 280 },
    15: { x: 90, y: 360 },
    16: { x: 110, y: 360 },
  };
  Object.entries(positions).forEach(([index, position]) => {
    keypoints[Number(index)] = { ...keypoints[Number(index)], ...position };
  });
  Object.entries(changes).forEach(([index, change]) => {
    keypoints[Number(index)] = { ...keypoints[Number(index)], ...change };
  });
  return {
    class_name: "person",
    confidence: 0.9,
    box: { x1: 40, y1: 30, x2: 160, y2: 380 },
    keypoints,
  };
}

function twice(
  state: ReturnType<typeof createCoachState>,
  detection: PoseDetection,
) {
  return advanceCoachState(advanceCoachState(state, detection, () => 0), detection, () => 0);
}

test("counts a star only after the arm was lowered and the target was held", () => {
  let state = createCoachState("star-reach", { random: () => 0 });
  state = twice(state, pose());
  assert.equal(state.stage, "active");

  state = twice(state, pose({ 9: { x: 58, y: 21 } }));
  assert.equal(state.repetitions, 1);
  assert.equal(state.stage, "reset");
  assert.equal(state.starPosition, "left");
  assert.equal(state.targetSide, "left");
  assert.equal(state.points, 120);
});

test("counts a wing lift when both arms reach shoulder height", () => {
  let state = createCoachState("wing-lift");
  state = twice(state, pose());
  state = twice(
    state,
    pose({
      9: { x: 50, y: 102 },
      10: { x: 150, y: 102 },
    }),
  );

  assert.equal(state.repetitions, 1);
  assert.equal(state.justCounted, true);
});

test("the seated march alternates the requested knee", () => {
  let state = createCoachState("chair-march");
  state = twice(state, pose({ 9: { confidence: 0 }, 10: { confidence: 0 } }));
  assert.equal(state.stage, "active");

  state = twice(
    state,
    pose({
      9: { confidence: 0 },
      10: { confidence: 0 },
      13: { y: 250 },
    }),
  );
  assert.equal(state.repetitions, 1);
  assert.equal(state.targetSide, "right");
});

test("tracking loss preserves earned progress", () => {
  let state = { ...createCoachState("star-reach"), combo: 4 };
  for (let index = 0; index < 6; index += 1) {
    state = advanceCoachState(state, null);
  }
  assert.equal(state.combo, 4);
  assert.match(state.feedback, /Oberkörper/);
});

test("selects the largest confident person and ignores other classes", () => {
  const small = pose();
  small.box = { x1: 0, y1: 0, x2: 50, y2: 100 };
  const large = pose();
  large.box = { x1: 0, y1: 0, x2: 200, y2: 400 };

  assert.equal(
    selectPrimaryPose([
      { ...large, class_name: "chair" },
      small,
      large,
    ]),
    large,
  );
});

test("calibrates the resting position from several stable frames", () => {
  let accumulator = createCalibrationAccumulator();
  for (let index = 0; index < COACH_CALIBRATION_FRAMES; index += 1) {
    accumulator = collectCalibrationFrame(
      accumulator,
      "star-reach",
      pose({ 9: { y: 158 + index }, 10: { y: 162 - index } }),
    );
  }
  const calibration = finishCalibration(accumulator);
  assert.equal(calibrationProgress(accumulator), 1);
  assert.ok(calibration);
  assert.equal(calibration.sampleCount, COACH_CALIBRATION_FRAMES);
  assert.ok((calibration.restingWristDropRatio || 0) > 0.55);

  const state = applyCalibration(
    createCoachState("star-reach", { rangeScale: 0.7 }),
    calibration,
  );
  assert.equal(state.calibration, calibration);
  assert.equal(state.rangeScale, 0.7);
});

test("does not calibrate while the user is already lifting the arms", () => {
  const accumulator = collectCalibrationFrame(
    createCalibrationAccumulator(),
    "wing-lift",
    pose({ 9: { x: 50, y: 102 }, 10: { x: 150, y: 102 } }),
  );
  assert.equal(calibrationProgress(accumulator), 0);
  assert.equal(finishCalibration(accumulator), null);
});

function mirrored(detection: PoseDetection): PoseDetection {
  return { ...detection, keypoints: detection.keypoints?.map((point) => point && ({ ...point, x: 200 - point.x })) };
}

test("anatomical orientation does not change wing recognition or star targets", () => {
  for (const transform of [(value: PoseDetection) => value, mirrored]) {
    let wings = twice(createCoachState("wing-lift"), transform(pose()));
    wings = twice(wings, transform(pose({ 9: { x: 45, y: 110 }, 10: { x: 155, y: 105 } })));
    assert.equal(wings.repetitions, 1);
    let stars = twice(createCoachState("star-reach", { random: () => 0 }), transform(pose()));
    const target = getCoachVisual(stars, transform(pose())).target!;
    const detection = transform(pose());
    detection.keypoints![9] = { ...target, confidence: 0.95 };
    stars = twice(stars, detection);
    assert.equal(stars.repetitions, 1);
    assert.ok(transform === mirrored ? target.x > 120 : target.x < 80);
  }
});

test("wing corrections distinguish closed, low, high and asymmetric arms", () => {
  const state = twice(createCoachState("wing-lift"), pose());
  for (const transform of [(value: PoseDetection) => value, mirrored]) {
    assert.match(advanceCoachState(state, transform(pose({ 9: { x: 80, y: 100 }, 10: { x: 120, y: 100 } }))).feedback, /Arme zur Seite/);
    assert.match(advanceCoachState(state, transform(pose({ 9: { x: 45, y: 150 }, 10: { x: 155, y: 100 } }))).feedback, /Linken Arm höher/);
    assert.match(advanceCoachState(state, transform(pose({ 9: { x: 45, y: 100 }, 10: { x: 155, y: 150 } }))).feedback, /Rechten Arm höher/);
    assert.match(advanceCoachState(state, transform(pose({ 9: { x: 45, y: 20 }, 10: { x: 155, y: 20 } }))).feedback, /tiefer/);
  }
});

test("holding wings up cannot count again until both arms are lowered", () => {
  const lifted = pose({ 9: { x: 45, y: 110 }, 10: { x: 155, y: 110 } });
  let state = twice(twice(createCoachState("wing-lift"), pose()), lifted);
  for (let i = 0; i < 20; i++) state = advanceCoachState(state, lifted);
  assert.equal(state.repetitions, 1);
  state = twice(twice(state, pose()), lifted);
  assert.equal(state.repetitions, 2);
});

test("calibration cannot make active and reset wing positions overlap", () => {
  const initial = { ...createCoachState("wing-lift"), calibration: {
    sampleCount: 5, shoulderWidth: 40, torsoHeight: 100,
    restingWristDropRatio: 0.18, restingKneeDifferenceRatio: null,
  } };
  let state = twice(initial, pose());
  const between = pose({ 9: { x: 45, y: 122 }, 10: { x: 155, y: 122 } });
  for (let i = 0; i < 30; i++) state = advanceCoachState(state, between);
  assert.equal(state.repetitions, 0);
});

test("wing target areas match accepted wrist positions and disappear on reset", () => {
  const state = twice(createCoachState("wing-lift"), pose());
  const lifted = mirrored(pose({ 9: { x: 45, y: 110 }, 10: { x: 155, y: 110 } }));
  const zones = getCoachVisual(state, lifted).wingZones!;
  assert.equal(zones.length, 2);
  zones.forEach((zone, index) => {
    const wrist = lifted.keypoints![9 + index]!;
    assert.ok(zone.reached);
    assert.ok(wrist.x > zone.x && wrist.x < zone.x + zone.width);
    assert.ok(wrist.y > zone.y && wrist.y < zone.y + zone.height);
  });
  assert.deepEqual(getCoachVisual({ ...state, stage: "reset" }, lifted).wingZones, []);
});

test("missing landmarks never count and interrupt the short hold", () => {
  let state = twice(createCoachState("wing-lift"), pose());
  const lifted = pose({ 9: { x: 45, y: 110 }, 10: { x: 155, y: 110 } });
  state = advanceCoachState(state, lifted);
  assert.match(state.feedback, /Kurz halten/);
  state = advanceCoachState(state, pose({ 9: { confidence: 0 } }));
  assert.equal(state.stableFrames, 0);
  state = advanceCoachState(state, lifted);
  assert.equal(state.repetitions, 0);
});

test("march identifies the wrong knee and stars name the requested hand", () => {
  const march = twice(createCoachState("chair-march"), pose());
  assert.match(advanceCoachState(march, pose({ 14: { y: 250 } })).feedback, /Fuß abstellen.*Linkes Knie/);
  const stars = twice(createCoachState("star-reach", { random: () => 0 }), pose());
  assert.match(advanceCoachState(stars, pose()).feedback, /Linke Hand/);
});

test("a shallow calibrated resting position can start the wing movement", () => {
  let accumulator = createCalibrationAccumulator();
  const resting = pose({ 9: { y: 118 }, 10: { y: 118 } });
  for (let i = 0; i < COACH_CALIBRATION_FRAMES; i++) {
    accumulator = collectCalibrationFrame(accumulator, "wing-lift", resting);
  }
  const state = twice(applyCalibration(createCoachState("wing-lift"), finishCalibration(accumulator)!), resting);
  assert.equal(state.stage, "active");
  assert.equal(state.repetitions, 0);
});

test("march target uses the same height as the repetition evaluator", () => {
  const state = twice(createCoachState("chair-march"), pose());
  const target = getCoachVisual(state, pose()).target!;
  assert.equal(twice(state, pose({ 13: { y: target.y + 1 } })).repetitions, 0);
  assert.equal(twice(state, pose({ 13: { y: target.y - 1 } })).repetitions, 1);
});

test("all five star positions can start a session and each next position can change sides or stay on the same side", () => {
  COACH_STAR_POSITIONS.forEach((position, index) => {
    const initial = createCoachState("star-reach", { random: () => (index + 0.5) / 5 });
    assert.equal(initial.starPosition, position);
    const active = twice(initial, pose());
    const target = getCoachVisual(active, pose()).target!;
    const wrist = starTargetSide(position) === "right" ? 10 : 9;
    const held = pose({ [wrist]: target });
    const almost = advanceCoachState(active, held);
    const nextPositions = new Set(COACH_STAR_POSITIONS.slice(0, 4).map((_, nextIndex) =>
      advanceCoachState(almost, held, () => (nextIndex + 0.5) / 4).starPosition));
    assert.equal(nextPositions.size, 4);
    assert.ok(!nextPositions.has(position));
    assert.deepEqual(nextPositions, new Set(COACH_STAR_POSITIONS.filter((candidate) => candidate !== position)));
  });
});

test("all five star targets are distinct and match recognition at both ranges and orientations", () => {
  for (const rangeScale of [0.7, 1]) {
    for (const transform of [(value: PoseDetection) => value, mirrored]) {
      const targets = COACH_STAR_POSITIONS.map((starPosition) => {
        const state = twice({ ...createCoachState("star-reach", { rangeScale }), starPosition }, transform(pose()));
        const target = getCoachVisual(state, transform(pose())).target!;
        const wrist = starTargetSide(starPosition) === "right" ? 10 : 9;
        const detection = transform(pose());
        detection.keypoints![wrist] = { ...target, confidence: 0.95 };
        assert.equal(twice(state, detection).repetitions, 1, starPosition);
        return target;
      });
      assert.equal(new Set(targets.map(({ x }) => x)).size, 5);
      assert.equal(targets[2].x, 100);
      targets.slice(1).forEach((target, index) => {
        assert.ok(transform === mirrored ? target.x < targets[index].x : target.x > targets[index].x);
      });
    }
  }
});

test("the center star accepts either hand but a neighboring star position is not a hit", () => {
  const state = twice({ ...createCoachState("star-reach"), starPosition: "center" as const }, pose());
  const target = getCoachVisual(state, pose()).target!;
  assert.deepEqual(getCoachVisual(state, pose()).highlightedKeypoints, [9, 10]);
  for (const wrist of [9, 10]) {
    assert.equal(twice(state, pose({ [wrist]: target })).repetitions, 1);
    const neighbor = getCoachVisual({ ...state, starPosition: "left" }, pose()).target!;
    assert.equal(twice(state, pose({ [wrist]: neighbor })).repetitions, 0);
  }
});

test("stars do not move or count again while a hand stays raised or tracking is lost", () => {
  const state = twice(createCoachState("star-reach", { random: () => 0 }), pose());
  const target = getCoachVisual(state, pose()).target!;
  const lifted = pose({ 9: target });
  let counted = twice(state, lifted);
  const nextPosition = counted.starPosition;
  for (let index = 0; index < 20; index++) counted = advanceCoachState(counted, lifted);
  assert.equal(counted.repetitions, 1);
  assert.equal(counted.starPosition, nextPosition);
  assert.equal(getCoachVisual(counted, lifted).target, null);
  counted = advanceCoachState(counted, null);
  assert.equal(counted.starPosition, nextPosition);
  counted = twice(counted, pose());
  assert.equal(counted.stage, "active");
  const nextTarget = getCoachVisual(counted, pose()).target!;
  counted = twice(counted, pose({ 9: nextTarget }));
  assert.equal(counted.repetitions, 2);
});
