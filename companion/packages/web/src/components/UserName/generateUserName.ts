export const generateUserName = (patient: any): string => {
  const account = patient?.auth0User;
  const metadata = account?.app_metadata;
  const fullName = (...parts: string[]) => parts.filter(Boolean).join(" ").trim();

  return (
    fullName(metadata?.first_name, metadata?.last_name) ||
    fullName(account?.given_name, account?.family_name) ||
    account?.name ||
    fullName(patient?.meta?.firstName, patient?.meta?.lastName) ||
    (patient?.status === "invited" ? patient.email || "invited user" : null)
  );
};
