import { useEffect, useMemo, useRef, type PointerEvent } from 'react';

import type { Assets } from '../game/assets';
import { Game, type GameEvents } from '../game/Game';

interface GameViewProps {
  assets: Assets;
  events: GameEvents;
}

/** What the press area reports to the game, one pointer at a time. */
interface PressInput {
  down(id: number): void;
  up(id: number): void;
  releaseAll(): void;
}

/** Mounts the 2D game on a canvas and forwards press input to it. */
export function GameView({ assets, events }: GameViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);

  // Keep the latest callbacks without restarting the game when they change.
  const eventsRef = useRef(events);
  eventsRef.current = events;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }

    const stableEvents: GameEvents = {
      onTheEnd: () => eventsRef.current.onTheEnd(),
    };
    const game = new Game(canvas, assets, stableEvents);
    gameRef.current = game;

    return () => {
      game.dispose();
      gameRef.current = null;
    };
  }, [assets]);

  const input = useMemo<PressInput>(() => ({
    down: id => gameRef.current?.pointerDown(id),
    up: id => gameRef.current?.pointerUp(id),
    releaseAll: () => gameRef.current?.releaseAll(),
  }), []);

  return (
    <>
      <canvas ref={canvasRef}>Canvas is not supported</canvas>
      <PressArea input={input} />
    </>
  );
}

/**
 * The invisible column over the button that takes the input: the left mouse button, a pen or any
 * number of fingers, each reported to the game on its own (the game decides what holds the
 * button). Each pointer is captured, so letting go outside the column (or outside the window)
 * still arrives. The mouse is followed by its left-button bit, since pointer events only report
 * the first button going down and the last one coming up.
 */
function PressArea({ input }: { input: PressInput }) {
  /** The pointers reported as down, so each is reported up exactly once. */
  const down = useRef(new Set<number>());

  useEffect(() => {
    // Switching windows or tabs while holding never sends a pointerup: let go then.
    const releaseAll = () => {
      down.current.clear();
      input.releaseAll();
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        releaseAll();
      }
    };
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [input]);

  const press = (id: number) => {
    if (!down.current.has(id)) {
      down.current.add(id);
      input.down(id);
    }
  };

  // Up, cancel and lost capture can all arrive for the same pointer; only the first one counts.
  const release = (id: number) => {
    if (down.current.delete(id)) {
      input.up(id);
    }
  };

  /** Follows the mouse's left button through presses, chords and releases. */
  const mouseButtons = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.buttons & 1) === 0) {
      release(e.pointerId);
    } else if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      // Only a press that started on the button: not a drag in from elsewhere.
      press(e.pointerId);
    }
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.pointerType === 'mouse') {
      mouseButtons(e);
    } else {
      press(e.pointerId);
    }
  };

  return (
    <div
      className="press-area"
      onPointerDown={onPointerDown}
      onPointerMove={e => e.pointerType === 'mouse' && mouseButtons(e)}
      onPointerUp={e => (e.pointerType === 'mouse' ? mouseButtons(e) : release(e.pointerId))}
      onPointerCancel={e => release(e.pointerId)}
      onLostPointerCapture={e => release(e.pointerId)}
      onContextMenu={e => e.preventDefault()}
    />
  );
}
