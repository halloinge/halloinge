export const deviceList = [
  {
    id: "avatarmediki",
    name: "AvatarMediKi",
    description: "Avatar-basierter Medikationsassistent",
    features: ["battery-level"],
    colors: {} as Record<string, string>,
    alt: [] as Array<{
      id: string;
      name: string;
      colors?: Record<string, string>;
    }>,
  },
] as const;

export function deviceByKind(kind?: string) {
  return deviceList.find(({ id }) => id === kind);
}

export function deviceKindHasFeature(feature: string, kind?: string): boolean {
  return deviceByKind(kind)?.features.includes(feature as "battery-level") === true;
}
