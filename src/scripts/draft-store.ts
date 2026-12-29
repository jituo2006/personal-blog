// 把没发布的内容（含图片）存在浏览器的 IndexedDB 里，关掉页面也不会丢
export interface Draft {
  fields: Record<string, string | boolean>;
  /** 正在编辑的已有文章的版本；新文章为空串 */
  sha: string;
  images: File[];
}

const run = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await promise(
    Object.assign(indexedDB.open('write', 1), {
      onupgradeneeded(this: IDBOpenDBRequest) {
        this.result.createObjectStore('draft');
      },
    }),
  );
  try {
    return await promise(action(db.transaction('draft', mode).objectStore('draft')));
  } finally {
    db.close();
  }
};

const promise = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export const loadDraft = (): Promise<Draft | undefined> => run('readonly', (s) => s.get('current'));
export const saveDraft = (draft: Draft): Promise<unknown> => run('readwrite', (s) => s.put(draft, 'current'));
export const clearDraft = (): Promise<unknown> => run('readwrite', (s) => s.delete('current'));
