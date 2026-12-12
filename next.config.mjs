import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

/** Keep production checks isolated: development uses .next; production uses .next-build. */
export default function nextConfig(phase) {
  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next' : '.next-build',
    async redirects() {
      // The online workspace has been retired. Send every old workspace URL to the download page.
      return [
        { source: '/workspace', destination: '/download?from=workspace', permanent: false },
        { source: '/workspace/:path*', destination: '/download?from=workspace', permanent: false },
      ];
    },
  };
}
