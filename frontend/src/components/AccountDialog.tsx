import { useEffect, useRef, useState } from "react";

export default function AccountDialog({
  authenticate,
  close,
}: {
  authenticate: (
    name: string,
    password: string,
    mode: "login" | "register",
  ) => Promise<void>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState(""),
    [password, setPassword] = useState("");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      className="account-dialog"
      ref={dialog}
      aria-labelledby="account-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !busy) {
          const b = dialog.current.getBoundingClientRect();
          if (
            e.clientX < b.left ||
            e.clientX > b.right ||
            e.clientY < b.top ||
            e.clientY > b.bottom
          )
            close();
        }
      }}
    >
      <div className="section-head">
        <h2 id="account-heading">
          {mode === "login" ? "登录工作空间" : "创建同事账号"}
        </h2>
        <button className="small-btn" disabled={busy} onClick={close}>
          关闭
        </button>
      </div>
      <p className="muted">
        登录后可使用商品目录，保存并查看自己的布局与报价。
      </p>
      <div className="tabs">
        {(["login", "register"] as const).map((value) => (
          <button
            key={value}
            aria-pressed={mode === value}
            onClick={() => {
              setMode(value);
              setError("");
            }}
          >
            {value === "login" ? "登录" : "创建账号"}
          </button>
        ))}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await authenticate(name, password, mode);
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <label className="field">
          用户名
          <input
            autoFocus
            autoComplete="username"
            required
            minLength={2}
            maxLength={64}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="field">
          密码
          <input
            type="password"
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            required
            minLength={mode === "login" ? 1 : 8}
            maxLength={200}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {mode === "register" && <small>密码至少 8 个字符。</small>}
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button className="primary" disabled={busy}>
            {mode === "login" ? "登录工作空间" : "创建并登录"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
