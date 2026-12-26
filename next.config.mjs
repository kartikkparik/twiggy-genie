import path from 'node:path';

/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self)' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

const corsHeaders = [
  { key: 'Access-Control-Allow-Origin', value: '*' },
  { key: 'Access-Control-Allow-Methods', value: 'GET, POST, PATCH, DELETE, OPTIONS' },
  {
    key: 'Access-Control-Allow-Headers',
    value: 'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
  },
];

const nextConfig = {
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  poweredByHeader: false,
  webpack: (config) => {
    // Resolve the '@/' alias (same as tsconfig paths) explicitly for webpack.
    config.resolve.alias = {
      ...config.resolve.alias,
      '@': path.resolve(process.cwd(), 'src'),
    };
    return config;
  },
  // Make sure the dataset JSON files are traced into the serverless bundle.
  outputFileTracingIncludes: {
    '/**': ['./data/**/*'],
  },
  async headers() {
    return [
      { source: '/(.*)', headers: securityHeaders },
      { source: '/mcp', headers: corsHeaders },
      { source: '/api/:path*', headers: corsHeaders },
    ];
  },
};

export default nextConfig;
