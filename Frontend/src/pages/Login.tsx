import { useEffect, useState } from "react";
import type React from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import PageMeta from "@/components/common/PageMeta";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

// TODO: point this at your real contact (mailto: or internal route)
const CONTACT_HREF = "#";
const LOGIN_ANIMATION_QUERY = "(min-width: 900px) and (prefers-reduced-motion: no-preference)";

const styles = `
.lg-root {
  --page: #ffffff;
  --panel: #000000;
  --headline: #ffffff;
  --panel-sub: #9a9a9a;
  --panel-art: url("/images/shape/login-glow-light.webp");
  --panel-art-width: 83%;
  --panel-art-height: 60.4%;
  --panel-inset-block: 2.31vw;
  --panel-inset-inline: 2.06vw;
  --panel-content-top: 9.43vh;
  --panel-edge: #242424;
  --title: #1a1a1a;
  --muted: #9ca3af;
  --field-border: #4b5563;
  --field-text: #1f2937;
  --placeholder: #4b5563;
  --rule: #9ca3af;
  --link: #374151;
  --toggle: #6b7280;
  --logo-filter: none;
  color-scheme: light;
}
.dark .lg-root {
  --page: #000000;
  --panel: #ffffff;
  --headline: #1a1a1a;
  --panel-art: url("/images/shape/login-glow-dark.webp");
  --panel-art-width: 83.08%;
  --panel-art-height: 59.06%;
  --panel-inset-block: 2.222vw;
  --panel-inset-inline: 2.222vw;
  --panel-content-top: 9.77vh;
  --panel-edge: transparent;
  --title: #ffffff;
  --muted: #6b7280;
  --field-border: #9ca3af;
  --field-text: #ffffff;
  --placeholder: #d1d5db;
  --rule: #4b5563;
  --link: #e5e7eb;
  --toggle: #9ca3af;
  --logo-filter: invert(1);
  color-scheme: dark;
}

.dark main.lg-root .lg-headline {
  color: var(--headline);
}

.dark main.lg-root .lg-panel-sub {
  color: var(--panel-sub);
}

.lg-root {
  display: flex;
  min-height: 100vh;
  padding: 16px;
  background: var(--page);
  font-family: inherit;
  box-sizing: border-box;
}
.lg-root *, .lg-root *::before, .lg-root *::after { box-sizing: border-box; }

/* ---------- Left brand panel ---------- */
.lg-panel {
  display: none;
  position: relative;
  isolation: isolate;
  flex-direction: column;
  flex: 0 0 45.556vw;
  align-self: flex-start;
  height: calc(100vh - 2 * var(--panel-inset-block));
  min-height: 22vw;
  overflow: hidden;
  border-radius: 2.222vw;
  box-shadow: inset 0 0 0 1px var(--panel-edge);
  background: var(--panel);
  padding: var(--panel-content-top) 1.667vw 0;
}
.lg-panel::before {
  content: "";
  position: absolute;
  z-index: -1;
  inset: 0;
  pointer-events: none;
  background: var(--panel-art) left bottom / var(--panel-art-width) var(--panel-art-height) no-repeat;
}
.lg-panel-motion {
  position: absolute;
  z-index: -1;
  bottom: 0;
  left: 0;
  width: 95.12%;
  height: 59.375%;
  object-fit: fill;
  pointer-events: none;
  mask-image: linear-gradient(to bottom, transparent, #000 12%),
    linear-gradient(to left, transparent, #000 6%);
  mask-composite: intersect;
}
.lg-root .lg-headline {
  margin: 0;
  color: var(--headline);
  font-weight: 700;
  font-size: 3.889vw;
  line-height: 1.0714;
  letter-spacing: -0.01em;
}
.lg-root .lg-panel-sub {
  margin: 1.111vw 0 0;
  max-width: 95%;
  padding-left: 0.556vw;
  color: var(--panel-sub);
  font-size: 1.111vw;
  line-height: 1.5;
}

/* ---------- Right form ---------- */
.lg-form-side {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: center;
  padding: 48px 24px;
}
.lg-form-wrap { width: 100%; max-width: 620px; }
.lg-logo {
  display: block;
  width: 64px;
  height: 64px;
  object-fit: contain;
  filter: var(--logo-filter);
}
.lg-root .lg-title {
  margin: 3.5vw 0 0;
  color: var(--title);
  font-weight: 700;
  font-size: clamp(40px, 3.6vw, 70px);
  line-height: 1.1;
  letter-spacing: -0.02em;
}
.lg-root .lg-welcome { margin: 18px 0 0; color: var(--muted); font-size: 18px; }
.lg-rule { margin: 36px 0 0; border: 0; border-top: 1px solid var(--rule); }
.lg-form { margin-top: 48px; }
.lg-root .lg-label { display: block; color: var(--muted); font-size: 16px; }
.lg-label + .lg-label { margin-top: 28px; }
.lg-input-wrap { position: relative; margin-top: 16px; }
.lg-input {
  display: block;
  width: 100%;
  height: 52px;
  padding: 0 20px;
  border: 1px solid var(--field-border);
  border-radius: 8px;
  background: transparent;
  color: var(--field-text);
  font-size: 17px;
  font-family: inherit;
  outline: none;
  transition: border-color .15s, box-shadow .15s;
}
.lg-input::placeholder { color: var(--placeholder); opacity: 1; }
.lg-input:focus { border-color: #03A9F4; box-shadow: 0 0 0 4px rgba(3,169,244,.15); }
.lg-input.has-toggle { padding-right: 64px; }
.lg-input:-webkit-autofill,
.lg-input:-webkit-autofill:focus {
  -webkit-text-fill-color: var(--field-text);
  -webkit-box-shadow: 0 0 0 1000px var(--page) inset;
  transition: background-color 9999s ease-in-out 0s;
}
.lg-toggle {
  position: absolute;
  top: 0;
  right: 0;
  height: 100%;
  padding: 0 16px;
  border: 0;
  background: transparent;
  color: var(--toggle);
  font-size: 12px;
  cursor: pointer;
}
.lg-error {
  margin: 24px 0 0;
  padding: 12px 16px;
  border-radius: 8px;
  background: #fef3f2;
  color: #b42318;
  font-size: 14px;
}
.dark .lg-root .lg-error { background: rgba(240,68,56,.1); color: #f97066; }
.lg-submit {
  display: block;
  width: 100%;
  height: 52px;
  margin-top: 40px;
  border: 0;
  border-radius: 8px;
  background: #03A9F4;
  color: #ffffff;
  font-size: 17px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  transition: background-color .15s;
}
.lg-submit:hover { background: #0298DB; }
.lg-submit:disabled { opacity: .6; cursor: not-allowed; }
.lg-root .lg-contact { margin: 36px 0 0; color: var(--muted); font-size: 17px; }
.lg-root .lg-contact a { color: var(--link); text-decoration: underline; text-underline-offset: 2px; }

@media (min-width: 900px) {
  .lg-root { padding: var(--panel-inset-block) var(--panel-inset-inline); }
  .lg-panel { display: flex; }
  .lg-form-side { flex: 1; min-width: 0; }
}
`;

