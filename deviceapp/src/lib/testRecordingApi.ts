import {
  TEST_RECORDINGS_API_PATH,
  type MedicationEvaluationReport,
  type MedicationIntakeTestResult,
  type MedicationTestDiagnostics,
  type MedicationTestDiagnosticsUpload,
  type TestVideoRecording,
  type TestVideoRecordingAnnotationUpdate,
  type TestVideoRecordingUpload,
} from "./testRecordingTypes";

type RecordingListResponse = {
  recordings?: TestVideoRecording[];
  error?: string;
};

type RecordingResponse = {
  recording?: TestVideoRecording;
  error?: string;
};

type EvaluationReportResponse = {
  report?: MedicationEvaluationReport;
  error?: string;
};

async function responseError(response: Response, fallback: string) {
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === "string" && body.error.trim()) {
      return body.error;
    }
  } catch {
    // The fallback also covers non-JSON server errors.
  }

  return fallback;
}

export async function listTestVideoRecordings() {
  const response = await fetch(TEST_RECORDINGS_API_PATH, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      await responseError(
        response,
        "Lokale Aufnahmen konnten nicht geladen werden."
      )
    );
  }

  const body = (await response.json()) as RecordingListResponse;
  return Array.isArray(body.recordings) ? body.recordings : [];
}

export async function generateTestVideoEvaluationReport() {
  const response = await fetch(
    `${TEST_RECORDINGS_API_PATH}/evaluation-report`,
    { cache: "no-store" }
  );
  if (!response.ok) {
    throw new Error(
      await responseError(
        response,
        "Evaluationsbericht konnte nicht erstellt werden."
      )
    );
  }
  const body = (await response.json()) as EvaluationReportResponse;
  if (!body.report) {
    throw new Error("Die Entwicklungs-API hat keinen Bericht zurückgegeben.");
  }
  return body.report;
}

export function testVideoEvaluationReportDownloadUrl() {
  return `${TEST_RECORDINGS_API_PATH}/evaluation-report/markdown?download=1`;
}

export async function uploadTestVideoRecording(
  upload: TestVideoRecordingUpload
) {
  const formData = new FormData();
  formData.append("video", upload.blob, "recording");
  formData.append("screenshot", upload.screenshotBlob, "screenshot");
  formData.append(
    "metadata",
    JSON.stringify({
      name: upload.name,
      notes: upload.notes,
      expectedDetection: upload.expectedDetection,
      expectedMedicationProbability: upload.expectedMedicationProbability,
      expectedFallProbability: upload.expectedFallProbability,
      createdAt: upload.createdAt,
      startedAt: upload.startedAt,
      durationMs: upload.durationMs,
      mimeType: upload.mimeType,
      width: upload.width,
      height: upload.height,
      frameRate: upload.frameRate,
      cameraLabel: upload.cameraLabel,
      screenshotWidth: upload.screenshotWidth,
      screenshotHeight: upload.screenshotHeight,
    })
  );

  const response = await fetch(TEST_RECORDINGS_API_PATH, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(
      await responseError(response, "Aufnahme konnte nicht gespeichert werden.")
    );
  }

  const body = (await response.json()) as RecordingResponse;
  if (!body.recording) {
    throw new Error("Die Entwicklungs-API hat keine Aufnahme zurückgegeben.");
  }

  return body.recording;
}

export async function updateTestVideoRecordingAnnotation(
  id: string,
  update: TestVideoRecordingAnnotationUpdate
) {
  const response = await fetch(
    `${TEST_RECORDINGS_API_PATH}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(update),
    }
  );

  if (!response.ok) {
    throw new Error(
      await responseError(
        response,
        "Testvideo-Details konnten nicht gespeichert werden."
      )
    );
  }

  const body = (await response.json()) as RecordingResponse;
  if (!body.recording) {
    throw new Error("Die Entwicklungs-API hat keine Aufnahme zurückgegeben.");
  }
  return body.recording;
}

export async function updateTestVideoRecordingMedicationTest(
  id: string,
  result: MedicationIntakeTestResult,
  diagnostics: MedicationTestDiagnosticsUpload
) {
  const response = await fetch(
    `${TEST_RECORDINGS_API_PATH}/${encodeURIComponent(id)}/medication-test`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ result, diagnostics }),
    }
  );

  if (!response.ok) {
    throw new Error(
      await responseError(
        response,
        "Medikamententest konnte nicht gespeichert werden."
      )
    );
  }

  const body = (await response.json()) as RecordingResponse;
  if (!body.recording) {
    throw new Error("Die Entwicklungs-API hat kein Testergebnis gespeichert.");
  }
  return body.recording;
}

export async function loadTestVideoMedicationDiagnostics(
  recording: TestVideoRecording
) {
  const url = recording.lastMedicationTest?.diagnostics?.diagnosticsUrl;
  if (!url) {
    throw new Error("Für diesen Testlauf sind keine Diagnosedaten gespeichert.");
  }
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(
      await responseError(response, "Diagnosedaten konnten nicht geladen werden.")
    );
  }
  return (await response.json()) as MedicationTestDiagnostics;
}

export function testVideoMedicationDiagnosticsDownloadUrl(
  recording: TestVideoRecording
) {
  const url = recording.lastMedicationTest?.diagnostics?.diagnosticsUrl;
  return url ? `${url}?download=1` : null;
}

export async function deleteTestVideoRecording(id: string) {
  const response = await fetch(
    `${TEST_RECORDINGS_API_PATH}/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );

  if (!response.ok) {
    throw new Error(
      await responseError(response, "Aufnahme konnte nicht gelöscht werden.")
    );
  }
}

export function testVideoDownloadUrl(recording: TestVideoRecording) {
  return `${recording.videoUrl}?download=1`;
}

export function testScreenshotDownloadUrl(recording: TestVideoRecording) {
  return recording.screenshotUrl
    ? `${recording.screenshotUrl}?download=1`
    : null;
}

export function testAnnotationDownloadUrl(recording: TestVideoRecording) {
  return recording.annotationUrl
    ? `${recording.annotationUrl}?download=1`
    : null;
}
