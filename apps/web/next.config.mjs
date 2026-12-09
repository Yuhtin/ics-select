/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@heroui/react'],
  async headers() {
    return [
      // The Python sandbox frame has an opaque origin, so the runtime files it
      // loads are fetched cross-origin and need to be readable from any origin.
      {
        source: '/(pyodide|workers)/:path*',
        headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }],
      },
      // The sandbox document is always sandboxed, however it is opened.
      {
        source: '/workers/python-sandbox.html',
        headers: [{ key: 'Content-Security-Policy', value: 'sandbox allow-scripts' }],
      },
    ];
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
    ],
  },
};

export default nextConfig;
