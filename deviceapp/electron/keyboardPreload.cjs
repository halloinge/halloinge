/* global document, window, MutationObserver */
// Session preload: isolated from the page, including third-party applications.
// Only field metadata is sent. Never read or transmit typed text or passwords.
const { ipcRenderer } = require('electron');
function focusedField() {
  let field = document.activeElement;
  while (field?.shadowRoot?.activeElement) field = field.shadowRoot.activeElement;
  if (!field || field.disabled || field.readOnly) return null;
  if (field.isContentEditable || field.tagName === 'TEXTAREA') return field;
  return field.tagName === 'INPUT' && ['text', 'search', 'email', 'url', 'tel', 'number', 'password'].includes(field.type) ? field : null;
}
function report() {
  const field = focusedField();
  if (!document.hasFocus() || !field) return;
  ipcRenderer.send('omat-keyboard:context', {
    type: field.type || 'text', inputMode: field.inputMode || '',
    action: field.enterKeyHint || (field.type === 'search' ? 'search' : ''),
    multiline: field.tagName === 'TEXTAREA' || field.isContentEditable,
  });
}
let scrollTimer;
function reveal() {
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    const field = focusedField();
    if (field && document.hasFocus()) field.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }, 80);
}
document.addEventListener('focusin', () => { report(); reveal(); }, true);
window.addEventListener('resize', reveal);
ipcRenderer.on('omat-keyboard:viewport', reveal);
window.addEventListener('DOMContentLoaded', () => {
  new MutationObserver(report).observe(document.documentElement, {
    subtree: true, attributes: true, attributeFilter: ['type', 'inputmode', 'enterkeyhint', 'readonly', 'disabled'],
  });
  report();
});
