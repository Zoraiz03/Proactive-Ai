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

// Shell icons (activity bar, title bar, composer).
export const FilesIcon = () => <Icon><path d="M6 1.75h4.5l2.75 2.75v7.25H6zM10.25 1.75V4.75h3" /><path d="M6 4.25H2.75v10H10v-2.5" /></Icon>;
export const SearchIcon = () => <Icon><circle cx="7" cy="7" r="4.25" /><path d="M10.25 10.25L14 14" /></Icon>;
export const BranchIcon = () => <Icon><circle cx="4.25" cy="3.5" r="1.5" /><circle cx="4.25" cy="12.5" r="1.5" /><circle cx="11.75" cy="5" r="1.5" /><path d="M4.25 5v6M11.75 6.5c0 2.75-3 3-7.5 4" /></Icon>;
export const DocsIcon = () => <Icon><path d="M2.5 3.5h11M2.5 6.5h8M2.5 9.5h11M2.5 12.5h6" /></Icon>;
export const GearIcon = () => <Icon><circle cx="8" cy="8" r="2" /><path d="M8 1.75v1.9M8 12.35v1.9M1.75 8h1.9M12.35 8h1.9M3.6 3.6l1.35 1.35M11.05 11.05l1.35 1.35M12.4 3.6l-1.35 1.35M4.95 11.05L3.6 12.4" /></Icon>;
export const SendIcon = () => <Icon><path d="M8 13V3.25M3.75 7.5L8 3.25l4.25 4.25" /></Icon>;
export const FolderIcon = () => <Icon><path d="M1.75 3.25h4.5l1.5 1.75h6.5v7.75H1.75z" /></Icon>;
export const LockIcon = () => <Icon><rect x="3" y="7" width="10" height="7" rx="1.25" /><path d="M5.25 7V5a2.75 2.75 0 0 1 5.5 0v2" /></Icon>;
