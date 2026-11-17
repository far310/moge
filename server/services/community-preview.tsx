// Compatibility entry for a running Next.js dev process that still references
// the previous TSX module path after the renderer moved to a server-only .ts file.
export { renderCommunityPreview } from './community-preview.ts';
