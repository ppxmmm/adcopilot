import {fileURLToPath} from 'node:url';

const mediaOrigin=process.env.AD_MEDIA_ORIGIN;
const mediaRoutes=[
  '/api/:scope(projects|share)/:id/:media(video|poster)',
  '/api/:scope(projects|share)/:id/audio/:segment',
  '/api/projects/:id/export/:format(mp4|wav)'
];

export default {
  poweredByHeader:false,
  turbopack:{root:fileURLToPath(new URL('../',import.meta.url))},
  async rewrites() {
    if(!mediaOrigin)return [];
    const origin=new URL(mediaOrigin).origin;
    return {beforeFiles:mediaRoutes.map(source=>({source,destination:origin+source.replaceAll(/\([^)]*\)/g,'')}))};
  }
};
