import { strings } from '../strings';

export interface StillFireplace {
  /** Shows the picture alone while the fire may still come back, or with a reason when it will not. */
  show(reason?: 'unsupported' | 'lost'): void;
  hide(): void;
}

/** Swaps the 3D canvas for the drawing in index.html. Uses no 3D code, so it works when that fails. */
export function createStillFireplace(canvas: HTMLCanvasElement): StillFireplace {
  const still = document.querySelector<HTMLElement>('#still');
  if (!still) throw new Error('The page has no #still picture');
  const message = document.createElement('p');
  message.className = 'message';
  // Present but empty from the start, so screen readers announce the text when it is added.
  message.role = 'status';
  message.hidden = true;
  still.after(message);

  const say = (...content: (string | Node)[]) => {
    message.hidden = content.length === 0;
    message.replaceChildren(...content);
  };

  return {
    show(reason) {
      still.hidden = false;
      canvas.hidden = true;
      if (reason === 'unsupported') {
        say(strings.fallback);
      } else if (reason === 'lost') {
        const reload = document.createElement('button');
        reload.type = 'button';
        reload.textContent = strings.reload;
        reload.addEventListener('click', () => window.location.reload());
        say(strings.lost, reload);
      } else {
        say();
      }
    },

    hide() {
      canvas.hidden = false;
      still.hidden = true;
      say();
    },
  };
}
