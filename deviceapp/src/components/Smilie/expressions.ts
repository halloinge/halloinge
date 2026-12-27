export type SmilieExpression =
  | "smilie"
  | "smilie-tilted-mouth"
  | "neutral"
  | "sad"
  | "alert";

export type SmilieExpressionOption = {
  id: SmilieExpression;
  label: string;
};

export const SMILIE_EXPRESSION_OPTIONS: SmilieExpressionOption[] = [
  { id: "smilie", label: "Smilie" },
  { id: "smilie-tilted-mouth", label: "Smilie tilted mouth" },
  { id: "neutral", label: "Neutral" },
  { id: "sad", label: "Sad" },
  { id: "alert", label: "Alert" },
];

export function getSmilieExpression(value: unknown): SmilieExpression {
  return SMILIE_EXPRESSION_OPTIONS.some((option) => option.id === value)
    ? (value as SmilieExpression)
    : "smilie";
}
