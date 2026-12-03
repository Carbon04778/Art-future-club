import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

/**
 * "Are you human?" check on sign-in, sign-up and forgot-password (Cloudflare
 * Turnstile). Usually invisible to real people.
 *
 * Why: in Nov 2026 bots used the sign-up and reset forms with strangers'
 * addresses (130 of 178 new accounts never confirmed; 140 got a reset within
 * an hour), and Brevo's spam-complaint rate rose to 2%.
 *
 * Supabase checks the token itself once CAPTCHA protection is turned on in its
 * dashboard (with the Turnstile SECRET key). Here only the SITE key is used,
 * from VITE_TURNSTILE_SITE_KEY. Without it the check is not shown and the
 * forms work as before, so this can be deployed before the keys exist.
 *
 * ref: getToken() → a fresh token or null; reset() after every attempt (a
 * token works once).
 */
export const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || "";
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading = null;
function loadScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = SRC;
      s.async = true;
      s.onload = () => resolve(window.turnstile);
      s.onerror = () => { loading = null; reject(new Error("The security check could not load.")); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

const HumanCheck = forwardRef(function HumanCheck({ action = "auth", onState }, ref) {
  const box = useRef(null);
  const widget = useRef(null);
  const token = useRef(null);
  const failed = useRef(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (!SITE_KEY) return undefined;
    let gone = false;
    loadScript().then((ts) => {
      if (gone || !box.current) return;
      widget.current = ts.render(box.current, {
        sitekey: SITE_KEY,
        action,
        theme: "dark",
        appearance: "interaction-only",
        callback: (t) => { token.current = t; failed.current = false; setProblem(""); onState?.("ready"); },
        "expired-callback": () => { token.current = null; onState?.("waiting"); },
        "error-callback": () => { token.current = null; failed.current = true; setProblem("The security check didn't work. Please reload the page and try again."); onState?.("error"); },
      });
    }).catch((e) => { failed.current = true; setProblem(e.message + " Please check your connection and reload."); onState?.("error"); });
    return () => {
      gone = true;
      if (widget.current != null) { try { window.turnstile.remove(widget.current); } catch { /* already gone */ } }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action]);

  useImperativeHandle(ref, () => ({
    /** The token to send with the request, or null when there is no check. */
    getToken: () => (SITE_KEY ? token.current : null),
    /** Why the form cannot be sent yet, or null. */
    blocked: () => {
      if (!SITE_KEY || token.current) return null;
      return failed.current
        ? "The security check didn't work. Please reload the page and try again."
        : "One moment: the security check is still running.";
    },
    reset: () => {
      token.current = null;
      if (SITE_KEY && widget.current != null) { try { window.turnstile.reset(widget.current); } catch { /* not ready */ } }
    },
  }), []);

  if (!SITE_KEY) return null;
  return (
    <div data-testid="human-check">
      <div ref={box} />
      {problem && <p className="mt-2 text-sm text-destructive" role="alert">{problem}</p>}
    </div>
  );
});

export default HumanCheck;
