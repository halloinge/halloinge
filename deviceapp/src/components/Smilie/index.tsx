import { useEffect, useId, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { getSmilieExpression, type SmilieExpression } from "./expressions";
export type { SmilieExpression } from "./expressions";

type MouthParams = {
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  c1X: number;
  c1Y: number;
  c2X: number;
  c2Y: number;
  c3X: number;
  c3Y: number;
  c4X: number;
  c4Y: number;
};

type EyeParams = {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  rotate: number;
};

type ColorParams = {
  red: number;
  green: number;
  blue: number;
};

type FaceParams = {
  scaleX: number;
  scaleY: number;
  rotate: number;
  translateX: number;
  translateY: number;
};

type SmilieParams = {
  mouth: MouthParams;
  leftEye: EyeParams;
  rightEye: EyeParams;
  face: FaceParams;
  color: ColorParams;
};

const BASE_LEFT_EYE: EyeParams = {
  centerX: 110.2,
  centerY: 119.6,
  width: 28.7,
  height: 57.6,
  rotate: 1.2,
};

const BASE_RIGHT_EYE: EyeParams = {
  centerX: 182.3,
  centerY: 120.2,
  width: 28.7,
  height: 57.6,
  rotate: 1.2,
};

const FACE_CENTER_X = 149;
const FACE_CENTER_Y = 149;

const SMILIE_GREEN: ColorParams = { red: 185, green: 242, blue: 124 };
const SMILIE_YELLOW: ColorParams = { red: 255, green: 222, blue: 94 };
const SMILIE_GRAY: ColorParams = { red: 178, green: 184, blue: 196 };
const SMILIE_BLUE: ColorParams = { red: 106, green: 169, blue: 255 };
const SMILIE_RED: ColorParams = { red: 255, green: 98, blue: 86 };

const SMILIE_PRESETS: Record<SmilieExpression, SmilieParams> = {
  smilie: {
    mouth: {
      leftX: 86,
      leftY: 201,
      rightX: 214,
      rightY: 193,
      c1X: 118,
      c1Y: 232,
      c2X: 181,
      c2Y: 231,
      c3X: 188,
      c3Y: 250,
      c4X: 109,
      c4Y: 251,
    },
    leftEye: BASE_LEFT_EYE,
    rightEye: BASE_RIGHT_EYE,
    face: {
      scaleX: 1.035,
      scaleY: 0.965,
      rotate: -1.2,
      translateX: 0,
      translateY: -1,
    },
    color: SMILIE_GREEN,
  },
  "smilie-tilted-mouth": {
    mouth: {
      leftX: 86,
      leftY: 212,
      rightX: 214,
      rightY: 187,
      c1X: 118,
      c1Y: 235,
      c2X: 181,
      c2Y: 221,
      c3X: 189,
      c3Y: 241,
      c4X: 108,
      c4Y: 254,
    },
    leftEye: {
      ...BASE_LEFT_EYE,
      height: 52,
      rotate: -1.5,
    },
    rightEye: {
      ...BASE_RIGHT_EYE,
      height: 58,
      rotate: 2.3,
    },
    face: {
      scaleX: 1.025,
      scaleY: 0.975,
      rotate: -3.2,
      translateX: 1,
      translateY: -2,
    },
    color: SMILIE_YELLOW,
  },
  neutral: {
    mouth: {
      leftX: 96,
      leftY: 202,
      rightX: 204,
      rightY: 202,
      c1X: 126,
      c1Y: 214,
      c2X: 174,
      c2Y: 214,
      c3X: 174,
      c3Y: 217,
      c4X: 126,
      c4Y: 217,
    },
    leftEye: {
      ...BASE_LEFT_EYE,
      height: 50,
    },
    rightEye: {
      ...BASE_RIGHT_EYE,
      height: 50,
    },
    face: {
      scaleX: 0.99,
      scaleY: 1.01,
      rotate: 0.4,
      translateX: 0,
      translateY: 1,
    },
    color: SMILIE_GRAY,
  },
  sad: {
    mouth: {
      leftX: 98,
      leftY: 219,
      rightX: 202,
      rightY: 219,
      c1X: 124,
      c1Y: 190,
      c2X: 176,
      c2Y: 190,
      c3X: 178,
      c3Y: 209,
      c4X: 122,
      c4Y: 209,
    },
    leftEye: {
      ...BASE_LEFT_EYE,
      centerY: 125,
      height: 45,
      rotate: -4,
    },
    rightEye: {
      ...BASE_RIGHT_EYE,
      centerY: 125,
      height: 45,
      rotate: 4,
    },
    face: {
      scaleX: 0.965,
      scaleY: 1.04,
      rotate: 1.4,
      translateX: 0,
      translateY: 4,
    },
    color: SMILIE_BLUE,
  },
  alert: {
    mouth: {
      leftX: 128,
      leftY: 202,
      rightX: 170,
      rightY: 202,
      c1X: 128,
      c1Y: 174,
      c2X: 170,
      c2Y: 174,
      c3X: 170,
      c3Y: 233,
      c4X: 128,
      c4Y: 233,
    },
    leftEye: {
      ...BASE_LEFT_EYE,
      centerY: 116,
      width: 32,
      height: 66,
      rotate: -1,
    },
    rightEye: {
      ...BASE_RIGHT_EYE,
      centerY: 116,
      width: 32,
      height: 66,
      rotate: 1,
    },
    face: {
      scaleX: 0.94,
      scaleY: 1.075,
      rotate: 0,
      translateX: 0,
      translateY: -2,
    },
    color: SMILIE_RED,
  },
};

type SmilieProps = {
  expression?: SmilieExpression;
  className?: string;
  title?: string;
  durationMs?: number;
  color?: string;
};

function formatNumber(value: number) {
  return Number(value.toFixed(3));
}

function formatColor(color: ColorParams) {
  return `rgb(${Math.round(color.red)}, ${Math.round(
    color.green,
  )}, ${Math.round(color.blue)})`;
}

function buildMouthPath(mouth: MouthParams) {
  return [
    `M${formatNumber(mouth.leftX)} ${formatNumber(mouth.leftY)}`,
    `C${formatNumber(mouth.c1X)} ${formatNumber(mouth.c1Y)} ${formatNumber(
      mouth.c2X,
    )} ${formatNumber(mouth.c2Y)} ${formatNumber(mouth.rightX)} ${formatNumber(
      mouth.rightY,
    )}`,
  ].join(" ");
}

function buildEyePath(eye: EyeParams) {
  const halfWidth = eye.width / 2;
  const halfHeight = eye.height / 2;
  const leftX = eye.centerX - halfWidth;
  const rightX = eye.centerX + halfWidth;
  const topY = eye.centerY - halfHeight;
  const bottomY = eye.centerY + halfHeight;
  const radius = Math.min(14, halfWidth, halfHeight);

  return [
    `M${formatNumber(leftX + radius)} ${formatNumber(topY)}`,
    `H${formatNumber(rightX - radius)}`,
    `Q${formatNumber(rightX)} ${formatNumber(topY)} ${formatNumber(
      rightX,
    )} ${formatNumber(topY + radius)}`,
    `V${formatNumber(bottomY - radius)}`,
    `Q${formatNumber(rightX)} ${formatNumber(bottomY)} ${formatNumber(
      rightX - radius,
    )} ${formatNumber(bottomY)}`,
    `H${formatNumber(leftX + radius)}`,
    `Q${formatNumber(leftX)} ${formatNumber(bottomY)} ${formatNumber(
      leftX,
    )} ${formatNumber(bottomY - radius)}`,
    `V${formatNumber(topY + radius)}`,
    `Q${formatNumber(leftX)} ${formatNumber(topY)} ${formatNumber(
      leftX + radius,
    )} ${formatNumber(topY)}`,
    "Z",
  ].join(" ");
}

function buildFaceTransform(face: FaceParams) {
  return [
    `translate(${formatNumber(face.translateX)} ${formatNumber(
      face.translateY,
    )})`,
    `translate(${FACE_CENTER_X} ${FACE_CENTER_Y})`,
    `rotate(${formatNumber(face.rotate)})`,
    `scale(${formatNumber(face.scaleX)} ${formatNumber(face.scaleY)})`,
    `translate(${-FACE_CENTER_X} ${-FACE_CENTER_Y})`,
  ].join(" ");
}

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function mix(from: number, to: number, progress: number) {
  return from + (to - from) * progress;
}

function mixRecord<T extends Record<string, number>>(
  from: T,
  to: T,
  progress: number,
) {
  const result = {} as T;
  for (const key of Object.keys(to) as Array<keyof T>) {
    result[key] = mix(from[key], to[key], progress) as T[keyof T];
  }
  return result;
}

function mixParams(from: SmilieParams, to: SmilieParams, progress: number) {
  return {
    mouth: mixRecord(from.mouth, to.mouth, progress),
    leftEye: mixRecord(from.leftEye, to.leftEye, progress),
    rightEye: mixRecord(from.rightEye, to.rightEye, progress),
    face: mixRecord(from.face, to.face, progress),
    color: mixRecord(from.color, to.color, progress),
  };
}

function useAnimatedSmilieParams(
  expression: SmilieExpression,
  durationMs: number,
) {
  const target = SMILIE_PRESETS[expression];
  const [params, setParams] = useState(target);
  const paramsRef = useRef(target);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    if (reducedMotion || durationMs <= 0) {
      paramsRef.current = target;
      setParams(target);
      return;
    }

    const from = paramsRef.current;
    const start = window.performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const rawProgress = Math.min(1, (now - start) / durationMs);
      const easedProgress = easeInOutCubic(rawProgress);
      const nextParams = mixParams(from, target, easedProgress);

      paramsRef.current = nextParams;
      setParams(nextParams);

      if (rawProgress < 1) {
        frame = window.requestAnimationFrame(tick);
      }
    };

    frame = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [durationMs, reducedMotion, target]);

  return params;
}

