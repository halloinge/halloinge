import ContentNavigation from "@/components/MainMenu/ContentNavigation";
import styles from "./taskStepper.module.scss";

type TaskStepperProps = {
  ariaLabel: string;
  currentStep: number;
  totalSteps: number;
  onPrevious: () => void;
  onNext: () => void;
  stepTitle?: string;
  previousLabel?: string;
  nextLabel?: string;
  completeLabel?: string;
};

export default function TaskStepper({
  ariaLabel,
  currentStep,
  totalSteps,
  onPrevious,
  onNext,
  stepTitle,
  previousLabel = "Zurück",
  nextLabel = "Weiter",
  completeLabel = "Abschließen",
}: TaskStepperProps) {
  const safeTotal = Math.max(1, totalSteps);
  const safeStep = Math.min(Math.max(0, currentStep), safeTotal - 1);
  const isLastStep = safeStep === safeTotal - 1;

  return (
    <div className={styles.stepper}>
      <ContentNavigation
        selectNext
        ariaLabel={ariaLabel}
        previousLabel={previousLabel}
        nextLabel={isLastStep ? completeLabel : nextLabel}
        onPrevious={onPrevious}
        onNext={onNext}
        previousDisabled={safeStep === 0}
        statusTitle={stepTitle || "Aufgabe"}
        status={
          <span>
            Schritt {safeStep + 1} von {safeTotal}
          </span>
        }
        statusAriaLabel={`Schritt ${safeStep + 1} von ${safeTotal}`}
      />
    </div>
  );
}
