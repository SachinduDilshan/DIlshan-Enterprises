"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { sendHeartbeat } from "@/lib/activityClient";

const INTERVAL = 60_000;          // one signal a minute while the app is open
const IDLE_AFTER = 5 * 60_000;    // no touch, click or key for 5 minutes
const MIN_GAP = 15_000;           // never send more often than this

// Quietly tells the server this person has the app open. Shows nothing on screen.
export function PresenceTracker() {
  const { appUser } = useAuth();
  const pathname = usePathname();
  const uid = appUser?.uid;

  const pathRef = useRef(pathname);
  const lastInput = useRef(Date.now());
  const lastSent = useRef(0);
  const first = useRef(true);
  const beatRef = useRef<((force: boolean) => void) | null>(null);

  pathRef.current = pathname;

  useEffect(() => {
    if (!uid) return;
    first.current = true;

    function beat(force: boolean) {
      const now = Date.now();
      if (!force && now - lastSent.current < MIN_GAP) return;
      if (navigator.onLine === false) return;
      lastSent.current = now;

      const idle = document.hidden || now - lastInput.current > IDLE_AFTER;
      const isFirst = first.current;
      first.current = false;
      sendHeartbeat({ page: pathRef.current, state: idle ? "idle" : "active", first: isFirst });
    }
    beatRef.current = beat;

    function markInput() {
      lastInput.current = Date.now();
    }
    function onVisible() {
      if (!document.hidden) {
        markInput();
        beat(true);
      }
    }
    const onOnline = () => beat(true);

    const events = ["pointerdown", "keydown", "scroll", "touchstart", "mousemove"];
    events.forEach(e => window.addEventListener(e, markInput, { passive: true }));
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);

    beat(true);
    const timer = setInterval(() => beat(true), INTERVAL);

    return () => {
      clearInterval(timer);
      events.forEach(e => window.removeEventListener(e, markInput));
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      beatRef.current = null;
    };
  }, [uid]);

  // Tell the server when they move to another page
  useEffect(() => {
    beatRef.current?.(false);
  }, [pathname]);

  return null;
}