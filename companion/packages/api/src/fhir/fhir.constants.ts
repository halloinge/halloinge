export const FHIR_VERSION = '4.0.1';
export const FHIR_MEDIA_TYPE = 'application/fhir+json';
export const FHIR_IMPLEMENTATION_VERSION = '1.0.0';

export const AVATARMEDIKI_FHIR_CANONICAL = 'https://avatarmediki.de/fhir';
export const AVATARMEDIKI_CODE_SYSTEM = `${AVATARMEDIKI_FHIR_CANONICAL}/CodeSystem/clinical-codes`;
export const AVATARMEDIKI_DETECTION_VALUE_SET = `${AVATARMEDIKI_FHIR_CANONICAL}/ValueSet/detection-codes`;
export const AVATARMEDIKI_DETECTION_RESULT_VALUE_SET = `${AVATARMEDIKI_FHIR_CANONICAL}/ValueSet/detection-result-codes`;
export const AVATARMEDIKI_DETECTION_PROFILE = `${AVATARMEDIKI_FHIR_CANONICAL}/StructureDefinition/detection-observation`;

export const PATIENT_IDENTIFIER_SYSTEM = `${AVATARMEDIKI_FHIR_CANONICAL}/sid/patient-id`;
export const ORGANIZATION_IDENTIFIER_SYSTEM = `${AVATARMEDIKI_FHIR_CANONICAL}/sid/organization-id`;
export const DEVICE_IDENTIFIER_SYSTEM = `${AVATARMEDIKI_FHIR_CANONICAL}/sid/device-id`;
export const DETECTION_RUN_IDENTIFIER_SYSTEM = `${AVATARMEDIKI_FHIR_CANONICAL}/sid/detection-run-id`;

export const clinicalDetectionTypes = ['medication_intake', 'fall'] as const;

export const detectionCodeByType: Record<string, { code: string; display: string }> = {
  medication_intake: {
    code: 'medication-intake-detection',
    display: 'Automated medication intake detection',
  },
  fall: {
    code: 'fall-detection',
    display: 'Automated fall detection',
  },
};

export const resultCodeByStatus: Record<string, { code: string; display: string }> = {
  confirmed: { code: 'confirmed', display: 'Detected' },
  probable: { code: 'probable', display: 'Probably detected' },
  uncertain: { code: 'uncertain', display: 'Uncertain' },
  not_detected: { code: 'not-detected', display: 'Not detected' },
  failed: { code: 'failed', display: 'Assessment failed' },
};

export const publicFhirBaseUrl = (): string => {
  const configured = process.env.FHIR_PUBLIC_BASE_URL?.trim();
  return (configured || 'https://api.omat.wirewire.de/v1/fhir/R4').replace(/\/$/, '');
};
