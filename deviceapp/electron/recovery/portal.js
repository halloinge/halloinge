/* global window, document */
const api = window.portal;
const message = document.getElementById("message");
api.onStatus(text => { message.textContent = text; });
for (const action of ["close", "reload", "check"]) document.getElementById(action).onclick = async () => {
  const button = document.getElementById(action); button.disabled = true;
  try { await api.action(action); } catch { message.textContent = "Verbindung konnte nicht geprüft werden. Bitte erneut versuchen."; }
  finally { button.disabled = false; }
};
document.getElementById("keyboard").hidden = true;
void api.action("keyboard-mode").then(mode => { document.getElementById("keyboard").hidden = mode !== "web"; });
document.getElementById("keyboard").onclick = async () => {
  if (await api.action("keyboard-mode") !== "web") return;
  const keys = document.getElementById("keys"); keys.hidden = !keys.hidden;
  void api.action("keyboard", !keys.hidden);
};
const keyboard = new window.SimpleKeyboard.default({
  layout: {
    default: ["1 2 3 4 5 6 7 8 9 0 {bksp}", "q w e r t z u i o p ü", "a s d f g h j k l ö ä", "{shift} y x c v b n m ß -", "{symbols} @ . {space} {tab} {enter}"],
    shift: ["! \" § $ % & / ( ) = {bksp}", "Q W E R T Z U I O P Ü", "A S D F G H J K L Ö Ä", "{shift} Y X C V B N M ? _", "{symbols} @ . {space} {tab} {enter}"],
    symbols: ["1 2 3 4 5 6 7 8 9 0 {bksp}", "@ # € $ % & * + - =", "! \" ' : ; , . ? / \\", "{ } [ ] ( ) < > | ~ ^ ` _", "{letters} {space} {tab} {enter}"],
  },
  display: { "{bksp}": "⌫", "{shift}": "⇧", "{symbols}": "#+=", "{letters}": "ABC", "{space}": "Leerzeichen", "{tab}": "Weiter", "{enter}": "Eingabe" },
  useButtonTag: true, preventMouseDownDefault: true,
  onKeyPress(key) {
    if (key === "{shift}") return keyboard.setOptions({ layoutName: keyboard.options.layoutName === "shift" ? "default" : "shift" });
    if (["{symbols}", "{letters}"].includes(key)) return keyboard.setOptions({ layoutName: key === "{symbols}" ? "symbols" : "default" });
    void api.action("key", ({ "{bksp}": "Backspace", "{tab}": "Tab", "{enter}": "Enter", "{space}": " " })[key] || key);
    keyboard.clearInput();
  },
});
