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
