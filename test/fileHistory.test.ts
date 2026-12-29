import { rm } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { listFileHistory, readFileSnapshot } from '../server/git/changes.ts';
import { gitFixture } from './helpers/gitFixture.ts';

test('이름이 바뀐 파일의 각 커밋에서 당시 경로와 내용을 읽는다', async () => {
  const repo = await gitFixture();
  try {
    const oldPath = '이전 [이름].ts';
    const path = '새 이름.ts';
    const original = 'export const value = 1;\n';
    const modified = 'export const value = 2;\n';
    const originalSha = await repo.commit({ [oldPath]: original }, '파일 작성');
    const renamedSha = await repo.commit({ [oldPath]: null, [path]: original }, '파일 이름 변경');
    const modifiedSha = await repo.commit({ [path]: modified }, '파일 수정');
    const deletedSha = await repo.commit({ [path]: null }, '파일 삭제');

    const entries = await listFileHistory(repo.dir, path, 'HEAD');
    expect(entries.map((entry) => [entry.sha, entry.path, entry.deleted])).toEqual([
      [deletedSha, path, true],
      [modifiedSha, path, false],
      [renamedSha, path, false],
      [originalSha, oldPath, false],
    ]);
    const atRename = await listFileHistory(repo.dir, path, renamedSha);
    expect(atRename.map((entry) => entry.sha)).toEqual([renamedSha, originalSha]);
    expect(await readFileSnapshot(repo.dir, oldPath, originalSha)).toBe(original);
    expect(await readFileSnapshot(repo.dir, path, modifiedSha)).toBe(modified);
    await expect(readFileSnapshot(repo.dir, path, deletedSha)).rejects.toThrow('이 커밋에 파일이 없습니다');
  } finally {
    await rm(repo.dir, { recursive: true, force: true });
  }
});
