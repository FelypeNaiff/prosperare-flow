import type {NextConfig} from 'next';
import withPWAInit, { runtimeCaching as defaultRuntimeCaching } from '@ducanh2912/next-pwa';

const withPWA = withPWAInit({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  workboxOptions: {
    runtimeCaching: [
      {
        urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith('/api/'),
        handler: 'NetworkOnly',
        method: 'GET',
      },
      ...defaultRuntimeCaching,
    ],
  },
});

const nextConfig: NextConfig = {
  // O App Hosting executa `.next/standalone/server.js`. Declarar o mesmo
  // formato localmente torna o pacote verificavel antes da publicacao.
  output: 'standalone',
  // O ambiente de homologacao local e servido por localhost:3002. Mantemos
  // 127.0.0.1 permitido para que atalhos antigos nao percam os chunks do Next.
  allowedDevOrigins: ['localhost', '127.0.0.1', '192.168.1.79'],
  // Nao compartilhar artefatos entre `next start` e o servidor do emulador.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  outputFileTracingRoot: process.cwd(),
  experimental: {
    serverActions: {
      bodySizeLimit: '25mb', // upload de PDFs para Análise Fiscal IA
    },
  },
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/manifest.json',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'placehold.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**',
      },
    ],
  },
};

export default withPWA(nextConfig);
