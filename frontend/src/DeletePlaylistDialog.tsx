import { useLayoutEffect, useRef, useState } from "react";

type DeletePlaylistDialogProps = {
  name: string;
  saving: boolean;
  onDelete: () => Promise<boolean>;
  onDismiss: () => void;
  onDeleted: () => void;
};

export function DeletePlaylistDialog({ name, saving, onDelete, onDismiss, onDeleted }: DeletePlaylistDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function close() {
    dialogRef.current?.close();
    onDismiss();
  }

  async function confirmDelete() {
    if (saving) return;
    setFailed(false);
    if (await onDelete()) {
      close();
      onDeleted();
    } else {
      setFailed(true);
    }
  }

  return (
    <dialog ref={dialogRef} className="playlist-dialog" aria-labelledby="delete-playlist-title"
      aria-describedby="delete-playlist-description" onCancel={(event) => {
        event.preventDefault();
        if (!saving) close();
      }}>
      <h2 id="delete-playlist-title">Xóa danh sách phát</h2>
      <p id="delete-playlist-description" className="playlist-dialog-track">Xóa danh sách phát “{name}”?</p>
      {failed && <p className="playlist-error" role="alert">Không xóa được danh sách phát. Hãy thử lại.</p>}
      <div className="playlist-dialog-actions">
        <button className="button-secondary" type="button" disabled={saving} onClick={close}>Hủy</button>
        <button className="button-secondary button-danger" type="button" disabled={saving} onClick={() => void confirmDelete()}>
          {saving ? "Đang xóa…" : "Xóa danh sách"}
        </button>
      </div>
    </dialog>
  );
}
