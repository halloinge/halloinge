import { useState } from "react";
import {
  TaskStepper,
  ScreenTitle,
  ScreenState,
  AccessibleButton,
} from "@/components/DeviceUI";

export default function PhotoTask() {
  const actions = ["Motiv wählen", "Foto aufnehmen", "Foto ansehen"];
  const [step, setStep] = useState(0);
  if (step === actions.length)
    return (
      <ScreenState
        kind="success"
        title="Foto gespeichert"
        action={
          <AccessibleButton role="enter" type="button" onClick={() => setStep(0)}>
            Neues Foto
          </AccessibleButton>
        }
      />
    );
  return (
    <>
      <ScreenTitle as="h2">{actions[step]}</ScreenTitle>
      <TaskStepper
        currentStep={step}
        totalSteps={actions.length}
        ariaLabel="Foto aufnehmen"
        stepTitle={actions[step]}
        completeLabel="Speichern"
        onPrevious={() => setStep(step - 1)}
        onNext={() => setStep(step + 1)}
      />
    </>
  );
}
