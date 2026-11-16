"use client";

import { useId } from "react";

/** The original mark's three paper planes unfold independently while work is pending. */
export function FoldedPaperLoader({ compact = false }: { compact?: boolean }) {
  const id = useId();
  return (
    <div
      className={`b-paper-loader${compact ? " is-compact" : ""}`}
      aria-hidden="true"
    >
      <div className="b-paper-loader-shadow" />
      <div className="b-paper-loader-stack">
        <div className="b-paper-loader-leaf is-back" />
        <div className="b-paper-loader-leaf is-middle" />
        <div className="b-paper-loader-sheet">
          <div className="b-paper-loader-corner" />
          <svg
            className="b-paper-loader-mark"
            viewBox="0 0 1560 1080"
            fill="none"
          >
            <defs>
              <linearGradient
                id={`${id}-front`}
                x1="200"
                y1="80"
                x2="650"
                y2="1010"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#079fff" />
                <stop offset=".48" stopColor="#2048fa" />
                <stop offset="1" stopColor="#792cff" />
              </linearGradient>
              <linearGradient
                id={`${id}-back`}
                x1="1140"
                y1="70"
                x2="1390"
                y2="910"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#079fff" />
                <stop offset=".52" stopColor="#0755ff" />
                <stop offset="1" stopColor="#5d4bff" />
              </linearGradient>
              <linearGradient
                id={`${id}-paper`}
                x1="1020"
                y1="300"
                x2="1360"
                y2="1020"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#e8edff" />
                <stop offset="1" stopColor="#cdd6fb" />
              </linearGradient>
            </defs>
            <g className="b-paper-loader-mark-back" fill={`url(#${id}-back)`}>
              <path d="M742 377 1261 71C1367 9 1487 82 1487 185V686L1423 677V267C1423 216 1389 187 1348 208L1044 368C1002 390 980 421 980 469V813C981 855 952 878 905 890L742 377Z" />
              <path d="M1423 735C1456 717 1487 732 1487 765V799C1487 850 1442 881 1381 888L1342 889C1396 866 1423 829 1423 785V735Z" />
            </g>
            <path
              className="b-paper-loader-mark-front"
              d="M66 931V193C66 82 166 11 261 65L977 531V812C977 875 900 924 825 879L407 623V908C407 946 396 967 363 984L233 1033C151 1065 66 1018 66 931Z"
              fill={`url(#${id}-front)`}
            />
            <g className="b-paper-loader-mark-page">
              <path
                d="M992 473C992 430 1005 405 1045 383L1349 221C1382 204 1408 226 1408 265V807C1408 850 1391 874 1355 893L1042 1033C1015 1046 980 1034 980 999L992 473Z"
                fill={`url(#${id}-paper)`}
              />
              <g stroke="#1558ff" strokeWidth="48" strokeLinecap="round">
                <path
                  className="b-paper-loader-mark-line"
                  pathLength="1"
                  d="m1100 521 207-105"
                />
                <path
                  className="b-paper-loader-mark-line"
                  pathLength="1"
                  d="m1101 660 206-105"
                />
                <path
                  className="b-paper-loader-mark-line"
                  pathLength="1"
                  d="m1102 797 205-105"
                />
              </g>
            </g>
          </svg>
          <div className="b-paper-loader-copy">
            <i />
            <i />
            <i />
          </div>
          <div className="b-paper-loader-rule" />
        </div>
      </div>
    </div>
  );
}

export function BrandLoading({ label }: { label: string }) {
  return (
    <div className="b-brand-loading" role="status">
      <FoldedPaperLoader compact />
      <p>{label}</p>
    </div>
  );
}
