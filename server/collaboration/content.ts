import * as Y from "yjs";
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from "@tiptap/y-tiptap";
import {
  markdownManager,
  documentSchema,
} from "../../lib/collaboration-schema";
import { appearanceSchema } from "../../lib/model";
import type { Resume } from "../../lib/model";
export function fromResume(resume: Resume) {
  const doc = prosemirrorJSONToYDoc(
    documentSchema(),
    markdownManager().parse(resume.markdown),
    "default",
  );
  for (const [k, v] of Object.entries(resume.appearance))
    doc.getMap("appearance").set(k, v);
  doc.getMap("meta").set("title", resume.title);
  doc.getMap("meta").set("plugins", resume.plugins);
  return doc;
}
export function project(doc: Y.Doc, resume: Resume): Resume {
  const markdown = markdownManager().serialize(
    yDocToProsemirrorJSON(doc, "default"),
  );
  const appearance = appearanceSchema.parse(
    Object.keys(doc.getMap("appearance").toJSON()).length
      ? doc.getMap("appearance").toJSON()
      : doc.getMap("meta").get("appearance") || resume.appearance,
  );
  const title = String(doc.getMap("meta").get("title") || resume.title).slice(
    0,
    80,
  );
  const storedPlugins = doc.getMap("meta").get("plugins");
  return {
    ...resume,
    markdown,
    appearance,
    title,
    plugins: Array.isArray(storedPlugins) ? storedPlugins : resume.plugins,
    updatedAt: new Date().toISOString(),
  };
}
export function decode(state: Buffer) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  return doc;
}
