import { strings } from '../strings';
import { create } from './create';
import { icons } from './icons';

const picture = (content: string) =>
  `<svg viewBox="0 0 120 72" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;

/** The same six steps in the plan and in its progress. */
const steps = [
  [8, 12],
  [48, 12],
  [88, 12],
  [88, 44],
  [48, 44],
  [8, 44],
] as const;
const stepBoxes = steps
  .map(([x, y]) => `<rect x="${x}" y="${y}" width="24" height="16" rx="3"/>`)
  .join('');
const stepArrows =
  '<path d="M34 20h11M42 17l3 3-3 3M74 20h11M82 17l3 3-3 3M100 30v11M97 38l3 3 3-3M86 52H75M78 49l-3 3 3 3M46 52H35M38 49l-3 3 3 3"/>';
const ticks = steps
  .map(([x, y]) => `<path stroke-width="2.5" d="M${x + 7} ${y + 8.5}l3.5 3.5 6.5-7"/>`)
  .join('');

/** How the site came about, in order. Each picture hints at what its document looks like. */
const stages = [
  {
    title: strings.sketch,
    text: strings.sketchText,
    href: 'https://dai.studio/blog/ex-fireplace-v0-design',
    // A few loose notes.
    picture: picture(
      '<g stroke-dasharray="4 4"><path d="M12 12l34-2 1 20-34 2zM66 14l38 3-1 18-38-2zM18 44l36 2-1 16-36-1zM72 46l30-3 1 18-30 2z"/></g>',
    ),
  },
  {
    title: strings.design,
    text: strings.designText,
    href: 'https://dai.studio/blog/ex-fireplace-v1-design',
    // Groups full of detail, joined up.
    picture: picture(
      '<rect x="6" y="6" width="46" height="27" rx="4"/><rect x="68" y="6" width="46" height="27" rx="4"/><rect x="6" y="43" width="46" height="23" rx="4"/><rect x="68" y="43" width="46" height="23" rx="4"/><path d="M52 19h16M29 33v10M91 33v10M52 55h16"/><path fill="currentColor" stroke="none" d="M12 12h15v6H12zM31 12h15v6H31zM12 21h15v6H12zM31 21h15v6H31zM74 12h15v6H74zM93 12h15v6H93zM74 21h15v6H74zM93 21h15v6H93zM12 51h9v7h-9zM25 51h9v7h-9zM38 51h9v7h-9zM74 51h9v7h-9zM87 51h9v7h-9zM100 51h9v7h-9z"/>',
    ),
  },
  {
    title: strings.plan,
    text: strings.planText,
    href: 'https://dai.studio/blog/ex-fireplace-v1-plan',
    picture: picture(stepBoxes + stepArrows),
  },
  {
    title: strings.progress,
    text: strings.progressText,
    href: 'https://dai.studio/blog/ex-fireplace-v1-progress',
    picture: picture(stepBoxes + stepArrows + ticks),
  },
];

const createLink = (href: string, ...content: (Node | string)[]) =>
  create('a', { href, target: '_blank', rel: 'noopener' }, ...content);

function createDialog(): HTMLDialogElement {
  const title = create('h2', { id: 'built-title' }, strings.builtTitle);
  const close = create('button', { type: 'button', innerHTML: icons.close });
  close.ariaLabel = strings.close;
  close.title = strings.close;

  const list = create('ol');
  // Safari drops the meaning of lists that show no numbers.
  list.role = 'list';
  for (const stage of stages) {
    const link = createLink(
      stage.href,
      create('strong', {}, stage.title),
      ' ',
      create('span', {}, stage.text),
    );
    link.insertAdjacentHTML('afterbegin', stage.picture);
    list.append(create('li', {}, link));
  }

  const dialog = create(
    'dialog',
    { id: 'built' },
    // Fills the dialog, so that a click on the dialog itself is one outside it.
    create(
      'div',
      {},
      create('header', {}, title, close),
      create('p', {}, strings.builtIntro),
      list,
      create(
        'footer',
        {},
        createLink('https://dai.studio', strings.makerSite),
        createLink('https://about.dai.studio', strings.makerDocs),
        createLink('https://github.com/dai-studio/ex-fireplace', strings.source),
      ),
    ),
  );
  dialog.setAttribute('aria-labelledby', title.id);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  return dialog;
}

/** Makes the badge open a dialog. Without JavaScript it stays a link to DAI Studio. */
export function setUpBuiltWith(badge: HTMLAnchorElement): void {
  const dialog = createDialog();
  badge.after(dialog);
  badge.role = 'button';
  badge.ariaHasPopup = 'dialog';

  badge.addEventListener('click', (event) => {
    // Leave "open in a new tab" and the like to the browser.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // Safari does not focus what is clicked, and the dialog returns focus to where it was.
    badge.focus();
    dialog.showModal();
  });
  // Links react to Enter only, buttons to Space as well.
  badge.addEventListener('keydown', (event) => {
    if (event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) badge.click();
  });
}
