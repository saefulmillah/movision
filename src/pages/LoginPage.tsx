import { useState } from "react";
import type { FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Icon } from "@/components/ui/Icon";
import { useAuth } from "@/context/AuthContext";
import { useForcedTheme } from "@/context/ThemeContext";
import { ApiError } from "@/lib/api";
import movisionMark from "@/assets/presentation/movision-mark.webp";
import styles from "./LoginPage.module.css";

type FormState = "idle" | "submitting";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [state, setState] = useState<FormState>("idle");
  const [error, setError] = useState<string | null>(null);

  // Halaman login selalu Light Mode, apa pun preferensi pengguna / OS.
  useForcedTheme("light");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (state === "submitting") return;
    setError(null);

    if (!username.trim() || !password) {
      setError("Nama pengguna dan kata sandi wajib diisi.");
      return;
    }

    setState("submitting");
    try {
      await login(username.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Nama pengguna atau kata sandi salah.");
      } else if (err instanceof ApiError && err.status === 400) {
        setError("Data login tidak lengkap.");
      } else {
        setError("Tidak dapat terhubung ke server. Coba lagi.");
      }
      setState("idle");
    }
  }

  return (
    // data-theme="light" lokal: token terang terkunci untuk seluruh halaman ini.
    <div className={styles.wrap} data-theme="light">
      <section className={styles.brandPanel}>
        <div className={styles.brandTop}>
          <span className={styles.brandMark}>
            <img src={movisionMark} alt="Movision" />
          </span>
          <span>
            <div className={styles.brandName}>Movision</div>
            <div className={styles.brandSub}>Control Center</div>
          </span>
        </div>

        <div className={styles.brandBody}>
          <span className={styles.eyebrow}>Selamat datang</span>
          <h1 className={styles.headline}>
            Setiap kilometer
            <br />
            terkontrol,
            <br />
            <span className={styles.headlineAccent}>dalam satu kendali.</span>
          </h1>
        </div>

        <div className={styles.brandFoot}>MoVision - by HK</div>
      </section>

      <section className={styles.formPanel}>
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <h2 className={styles.formTitle}>Masuk</h2>
          <p className={styles.formHint}>Gunakan kredensial operator Anda untuk melanjutkan.</p>

          {error && (
            <div className={styles.error} role="alert">
              <Icon name="info" size={15} />
              {error}
            </div>
          )}

          <div className={styles.field}>
            <label className={styles.label} htmlFor="username">
              Nama Pengguna
            </label>
            <div className={styles.inputWrap}>
              <Icon name="user" size={16} className={styles.lead} />
              <input
                id="username"
                className={styles.input}
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="operator"
                autoFocus
              />
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="password">
              Kata Sandi
            </label>
            <div className={styles.inputWrap}>
              <Icon name="lock" size={16} className={styles.lead} />
              <input
                id="password"
                className={styles.input}
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
              <button
                type="button"
                className={styles.reveal}
                onClick={() => setShowPassword((v) => !v)}
                title={showPassword ? "Sembunyikan" : "Tampilkan"}
                aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
              >
                <Icon name={showPassword ? "eye" : "eye"} size={16} />
              </button>
            </div>
          </div>

          <div className={styles.row}>
            <label className={styles.check}>
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              Ingat saya
            </label>
          </div>

          <button className={styles.submit} type="submit" disabled={state === "submitting"}>
            {state === "submitting" ? (
              <>
                <Icon name="refresh-cw" size={16} />
                Memproses…
              </>
            ) : (
              <>
                Masuk
                <Icon name="arrow-left" size={16} style={{ transform: "rotate(180deg)" }} />
              </>
            )}
          </button>

          <div className={styles.divider}>atau</div>

          <button className={styles.sso} type="button" title="Masuk dengan SSO (belum aktif)" disabled>
            <Icon name="key-round" size={16} />
            Masuk dengan SSO
          </button>
        </form>
      </section>
    </div>
  );
}
