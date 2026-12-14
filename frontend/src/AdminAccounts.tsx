import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiError, apiFetch, type Account } from "./api";
import { Icon } from "./Icon";

const accountsPath = "/api/admin/accounts";
const roleLabels: Record<Account["role"], string> = { admin: "Quản trị viên", member: "Người dùng" };

export function AdminAccounts({ currentAccount, onSessionEnded }: {
  currentAccount: Account;
  onSessionEnded: () => void;
}) {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [editor, setEditor] = useState<Account | "new" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const editing = editor && editor !== "new" ? editor : null;

  useEffect(() => {
    const controller = new AbortController();

    async function loadAccounts() {
      const fallback = "Không tải được tài khoản.";
      try {
        const response = await apiFetch(accountsPath, { signal: controller.signal });
        if (!response.ok) throw new Error(await apiError(response, fallback));
        const saved: Account[] = await response.json();
        if (!controller.signal.aborted) setAccounts(saved);
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : fallback);
      }
    }
    void loadAccounts();
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (editor) editorHeading.current?.focus();
  }, [editor]);

  function openEditor(value: Account | "new" | null) {
    setNotice("");
    setError("");
    setEditor(value);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const password = form.get("password");
    setPending(true);
    setError("");
    const fallback = "Không lưu được tài khoản.";
    try {
      const response = await apiFetch(editing ? `${accountsPath}/${editing.id}` : accountsPath, {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: form.get("username"), role: form.get("role"), password: password || undefined }),
      });
      if (!response.ok) {
        setError(await apiError(response, fallback));
        return;
      }
      const saved: Account = await response.json();
      if (saved.id === currentAccount.id) {
        onSessionEnded();
        return;
      }
      setAccounts((previous) => [...(previous ?? []).filter((account) => account.id !== saved.id), saved]
        .sort((left, right) => left.username.localeCompare(right.username)));
      setEditor(null);
      setNotice(editing ? "Đã cập nhật tài khoản." : "Đã tạo tài khoản.");
    } catch {
      setError(fallback);
    } finally {
      setPending(false);
    }
  }

  async function remove(account: Account) {
    if (pending || !window.confirm(`Xóa tài khoản “${account.username}”?`)) return;
    setPending(true);
    setError("");
    setNotice("");
    const fallback = "Không xóa được tài khoản.";
    try {
      const response = await apiFetch(`${accountsPath}/${account.id}`, { method: "DELETE" });
      if (!response.ok) {
        setError(await apiError(response, fallback));
        return;
      }
      if (account.id === currentAccount.id) {
        onSessionEnded();
        return;
      }
      setAccounts((previous) => previous?.filter((entry) => entry.id !== account.id) ?? []);
      if (editing?.id === account.id) setEditor(null);
      setNotice("Đã xóa tài khoản.");
    } catch {
      setError(fallback);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="collection-page account-page">
      <div className="collection-heading">
        <h1>Quản lý tài khoản</h1>
        <button className="button-primary" type="button" disabled={pending || !accounts} onClick={() => openEditor("new")}>
          <Icon name="plus" /> Tạo tài khoản
        </button>
      </div>
      {error && (
        <div className="app-notice" role="alert">
          <p>{error}</p>
          {!accounts && <button className="button-secondary" type="button" onClick={() => {
            setError("");
            setAttempt(attempt + 1);
          }}>Thử lại</button>}
        </div>
      )}
      {notice && <p className="empty-state" role="status">{notice}</p>}
      {editor && (
        <section className="collection-panel" aria-labelledby="account-editor-title">
          <h2 id="account-editor-title" ref={editorHeading} tabIndex={-1}>{editing ? "Chỉnh sửa tài khoản" : "Tạo tài khoản"}</h2>
          <form key={editing?.id ?? "new"} className="account-form" aria-busy={pending} onSubmit={(event) => void save(event)}>
            <label htmlFor="account-username">Tên đăng nhập</label>
            <input id="account-username" name="username" defaultValue={editing?.username} autoComplete="off"
              autoCapitalize="none" spellCheck={false} minLength={3} maxLength={32} pattern="[A-Za-z0-9_.\-]+" required disabled={pending} />
            <label htmlFor="account-role">Quyền</label>
            <select id="account-role" name="role" defaultValue={editing?.role ?? "member"} disabled={pending}>
              <option value="member">{roleLabels.member}</option>
              <option value="admin">{roleLabels.admin}</option>
            </select>
            <label htmlFor="account-password">{editing ? "Mật khẩu mới" : "Mật khẩu"}</label>
            <input id="account-password" name="password" type="password" autoComplete="new-password"
              minLength={10} maxLength={128} required={!editing} disabled={pending}
              aria-describedby="account-password-hint" />
            <p id="account-password-hint" className="empty-state">{editing
              ? "Ít nhất 10 ký tự. Để trống để giữ mật khẩu hiện tại."
              : "Ít nhất 10 ký tự."}</p>
            {editing?.id === currentAccount.id && <p className="empty-state">Bạn cần đăng nhập lại sau khi lưu.</p>}
            <div className="account-actions">
              <button className="button-primary" type="submit" disabled={pending}>{pending ? "Đang lưu…" : "Lưu tài khoản"}</button>
              <button className="button-secondary" type="button" disabled={pending} onClick={() => openEditor(null)}>Hủy</button>
            </div>
          </form>
        </section>
      )}
      {accounts ? (
        <ul className="collection-panel account-list" aria-label="Tài khoản">
          {accounts.map((account) => (
            <li key={account.id} className="account-row">
              <div>
                <strong>{account.username}</strong>
                <small>{roleLabels[account.role]}{account.id === currentAccount.id ? " · Bạn" : ""}</small>
              </div>
              <div className="account-actions">
                <button className="button-secondary" type="button" disabled={pending} onClick={() => openEditor(account)}
                  aria-label={`Chỉnh sửa ${account.username}`}>Chỉnh sửa</button>
                <button className="button-secondary" type="button" disabled={pending} onClick={() => void remove(account)}
                  aria-label={`Xóa ${account.username}`}>Xóa</button>
              </div>
            </li>
          ))}
        </ul>
      ) : !error && <p className="empty-state" role="status">Đang tải tài khoản…</p>}
    </div>
  );
}
