export const byId = (id: string): HTMLElement => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id} in index.html`);
  return element;
};

const PHONE = "(max-width: 760px)";

/** Narrow screens have their own layout, with shorter texts. The width is also in style.css. */
export const isPhone = (): boolean => matchMedia(PHONE).matches;
export const onLayoutChange = (run: () => void): void => matchMedia(PHONE).addEventListener("change", run);

export function element(tag: string, text: string, className = ""): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}