export default function Smilie({
  expression = "smilie",
  className,
  title = "Smilie",
  durationMs = 420,
  color,
}: SmilieProps) {
  const safeExpression = getSmilieExpression(expression);
  const params = useAnimatedSmilieParams(safeExpression, durationMs);
  const fillColor = color ?? formatColor(params.color);
  const titleId = useId();

  return (
    <svg
      className={className}
      width="298"
      height="298"
      viewBox="0 0 298 298"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-labelledby={titleId}
    >
      <title id={titleId}>{title}</title>
      <g id="Group">
        <ellipse
          id="face"
          cx={FACE_CENTER_X}
          cy={FACE_CENTER_Y}
          rx="128"
          ry="128"
          transform={buildFaceTransform(params.face)}
          fill="none"
          stroke={fillColor}
          strokeWidth="20"
        />
        <path
          id="smile"
          d={buildMouthPath(params.mouth)}
          fill="none"
          stroke={fillColor}
          strokeWidth="14"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          id="eye-left"
          d={buildEyePath(params.leftEye)}
          transform={`rotate(${formatNumber(params.leftEye.rotate)} ${formatNumber(
            params.leftEye.centerX,
          )} ${formatNumber(params.leftEye.centerY)})`}
          fill={fillColor}
        />
        <path
          id="eye-right"
          d={buildEyePath(params.rightEye)}
          transform={`rotate(${formatNumber(params.rightEye.rotate)} ${formatNumber(
            params.rightEye.centerX,
          )} ${formatNumber(params.rightEye.centerY)})`}
          fill={fillColor}
        />
      </g>
    </svg>
  );
}
