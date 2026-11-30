import { expect as baseExpect, type Locator } from "@playwright/test";
import type { EditorView } from "@codemirror/view";

// Browser-side equivalent of EditorView.findFromDOM for the installed CM6
// version. Keep this DOM lookup in the test adapter; production exposes no test API.
type SourceElement = HTMLElement & { cmTile: { root: { view: EditorView } } };

export function sourceSnapshot(source: Locator) {
  return source.evaluate((element: SourceElement) => {
    const view = element.cmTile.root.view;
    const { from, to } = view.state.selection.main;
    return {
      value: view.state.doc.toString(),
      from,
      to,
      selected: view.state.sliceDoc(from, to),
      scrollTop: view.scrollDOM.scrollTop,
      scrollLeft: view.scrollDOM.scrollLeft,
    };
  });
}

export async function sourceValue(source: Locator) {
  return (await sourceSnapshot(source)).value;
}

/** 选中指定源码，可保留现有视口、滚到指定高度或滚到选区。 */
export function selectSource(
  source: Locator,
  text: string,
  scrollTop?: number | "selection",
) {
  return source.evaluate(
    (element: SourceElement, { text, scrollTop }) => {
      const view = element.cmTile.root.view;
      const start = view.state.doc.toString().indexOf(text);
      if (start < 0) throw new Error("Source text not found: " + text);
      view.dispatch({
        selection: { anchor: start, head: start + text.length },
        scrollIntoView: scrollTop === "selection",
      });
      view.focus();
      if (typeof scrollTop === "number") view.scrollDOM.scrollTop = scrollTop;
      return view.scrollDOM.scrollTop;
    },
    { text, scrollTop },
  );
}

export const expect = baseExpect.extend({
  async toHaveMarkdown(source: Locator, expected: string | RegExp) {
    const target =
      typeof expected === "string"
        ? expected
        : baseExpect.stringMatching(expected);
    const assertion = baseExpect.poll(() => sourceValue(source));
    try {
      if (this.isNot) await assertion.not.toEqual(target);
      else await assertion.toEqual(target);
      return { pass: !this.isNot, message: () => "Markdown assertion passed" };
    } catch (error) {
      return { pass: this.isNot, message: () => String(error) };
    }
  },
});
