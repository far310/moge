import type { Resume } from "@/types/business/resume/model";
/** Exclude storage identity and timestamps when comparing a user-confirmed draft. */
export function sameResumeContent(a: Resume, b: Resume): boolean {
  const canonical = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(canonical)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([key, value]) => [key, canonical(value)]),
          )
        : value;
  const content = ({ title, markdown, appearance, plugins }: Resume) =>
    canonical({ title, markdown, appearance, plugins });
  return JSON.stringify(content(a)) === JSON.stringify(content(b));
}
