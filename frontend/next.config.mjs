/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@warmreach/shared'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
