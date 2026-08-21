/**
 * refusal.ts — the structured refusal, ported in shape from BooksyBear.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ FOUR PARTS, AND THE ORDER IS THE DESIGN.                             │
 * │                                                                          │
 * │    1. a HEADLINE naming the category of problem — a real heading, so a    │
 * │       screen-reader user can jump to it rather than meeting it by         │
 * │       accident halfway through something else;                           │
 * │    2. the sentence DRIVESHARK OWNS about this particular attempt;         │
 * │    3. what it MEANS, and what to DO — the halves a user actually needs;   │
 * │    4. the raw text from whatever failed, BEHIND A DISCLOSURE.             │
 * │                                                                          │
 * │  Part 4 is behind a disclosure and not inline because a message the app   │
 * │  did not write must never be the whole of what the user sees — and it     │
 * │  stays REACHABLE rather than dropped, because it is the part a support    │
 * │  conversation is about. `shared/ipc.ts` splits `Failure` into `message`   │
 * │  and `detail` for exactly this rendering.                                 │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ A REFUSAL IS STATE, NOT A TOAST, AND THAT IS WHY THIS IS A VIEW AT ALL.
 * `store.ts`: the user is meant to ACT on these, and a message that vanishes
 * while they are reading it is worse than none. It clears when the next request
 * succeeds — `main.ts`'s `unwrap` sets the refusal to `null` on every `ok` — so
 * nothing here needs a dismiss button, and one would be a control that hides a
 * condition rather than resolving it.
 *
 * It mounts into `#feedback` as a CO-TENANT (see the header of `feedback.ts`):
 * this view creates one root and touches only that.
 */

import type { AppState } from '../store.js';
import type { AppActions, View } from './contracts.js';
import { IDS } from '../element-ids.js';
import { el, setText } from './dom.js';
import { PICKER_LABELS } from '../lib/scan-copy.js';
import {
  actionsFor,
  bodyFor,
  guidanceFor,
  headlineFor,
  refusalKindOf,
  type RefusalKind,
} from '../lib/refusal-copy.js';

export interface RefusalDeps {
  actions: AppActions;
}

export function createRefusalView(deps: RefusalDeps): View {
  const host = el(IDS.feedback);

  const root = document.createElement('section');
  root.className = 'refusal';
  root.hidden = true;

  const headline = document.createElement('h2');
  headline.className = 'refusal__headline display';

  /** DriveShark's own sentence about this attempt. Always safe to render. */
  const message = document.createElement('p');
  message.className = 'refusal__message';

  /** What it means. `base.css` marks this selectable — people quote it. */
  const body = document.createElement('p');
  body.className = 'refusal__body';

  const guidance = document.createElement('p');
  guidance.className = 'refusal__guidance';

  const actions = document.createElement('div');
  actions.className = 'refusal__actions';

  const disclosure = document.createElement('details');
  disclosure.className = 'tech';
  const summary = document.createElement('summary');
  summary.className = 'tech__summary';
  summary.textContent = PICKER_LABELS.technicalDetail;
  const detail = document.createElement('pre');
  detail.className = 'tech__body is-selectable';
  disclosure.append(summary, detail);

  root.append(headline, message, body, guidance, actions, disclosure);
  // Ahead of the banners: a refusal is the most specific thing on screen, and
  // the condition a banner describes is usually the one that caused it.
  host.prepend(root);

  /** The kind the buttons were built for, so they are not rebuilt every tick. */
  let renderedKind: RefusalKind | null = null;

  return {
    render(state: Readonly<AppState>): void {
      const refusal = state.refusal;
      if (refusal === null) {
        root.hidden = true;
        // ⚠️ CLOSED ON THE WAY OUT. A disclosure left open would reopen already
        // expanded on the NEXT refusal, showing raw text to somebody who never
        // asked for it — and the two failures would be unrelated.
        disclosure.open = false;
        renderedKind = null;
        return;
      }

      const kind = refusalKindOf(refusal);
      root.hidden = false;
      setText(headline, headlineFor(kind));
      setText(message, refusal.message);
      setText(body, bodyFor(kind));
      setText(guidance, guidanceFor(kind));

      const raw = refusal.detail;
      // A disclosure that opens onto nothing is worse than no disclosure.
      disclosure.hidden = raw === undefined || raw.trim() === '';
      setText(detail, raw ?? '');

      if (kind !== renderedKind) {
        renderedKind = kind;
        renderActions(kind);
      }
    },
  };

  function renderActions(kind: RefusalKind): void {
    actions.replaceChildren(
      ...actionsFor(kind).map((action) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `btn${action.primary === true ? ' btn--primary' : ''}`;
        button.textContent = action.label;
        // ⚠️ A TOKEN CHOOSES THE CALL, NEVER A STRING FROM THE COPY. The label
        // is text somebody may reword; the token is a member of a closed union
        // the compiler checks. Reversing that would make a copy edit able to
        // change which action a button performs.
        button.addEventListener('click', () => {
          if (action.token === 'open-fda-settings') deps.actions.openFdaSettings();
        });
        return button;
      }),
    );
  }
}
