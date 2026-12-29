// 通过 GitHub API 读写仓库里的文章。一次发布（正文 + 图片）只产生一个提交，也就只触发一次部署。
const REPO = 'jituo2006/personal-blog';
const BRANCH = 'main';

export interface RepoFile {
  path: string;
  sha: string;
}

/** 写入的文件；content 为 null 表示删除 */
export interface Change {
  path: string;
  content: string | Uint8Array | null;
}

export class GitHubError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export class GitHub {
  constructor(private token: string) {}

  private async call<T>(path: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<T> {
    const res = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'personal-blog-publisher',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const { message } = await res.json<{ message?: string }>().catch(() => ({ message: undefined }));
      throw new GitHubError(res.status, message ?? res.statusText);
    }
    return res.json<T>();
  }

  /** 当前最新的提交 */
  async head(): Promise<string> {
    return (await this.call<{ object: { sha: string } }>(`git/ref/heads/${BRANCH}`)).object.sha;
  }

  /** 某次提交里 dir 目录下的全部文件 */
  async list(commit: string, dir: string): Promise<RepoFile[]> {
    const { tree } = await this.call<{ tree: (RepoFile & { type: string })[] }>(`git/trees/${commit}?recursive=1`);
    return tree.filter((f) => f.type === 'blob' && f.path.startsWith(`${dir}/`)).map(({ path, sha }) => ({ path, sha }));
  }

  async read(sha: string): Promise<string> {
    const { content } = await this.call<{ content: string }>(`git/blobs/${sha}`);
    return Buffer.from(content, 'base64').toString('utf8');
  }

  /** 在 parent 之上提交。期间如果有别的提交进来，GitHub 会拒绝（422），不会覆盖 */
  async commit(parent: string, message: string, changes: Change[]): Promise<void> {
    const tree = await Promise.all(
      changes.map(async ({ path, content }) => {
        const file = { path, mode: '100644', type: 'blob' };
        if (content === null) return { ...file, sha: null };
        if (typeof content === 'string') return { ...file, content };
        const blob = await this.call<{ sha: string }>('git/blobs', {
          content: Buffer.from(content).toString('base64'),
          encoding: 'base64',
        });
        return { ...file, sha: blob.sha };
      }),
    );
    const { sha: treeSha } = await this.call<{ sha: string }>('git/trees', { base_tree: parent, tree });
    const { sha } = await this.call<{ sha: string }>('git/commits', { message, tree: treeSha, parents: [parent] });
    await this.call(`git/refs/heads/${BRANCH}`, { sha, force: false }, 'PATCH');
  }
}
