/** @type {import('next').NextConfig} */
module.exports = {
  async headers() {
    return [{
      source: '/wallpapers/:path*.mp4',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    }];
  },
};
