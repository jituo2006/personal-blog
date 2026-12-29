// 接口入口。其余请求都是静态文件，由 Cloudflare 直接返回，不经过这里。
import { posts, type PublishEnv } from './posts';

interface Env extends PublishEnv {
  ASSETS: Fetcher;
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/posts' || pathname.startsWith('/api/posts/')) return posts(request, env);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
