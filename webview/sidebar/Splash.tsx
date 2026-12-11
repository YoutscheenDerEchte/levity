// Startanimation der Seitenleiste: großes Logo mit Farbring und Schriftzug, danach gleitet alles
// in die normale Ansicht. Einmal pro Fensterstart (der Host sendet „splash“); abschaltbar (levity.startAnimation).
import { useEffect, useRef, useState } from "react";
import logo from "../shared/logo.png?inline";

const SHOW_MS = 1500;
const LEAVE_MS = 550;

export function Splash({ onLeave, onDone }: { onLeave: () => void; onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  const leave = useRef(onLeave);
  leave.current = onLeave;
  useEffect(() => { if (leaving) leave.current(); }, [leaving]);
  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const a = window.setTimeout(() => setLeaving(true), reduced ? 500 : SHOW_MS);
    const b = window.setTimeout(() => done.current(), (reduced ? 500 : SHOW_MS) + LEAVE_MS);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, []);
  return (
    <div className={`sp ${leaving ? "leave" : ""}`} aria-hidden="true" onClick={() => { setLeaving(true); window.setTimeout(() => done.current(), LEAVE_MS); }}>
      <div className="sp-stage">
        <div className="sp-ring" />
        <div className="sp-glow" />
        <img className="sp-logo" src={logo} alt="" />
      </div>
      <div className="sp-word">Levity</div>
      <div className="sp-line"><span /></div>
    </div>
  );
}
