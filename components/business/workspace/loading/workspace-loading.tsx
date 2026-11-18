export function WorkspaceLoading() {
  return (
    <div
      className="page-content workspace-loading"
      role="status"
      aria-live="polite"
    >
      <span className="sr-only">正在打开页面…</span>
      <div className="workspace-loading-heading" aria-hidden="true">
        <div />
        <div />
      </div>
      <div className="workspace-loading-panels" aria-hidden="true">
        <div />
        <div />
        <div />
      </div>
    </div>
  );
}