export default function Login() {
  const { user, isLoading, signIn } = useAuth();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [playPanelAnimation, setPlayPanelAnimation] = useState(false);
  const from: unknown = location.state?.from;
  const destination = typeof from === "string" && /^\/(?![\/\\])/.test(from) ? from : "/workspace";

  useEffect(() => {
    const mediaQuery = window.matchMedia(LOGIN_ANIMATION_QUERY);
    const updateAnimationPreference = () => setPlayPanelAnimation(mediaQuery.matches);
    updateAnimationPreference();
    mediaQuery.addEventListener("change", updateAnimationPreference);
    return () => mediaQuery.removeEventListener("change", updateAnimationPreference);
  }, []);

  if (isLoading) return null;
  if (user) return <Navigate to={destination} replace />;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      await signIn(identifier, password);
      navigate(destination, { replace: true });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to sign in.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <PageMeta title="Sign in | Yatzar Operations" description="Sign in to Yatzar Operations" />
      <style>{styles}</style>
      <main className="lg-root">
        {/* Left: brand panel (black in light theme, white in dark theme) */}
        <section className="lg-panel">
          {playPanelAnimation && (
            <video
              key={theme}
              className="lg-panel-motion"
              src={theme === "dark"
                ? "/images/shape/login-glow-dark.mp4"
                : "/images/shape/login-glow.mp4"}
              autoPlay
              loop
              muted
              playsInline
              aria-hidden="true"
            />
          )}
          <h2 className="lg-headline">
            Everything in Sync.<br />
            Every Process in<br />
            Control.
          </h2>
          <p className="lg-panel-sub">
            One centralized platform to manage your company's internal operations, teams, workflows, and business
            processes.
          </p>
        </section>

        {/* Right: form */}
        <section className="lg-form-side">
          <div className="lg-form-wrap">
            <img src="/images/logo/yatzar-logo.png" alt="Yatzar Operations" className="lg-logo" />

            <h1 className="lg-title">Get Started</h1>
            <p className="lg-welcome">Welcome to Yatzar Operations. Let's get Started</p>
            <hr className="lg-rule" />

            <form onSubmit={handleSubmit} className="lg-form">
              <label className="lg-label">
                Email
                <div className="lg-input-wrap">
                  <input
                    required
                    value={identifier}
                    onChange={(event) => setIdentifier(event.target.value)}
                    className="lg-input"
                    autoComplete="username"
                    placeholder="name@company.com"
                  />
                </div>
              </label>

              <label className="lg-label">
                Password
                <div className="lg-input-wrap">
                  <input
                    required
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="lg-input has-toggle"
                    autoComplete="current-password"
                    placeholder="Min. 6 Character"
                  />
                  <button type="button" className="lg-toggle" onClick={() => setShowPassword((visible) => !visible)}>
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </label>

              {error && (
                <p role="alert" className="lg-error">
                  {error}
                </p>
              )}

              <button disabled={isSubmitting} className="lg-submit">
                {isSubmitting ? "Signing in..." : "Login"}
              </button>
            </form>

            <p className="lg-contact">
              Don't have any account ? <a href={CONTACT_HREF}>Contact Managing team</a>
            </p>
          </div>
        </section>
      </main>
    </>
  );
}
