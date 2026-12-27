import { readFileSync } from 'node:fs';

// The kiosk loads the device app. This small standalone form runs only on the phone.
export function buildWizard({ universal, connect }) {
  const template = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const index = universal ? template.replaceAll('Omat Lokal', 'Hallo Inge').replaceAll('Omat', 'Inge') :
    connect ? template.replaceAll('Omat Lokal', 'Omat Connect') : template;
  const script = readFileSync(new URL('./wizard.js', import.meta.url), 'utf8');
  return { index, script };
}
