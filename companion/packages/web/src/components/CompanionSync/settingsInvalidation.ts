export function settingsChangedTags(patientId: string) {
  return [
    { type: "apps" as const, id: patientId },
    {
      type: "apps" as const,
      id: `${patientId}-calendar-public-feed`,
    },
  ];
}
