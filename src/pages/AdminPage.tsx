import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { formatMoq } from "../data/seed";
import { useAuth } from "../context/AuthContext";
import { useCatalog } from "../context/CatalogContext";
import {
  displayPhone,
  statusLabel,
  type LocalUser,
  type UserStatus,
} from "../lib/auth";
import {
  listSessionsForUser,
  readDeviceSessionId,
  revokeSession,
  type CloudSession,
} from "../lib/cloudSessions";
import { isValidPin } from "../lib/pin";

export function AdminLoginPage() {
  const { user, adminUnlocked, unlockAdmin } = useAuth();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!user?.isAdmin) return <Navigate to="/" replace />;
  if (adminUnlocked) return <Navigate to="/admin" replace />;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!isValidPin(pin.trim())) {
        setError("請輸入 4 位數字 PIN。");
        return;
      }
      const ok = await unlockAdmin(pin.trim());
      if (!ok) setError("Admin PIN 不正確。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page page-pad">
      <header className="page-header">
        <h1>管理員</h1>
        <p>輸入網站 Admin PIN 以管理報價、用戶同設定。</p>
      </header>
      <form className="checkout-form" onSubmit={onSubmit}>
        <label>
          Admin PIN
          <input
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) =>
              setPin(e.target.value.replace(/\D/g, "").slice(0, 4))
            }
            maxLength={4}
            required
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={busy}
        >
          {busy ? "驗證中…" : "解鎖管理員"}
        </button>
      </form>
    </div>
  );
}

