// 16px line icons that take the surrounding text colour.
import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const NewFileIcon = () => <Icon><path d="M9 1.75H3.75v12.5h4M9 1.75l3.25 3.25V7.5M9 1.75V5h3.25" /><path d="M11.75 9.5v5M9.25 12h5" /></Icon>;
export const NewFolderIcon = () => <Icon><path d="M7.5 12.75H1.75v-9.5h4.5l1.5 1.75h6.5V7.5" /><path d="M11.75 9.5v5M9.25 12h5" /></Icon>;
export const RefreshIcon = () => <Icon><path d="M13.25 8a5.25 5.25 0 1 1-1.6-3.77" /><path d="M13.25 2v3h-3" /></Icon>;
export const CollapseAllIcon = () => <Icon><path d="M5.25 4.75v-3h9v9h-3" /><path d="M1.75 5.25h9v9h-9zM4 9.75h4.5" /></Icon>;
export const ChevronIcon = ({ open }: { open: boolean }) => <Icon><path d={open ? "M4 6l4 4 4-4" : "M6 4l4 4-4 4"} /></Icon>;
export const FileIcon = () => <Icon><path d="M9.25 2H4v12h8.25V5zM9.25 2v3h3" /></Icon>;
