import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { LetterVoice, pageAt, splitLetter } from "./localReading";

const text = "Liebe Anna!\nWir kommen. Bis morgen!";
const parts = splitLetter(text);

test("sentences preserve text, paragraph boundaries and reading position across pages", () => {
  assert.deepEqual(parts.map(({ start, end, paragraph }) => [paragraph, text.slice(start, end)]), [
    [0, "Liebe Anna!"], [1, "Wir kommen. "], [1, "Bis morgen!"],
  ]);
  assert.equal(pageAt(["Liebe Anna!\n", "Wir ", "kommen."], parts[1].start), 1);
  assert.equal(pageAt(["Liebe Anna!\n", "Wir ", "kommen."], parts[1].start + 4), 2);
});

function setup(t: TestContext, local = true) {
  class Message {
    constructor(public text: string) {}
    voice?: SpeechSynthesisVoice;
    rate?: number;
    onend?: () => void;
  }
  const spoken: Message[] = [];
  const states: string[] = [];
  const offsets: number[] = [];
  const synthesis = {
    getVoices: () => [{ lang: "de-DE", localService: false }, { lang: "de-AT", localService: local }],
    cancel: t.mock.fn(),
    speak: (message: Message) => spoken.push(message),
  };
  const globals = {
    SpeechSynthesisUtterance: Message,
    window: { SpeechSynthesisUtterance: Message, speechSynthesis: synthesis },
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  const speaker = new LetterVoice(state => states.push(state), (_, offset) => offsets.push(offset));
  return { speaker, spoken, offsets, states, synthesis };
}

test("reading a paragraph stays local, tracks sentences and repeats only the last sentence", t => {
  const { speaker, spoken, offsets, states, synthesis } = setup(t);
  speaker.speak(text, parts.filter(part => part.paragraph === 1), 0.9);
  assert.equal(spoken[0].voice?.lang, "de-AT");
  assert.equal(spoken[0].text, "Wir kommen. ");
  spoken[0].onend?.();
  assert.deepEqual(offsets, [parts[1].start, parts[2].start]);
  const stale = spoken[1].onend;
  speaker.changeRate(0.7);
  stale?.();
  assert.equal(spoken[2].text, "Bis morgen!");
  assert.equal(spoken[2].rate, 0.7);
  spoken[2].onend?.();
  assert.equal(states.at(-1), "idle");
  speaker.speak(text, [parts[2]], 0.7);
  assert.equal(spoken[3].text, "Bis morgen!");
  const closed = spoken[3].onend;
  speaker.stop();
  closed?.();
  speaker.changeRate(1);
  assert.equal(spoken.length, 4);
  assert.equal(synthesis.cancel.mock.callCount(), 2);
});

test("no fallback to online German voices", t => {
  const { speaker, spoken, states } = setup(t, false);
  speaker.speak(text, parts, 1);
  assert.equal(spoken.length, 0);
  assert.equal(states.at(-1), "error");
});
