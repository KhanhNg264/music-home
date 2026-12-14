import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { apiError, apiFetch, sessionExpiredEvent, type Account } from "./api";
import { Icon } from "./Icon";

function LoginPage({ onLogin }: { onLogin: (account: Account) => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const response = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
      });
      if (!response.ok) {
        setError(await apiError(response, "Không đăng nhập được."));
        return;
      }
      const account: Account = await response.json();
      onLogin(account);
    } catch {
      setError("Không kết nối được với máy chủ. Hãy thử lại.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="sign-in-page">
      <section className="collection-panel sign-in-card" aria-labelledby="sign-in-title">
        <div className="wordmark">
          <span className="brand-mark"><Icon name="record" /></span>
          Music Home
        </div>
        <h1 id="sign-in-title">Đăng nhập</h1>
        <form className="account-form" aria-busy={pending} onSubmit={(event) => void signIn(event)}>
          <label htmlFor="login-username">Tên đăng nhập</label>
          <input id="login-username" name="username" autoComplete="username" autoCapitalize="none"
            spellCheck={false} maxLength={32} required readOnly={pending} />
          <label htmlFor="login-password">Mật khẩu</label>
          <input id="login-password" name="password" type="password" autoComplete="current-password"
            maxLength={128} required readOnly={pending} />
          {error && <p className="account-error" role="alert">{error}</p>}
          <button className="button-primary" type="submit" disabled={pending}>{pending ? "Đang đăng nhập…" : "Đăng nhập"}</button>
        </form>
      </section>
    </main>
  );
}

type SessionProps = {
  children: (account: Account, signOut: () => Promise<void>, clearSession: () => void) => ReactNode;
};

export function AccountSession({ children }: SessionProps) {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const sessionExpired = () => setAccount(null);
    window.addEventListener(sessionExpiredEvent, sessionExpired);

    async function loadSession() {
      try {
        const response = await apiFetch("/api/auth/session", { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load session");
        const session: { account: Account | null } = await response.json();
        if (!controller.signal.aborted) setAccount(session.account);
      } catch {
        if (!controller.signal.aborted) setLoadFailed(true);
      }
    }
    void loadSession();
    return () => {
      controller.abort();
      window.removeEventListener(sessionExpiredEvent, sessionExpired);
    };
  }, [attempt]);

  async function signOut() {
    const response = await apiFetch("/api/auth/logout", { method: "POST" });
    if (response.status !== 204) throw new Error("Could not sign out");
    setAccount(null);
  }

  if (account === undefined) {
    return (
      <main className="sign-in-page">
        <div className="collection-panel sign-in-card">
          <p role={loadFailed ? "alert" : "status"}>
            {loadFailed ? "Không kiểm tra được phiên đăng nhập." : "Đang kiểm tra phiên đăng nhập…"}
          </p>
          {loadFailed && <button type="button" className="button-secondary" onClick={() => {
            setLoadFailed(false);
            setAttempt(attempt + 1);
          }}>Thử lại</button>}
        </div>
      </main>
    );
  }
  if (account === null) return <LoginPage onLogin={setAccount} />;
  return children(account, signOut, () => setAccount(null));
}
