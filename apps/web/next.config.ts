import type { NextConfig } from 'next';

const apiTarget = process.env.API_ORIGIN ?? 'http://localhost:8787';

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiTarget}/api/:path*` }];
  },
};

export default nextConfig;
