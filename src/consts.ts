export const SITE = {
  title: '九天之上',
  subtitle: 'Above the Nine Heavens',
  description: '在云层之上写字：技术笔记、阅读与随想。',
  author: '云水谣',
  url: 'https://jituo.cc',
};

export const NAV = [
  { href: '/', label: '首页' },
  { href: '/posts/', label: '文章' },
  { href: '/kb/', label: '知识库' },
  { href: '/tags/', label: '标签' },
  { href: '/search/', label: '搜索' },
  { href: '/about/', label: '关于' },
];

// 评论（Waline）。部署好 Waline 服务端后，把地址填在这里即可启用。
export const COMMENTS = {
  walineServerURL: '',
};

// 访客统计（worker/index.ts）。public 为 true 时在文章页和页脚显示数字；
// 改成 false 后照常统计，但网站上不显示，只能在 Cloudflare 后台查看。
export const STATS = {
  public: true,
};
