// The panel's controls for voice commands: prifly asks for them, and says which one was named.

/** @param {{ id: string, name: string, at: Element, press?: () => void }[]} controls */
export function answerVoice(controls) {
  const tell = () => {
    const targets = controls.map(({ id, name, at }) => {
      const { x, y, width, height } = at.getBoundingClientRect();
      return { id, name, rect: { x, y, width, height } };
    });
    window.parent.postMessage({ type: "prifly-say-targets", targets }, "*");
  };
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    if (event.data?.type === "prifly-say-list") tell();
    if (event.data?.type !== "prifly-say") return;
    const control = controls.find(({ id }) => id === event.data.id);
    if (control?.press) control.press();
    else control?.at.click();
  });
}