function formatTs(iso: string): string {
  try {
    return new Date(iso).toLocaleString("zh-HK", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function AdminPage() {
  const {
    adminUnlocked,
    lockAdmin,
    changePin,
    user: me,
    refreshUsers,
    setUserStatus,
    cloudAuthConfigured,
    logout,
  } = useAuth();
  const {
    vendors,
    quotations,
    salesWhatsapp,
    setSalesWhatsapp,
    updateVendorMoq,
    applyQuotation,
    resetToSeed,
    productsByVendor,
  } = useCatalog();

  const [vendorId, setVendorId] = useState(vendors[0]?.id ?? "");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState(salesWhatsapp);
  const [pinForm, setPinForm] = useState({
    current: "",
    next: "",
    confirm: "",
  });
  const [users, setUsers] = useState<LocalUser[]>([]);
  const [sessionsOpenFor, setSessionsOpenFor] = useState<string | null>(null);
  const [sessionsByUser, setSessionsByUser] = useState<
    Record<string, CloudSession[]>
  >({});
  const [sessionsBusy, setSessionsBusy] = useState(false);
  const myDeviceSessionId = readDeviceSessionId();

  const selectedVendor = useMemo(
    () => vendors.find((v) => v.id === vendorId),
    [vendors, vendorId],
  );
  const quote = quotations.find((q) => q.vendorId === vendorId);

  useEffect(() => {
    if (!adminUnlocked || !me?.isAdmin) return;
    void refreshUsers().then(setUsers);
  }, [adminUnlocked, me?.isAdmin, refreshUsers]);

  if (!me?.isAdmin) return <Navigate to="/" replace />;
  if (!adminUnlocked) return <Navigate to="/admin/login" replace />;

  const onUpload = async (file: File | null) => {
    if (!file || !vendorId) return;
    setBusy(true);
    setStatus("");
    try {
      const result = await applyQuotation({ vendorId, file });
      setStatus(
        `Uploaded ${file.name} as quotation v${result.version} — ${result.rowCount} products now live (previous list overwritten).`,
      );
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const applyStatus = async (u: LocalUser, next: UserStatus) => {
    const list = await setUserStatus(u.id, next);
    setUsers(list);
    setStatus(`${displayPhone(u.phoneE164)} → ${statusLabel(next)}`);
  };

  const loadSessions = async (userId: string) => {
    if (!cloudAuthConfigured) return;
    setSessionsBusy(true);
    try {
      const list = await listSessionsForUser(userId);
      setSessionsByUser((prev) => ({ ...prev, [userId]: list }));
    } finally {
      setSessionsBusy(false);
    }
  };

  const toggleSessions = (userId: string) => {
    if (sessionsOpenFor === userId) {
      setSessionsOpenFor(null);
      return;
    }
    setSessionsOpenFor(userId);
    void loadSessions(userId);
  };

  const onRevoke = async (userId: string, session: CloudSession) => {
    const isSelfCurrent =
      session.id === myDeviceSessionId && userId === me?.id;
    if (
      !confirm(
        isSelfCurrent
          ? "撤銷這個裝置的登入？你會被登出。"
          : "撤銷此登入工作階段？該裝置下次開啟 App 時會被登出。",
      )
    ) {
      return;
    }
    setSessionsBusy(true);
    try {
      await revokeSession(session.id);
      if (isSelfCurrent) {
        logout();
        return;
      }
      await loadSessions(userId);
      setStatus("已撤銷登入工作階段。");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "撤銷失敗。");
    } finally {
      setSessionsBusy(false);
    }
  };

  return (
    <div className="page page-pad">
      <header className="page-header">
        <h1>管理員</h1>
        <p>新報價會覆蓋該供應商舊產品表。現有貨源已由你上傳嘅報價匯入。</p>
      </header>

      <section className="admin-card">
        <h2>業務 WhatsApp</h2>
        <p className="meta">
          落單訊息只含店舖問候、品名、數量同小計（HKD）。複製時會儲存最近紀錄。
        </p>
        <form
          className="checkout-form"
          onSubmit={(e) => {
            e.preventDefault();
            setSalesWhatsapp(phone);
            setStatus("Sales WhatsApp number saved.");
          }}
        >
          <label>
            WhatsApp number (country code, digits only)
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="85291234567"
              required
            />
          </label>
          <button type="submit" className="btn btn-secondary btn-block">
            Save number
          </button>
        </form>
      </section>

      <section className="admin-card">
        <h2>Upload quotation</h2>
        <p className="meta">
          Accepts Excel/CSV to replace products. PDF/images: send in chat for
          first import, or convert to Excel for self-serve overwrite.
        </p>
        <label>
          Vendor
          <select
            value={vendorId}
            onChange={(e) => setVendorId(e.target.value)}
            className="select-input"
          >
            {vendors.map((vendor) => (
              <option key={vendor.id} value={vendor.id}>
                {vendor.name} ({formatMoq(vendor.moq)})
              </option>
            ))}
          </select>
        </label>

        {selectedVendor && (
          <div className="moq-edit">
            <p className="meta">
              Live SKUs: {productsByVendor(selectedVendor.id).length}
              {quote
                ? ` · Current file: ${quote.fileName} (v${quote.version})`
                : " · No quotation file yet"}
            </p>
            <div className="moq-edit-row">
              <select
                className="select-input"
                value={selectedVendor.moq.type}
                onChange={(e) =>
                  updateVendorMoq(selectedVendor.id, {
                    ...selectedVendor.moq,
                    type: e.target.value as "quantity" | "amount",
                  })
                }
              >
                <option value="amount">MOQ by amount ($)</option>
                <option value="quantity">MOQ by quantity (pcs)</option>
              </select>
              <input
                className="select-input"
                type="number"
                min={1}
                value={selectedVendor.moq.value}
                onChange={(e) =>
                  updateVendorMoq(selectedVendor.id, {
                    ...selectedVendor.moq,
                    value: Number(e.target.value) || 0,
                  })
                }
              />
            </div>
          </div>
        )}

        <label className="upload-box">
          <span>{busy ? "Uploading…" : "Choose PDF, image, Excel, or CSV"}</span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv,application/pdf,image/*"
            disabled={busy}
            onChange={(e) => onUpload(e.target.files?.[0] ?? null)}
          />
        </label>
        {status && <p className="admin-status">{status}</p>}
      </section>

      <section className="admin-card">
        <h2>Quotation versions</h2>
        {quotations.length === 0 ? (
          <p className="meta">No uploads yet — demo catalog is active.</p>
        ) : (
          <ul className="quote-list">
            {quotations.map((q) => {
              const vendor = vendors.find((v) => v.id === q.vendorId);
              return (
                <li key={`${q.vendorId}-${q.version}`}>
                  <strong>{vendor?.name ?? q.vendorId}</strong>
                  <span>
                    v{q.version} · {q.fileName} · {q.rowCount} rows ·{" "}
                    {new Date(q.uploadedAt).toLocaleString()}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="admin-card">
        <h2>管理用戶</h2>
        <p className="meta">
          新註冊為待審批。可批准啟用、停用。唯獨 +852 66169905
          為管理員。
          {cloudAuthConfigured
            ? " 雲端登入已啟用 — 可查看／撤銷各裝置工作階段。"
            : ""}
        </p>
        {!cloudAuthConfigured ? (
          <p className="admin-status admin-status-warn">
            Cloud auth not configured — set VITE_SUPABASE_URL and
            VITE_SUPABASE_ANON_KEY in Cloudflare Pages (Settings → Environment
            variables, Production) and rebuild so Vite can bake them in. Copy
            values from the old Vercel project or Supabase → Project Settings →
            API (Project URL + anon/public key).
          </p>
        ) : null}
        {users.length === 0 ? (
          <p className="meta">未有註冊用戶。</p>
        ) : (
          <ul className="user-admin-list">
            {users.map((u) => (
              <li key={u.id} className="user-admin-item">
                <div className="user-admin-row">
                  <div>
                    <strong>{displayPhone(u.phoneE164)}</strong>
                    <span className="meta">
                      {u.isAdmin ? "Admin · " : ""}
                      {statusLabel(u.status)}
                      {me?.id === u.id ? " · 你" : ""}
                    </span>
                  </div>
                  <div className="user-admin-actions">
                    {cloudAuthConfigured ? (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => toggleSessions(u.id)}
                      >
                        {sessionsOpenFor === u.id ? "收起 Sessions" : "Sessions"}
                      </button>
                    ) : null}
                    {u.status === "pending" ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void applyStatus(u, "enabled")}
                      >
                        批准
                      </button>
                    ) : null}
                    {u.status !== "enabled" && u.status !== "pending" ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void applyStatus(u, "enabled")}
                      >
                        啟用
                      </button>
                    ) : null}
                    {u.status === "enabled" && !u.isAdmin ? (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={me?.id === u.id}
                        onClick={() => void applyStatus(u, "disabled")}
                      >
                        停用
                      </button>
                    ) : null}
                    {u.status === "pending" ? (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => void applyStatus(u, "disabled")}
                      >
                        拒絕
                      </button>
                    ) : null}
                  </div>
                </div>
                {sessionsOpenFor === u.id ? (
                  <div className="session-panel">
                    {sessionsBusy && !sessionsByUser[u.id] ? (
                      <p className="meta">載入 Sessions…</p>
                    ) : (sessionsByUser[u.id] ?? []).length === 0 ? (
                      <p className="meta">此用戶暫無活躍登入裝置。</p>
                    ) : (
                      <ul className="session-list">
                        {(sessionsByUser[u.id] ?? []).map((s) => (
                          <li key={s.id} className="session-row">
                            <div>
                              <strong>{s.label || "Device"}</strong>
                              <span className="meta">
                                建立 {formatTs(s.createdAt)}
                                {" · "}
                                最後活躍 {formatTs(s.lastSeenAt)}
                                {s.id === myDeviceSessionId ? " · 此裝置" : ""}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              disabled={sessionsBusy}
                              onClick={() => void onRevoke(u.id, s)}
                            >
                              撤銷
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={sessionsBusy}
                      onClick={() => void loadSessions(u.id)}
                    >
                      重新整理 Sessions
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-block"
          onClick={() => {
            void refreshUsers().then((list) => {
              setUsers(list);
              setStatus("用戶列表已更新。");
            });
          }}
        >
          重新整理用戶
        </button>
      </section>

      <section className="admin-card">
        <h2>Security</h2>
        <form
          className="checkout-form"
          onSubmit={(e) => {
            e.preventDefault();
            void (async () => {
              if (pinForm.next !== pinForm.confirm) {
                setStatus("新 PIN 兩次輸入唔一致。");
                return;
              }
              if (!isValidPin(pinForm.next)) {
                setStatus("新 PIN 必須為 4 位數字。");
                return;
              }
              const ok = await changePin(pinForm.current, pinForm.next);
              setStatus(ok ? "Admin PIN 已更新。" : "無法更改 PIN。");
              if (ok) setPinForm({ current: "", next: "", confirm: "" });
            })();
          }}
        >
          <label>
            Current PIN
            <input
              type="password"
              inputMode="numeric"
              value={pinForm.current}
              onChange={(e) =>
                setPinForm((s) => ({
                  ...s,
                  current: e.target.value.replace(/\D/g, "").slice(0, 4),
                }))
              }
              maxLength={4}
              required
            />
          </label>
          <label>
            New PIN
            <input
              type="password"
              inputMode="numeric"
              value={pinForm.next}
              onChange={(e) =>
                setPinForm((s) => ({
                  ...s,
                  next: e.target.value.replace(/\D/g, "").slice(0, 4),
                }))
              }
              maxLength={4}
              required
            />
          </label>
          <label>
            Confirm new PIN
            <input
              type="password"
              inputMode="numeric"
              value={pinForm.confirm}
              onChange={(e) =>
                setPinForm((s) => ({
                  ...s,
                  confirm: e.target.value.replace(/\D/g, "").slice(0, 4),
                }))
              }
              maxLength={4}
              required
            />
          </label>
          <button type="submit" className="btn btn-secondary btn-block">
            Change PIN
          </button>
        </form>
        <button
          type="button"
          className="btn btn-ghost btn-block"
          onClick={lockAdmin}
        >
          鎖定管理員（需再輸入 PIN）
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-block"
          onClick={() => {
            if (confirm("Reset catalog to demo seed?")) {
              resetToSeed();
              setStatus("Catalog reset to demo seed.");
            }
          }}
        >
          Reset demo catalog
        </button>
        <Link to="/" className="text-link">
          Back to shop
        </Link>
      </section>
    </div>
  );
}
