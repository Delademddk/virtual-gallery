"use client";
import { useEffect, useRef, type RefObject, type PointerEvent } from "react";
import type { NavigationInput } from "../three/controls/FirstPerson";

export default function TouchMovement({
  input,
}: {
  input: RefObject<NavigationInput>;
}) {
  const base = useRef<HTMLButtonElement>(null);
  const pointer = useRef<number | null>(null);
  const keys = useRef(new Set<string>());
  function move(x: number, y: number) {
    const length = Math.hypot(x, y);
    const factor = length > 1 ? 1 / length : 1;
    x *= factor;
    y *= factor;
    input.current.move.x = length < 0.08 ? 0 : x;
    input.current.move.y = length < 0.08 ? 0 : y;
    base.current?.style.setProperty("--stick-x", `${x * 34}px`);
    base.current?.style.setProperty("--stick-y", `${y * 34}px`);
  }
  function reset() {
    pointer.current = null;
    keys.current.clear();
    move(0, 0);
  }
  function drag(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerId !== pointer.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    move(
      (event.clientX - bounds.left - bounds.width / 2) / 40,
      (event.clientY - bounds.top - bounds.height / 2) / 40,
    );
  }
  useEffect(() => {
    const clear = () => {
      pointer.current = null;
      keys.current.clear();
      input.current.move.x = input.current.move.y = 0;
      base.current?.style.setProperty("--stick-x", "0px");
      base.current?.style.setProperty("--stick-y", "0px");
    };
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", clear);
    return () => {
      clear();
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", clear);
    };
  }, [input]);
  return (
    <div
      className="touch-movement"
      role="group"
      aria-label="Touch movement controls"
    >
      <button
        ref={base}
        className="movement-joystick"
        aria-label="Movement joystick"
        aria-describedby="joystick-guide"
        onPointerDown={(event) => {
          if (pointer.current !== null || event.button !== 0) return;
          event.preventDefault();
          event.stopPropagation();
          pointer.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag(event);
        }}
        onPointerMove={drag}
        onPointerUp={(event) => {
          if (event.pointerId === pointer.current) reset();
        }}
        onPointerCancel={(event) => {
          if (event.pointerId === pointer.current) reset();
        }}
        onLostPointerCapture={(event) => {
          if (event.pointerId === pointer.current) reset();
        }}
        onBlur={reset}
        onKeyDown={(event) => {
          if (
            !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
              event.key,
            )
          )
            return;
          event.preventDefault();
          event.stopPropagation();
          keys.current.add(event.key);
          move(
            Number(keys.current.has("ArrowRight")) -
              Number(keys.current.has("ArrowLeft")),
            Number(keys.current.has("ArrowDown")) -
              Number(keys.current.has("ArrowUp")),
          );
        }}
        onKeyUp={(event) => {
          if (!keys.current.has(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          keys.current.delete(event.key);
          move(
            Number(keys.current.has("ArrowRight")) -
              Number(keys.current.has("ArrowLeft")),
            Number(keys.current.has("ArrowDown")) -
              Number(keys.current.has("ArrowUp")),
          );
        }}
      >
        <span className="joystick-axis joystick-axis--x" aria-hidden="true" />
        <span className="joystick-axis joystick-axis--y" aria-hidden="true" />
        <span className="joystick-thumb" aria-hidden="true">
          <span />
        </span>
      </button>
      <span className="joystick-caption">DRAG TO WALK</span>
      <span id="joystick-guide" className="sr-only">
        Drag in any direction to walk. Release to stop. You can also focus this
        control and use the arrow keys.
      </span>
    </div>
  );
}
