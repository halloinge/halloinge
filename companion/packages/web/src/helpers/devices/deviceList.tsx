import AvatarMediKi from "./AvatarMediKi.png";

export const avatarMediKiDevice = {
  id: "avatarmediki",
  name: "Hallo Inge",
  description: "Avatar-basierter Medikationsassistent",
  image: AvatarMediKi,
  features: ["battery-level"],
  battery: { min: 3300, max: 4200 },
  analog: false,
};

const deviceList = [avatarMediKiDevice];

export default deviceList;

export function deviceByKind(kind?: string): typeof avatarMediKiDevice | undefined {
  return kind === avatarMediKiDevice.id ? avatarMediKiDevice : undefined;
}

export function deviceByDeviceName(): false {
  return false;
}

export function deviceKindHasFeature(
  feature: string,
  kind?: string,
  deviceAlt?: string,
): boolean {
  void deviceAlt;
  return deviceByKind(kind)?.features.includes(feature) === true;
}
