/** The same button on the home page and the tools page. Chrome only takes extensions on a computer, so phones do not see it. */
export function AddToChrome({ href, download, onClick }: { href: string; download?: boolean; onClick?: () => void }) {
  return <a className="add-chrome" href={href} download={download} onClick={onClick}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 4a2 2 0 0 1 4 0v2h4a1 1 0 0 1 1 1v4h-1.500a2.200 2.200 0 0 0 0 4.400H19V19a1 1 0 0 1-1 1h-4v-1.500a2.200 2.200 0 0 0-4.400 0V20H6a1 1 0 0 1-1-1v-4H4a2 2 0 0 1 0-4h1V7a1 1 0 0 1 1-1h4z" />
    </svg>Add to Chrome</a>;
}
