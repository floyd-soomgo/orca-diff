import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import type { Change, FileHistoryEntry, Source } from '../../../server/shared/types.ts';
import { getFileHistory } from '../api.ts';
import { useStore } from '../store.ts';

type Target = { path: string; ref: string };
const useHistoryTarget = create<{ target: Target | null }>(() => ({ target: null }));

export function openFileHistory(path: string, ref = 'HEAD') {
  useHistoryTarget.setState({ target: { path, ref } });
}

export function openChangeHistory(source: Source, change: Change) {
  if (source.kind === 'commits') openFileHistory(change.path, source.to);
  else openFileHistory(change.oldPath ?? change.path);
}

export function FileHistoryDialog() {
  const target = useHistoryTarget((state) => state.target);
  const dialog = useRef<HTMLDialogElement>(null);
  const openFile = useStore((state) => state.openFile);
  const openDiff = useStore((state) => state.openDiff);
  const [selectedShaList, setSelectedShaList] = useState<string[]>([]);
  const [result, setResult] = useState<{ target: Target; entries: FileHistoryEntry[] } | { target: Target; error: string }>();

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    dialog.current?.showModal();
    getFileHistory(target.path, target.ref)
      .then((entries) => { if (!cancelled) setResult({ target, entries }); })
      .catch((error: Error) => { if (!cancelled) setResult({ target, error: error.message }); });
    return () => { cancelled = true; };
  }, [target]);

  if (!target) return null;
  const current = result?.target === target ? result : undefined;
  const selectedEntryList = current && 'entries' in current
    ? current.entries.filter((entry) => selectedShaList.includes(entry.sha))
    : [];
  const canCompare = selectedEntryList.length === 2;
  return (
    <dialog
      className="git-history-dialog"
      ref={dialog}
      aria-labelledby="file-history-title"
      onClose={() => {
        setSelectedShaList([]);
        useHistoryTarget.setState({ target: null });
      }}
    >
      <h2 id="file-history-title">파일 이력</h2>
      <div className="git-history-path">{target.path}</div>
      {!current ? <p role="status">파일 이력을 불러오는 중…</p> : 'error' in current ? (
        <p role="alert">{current.error}</p>
      ) : current.entries.length === 0 ? <p>파일을 변경한 커밋이 없습니다.</p> : (
        <div className="git-history-list file-history-list">
          <ol>
            {current.entries.map(({ sha, subject, author, time, path, deleted }) => {
              const details = (
                <>
                  <div>{subject || '(제목 없는 커밋)'}</div>
                  <small><code title={sha}>{sha.slice(0, 7)}</code> · {author} · {new Date(time * 1000).toLocaleString('ko-KR')}</small>
                  {path !== target.path && <small className="git-history-path">{path}</small>}
                </>
              );
              return (
                <li key={sha}>
                  {!deleted && (
                    <input
                      type="checkbox"
                      aria-label={`비교할 커밋 ${sha.slice(0, 7)}`}
                      checked={selectedShaList.includes(sha)}
                      disabled={canCompare && !selectedShaList.includes(sha)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSelectedShaList((ids) => checked ? [...ids, sha] : ids.filter((id) => id !== sha));
                      }}
                    />
                  )}
                  {deleted ? <div>{details}<small className="git-history-path">이 커밋에서 파일 삭제</small></div> : (
                    <button onClick={() => {
                      openFile(path, undefined, sha);
                      dialog.current?.close();
                    }}>{details}</button>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <form method="dialog" className="comment-actions">
        <button type="button" className="primary" disabled={!canCompare} onClick={() => {
          const [newer, older] = selectedEntryList;
          const source: Source = { kind: 'commits', from: older.sha, to: newer.sha, compareSnapshots: true };
          const change: Change = older.path === newer.path
            ? { path: newer.path, status: 'M', binary: false }
            : { path: newer.path, oldPath: older.path, status: 'R', binary: false };
          openDiff(source, change);
          dialog.current?.close();
        }}>선택한 커밋 비교 ({selectedShaList.length}/2)</button>
        <button autoFocus>닫기</button>
      </form>
    </dialog>
  );
}
