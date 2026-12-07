// Tyre Roll: Awhitu — the Goals screen: each goal, what it pays, and a tick when it is done (game/goals.js decides).
//   new GoalsPanel({ root, list: () => goalList(store), onClose })   .show() .hide() .handleBack() .refresh()
import { el, ensureUiRoot } from './dom.js';

export class GoalsPanel {
  constructor({ root = null, list = () => [], onClose = null } = {}) {
    this.root = root || ensureUiRoot();
    this.list = list; this.onClose = onClose;
    this.visible = false;
    this.closeBtn = el('button.tr-btn.tr-btn-primary.tr-set-done', { type: 'button', onclick: () => this.hide() }, 'Done');
    this.count = el('span.tr-goals-count');
    this.body = el('div.tr-set-body.tr-goals-body', { role: 'list' });
    this.panel = el('section.tr-diag.tr-goals', { hidden: true, role: 'dialog', 'aria-label': 'Goals' },
      el('div.tr-panel.tr-diag-card.tr-set-card', {},
        el('div.tr-set-head', {}, el('h2.tr-lobby-title', {}, 'Goals ', this.count), this.closeBtn),
        this.body));
    this.root.append(this.panel);
  }

  refresh() {
    let goals = [];
    try { goals = this.list() || []; } catch (e) { console.error(e); }
    const done = goals.filter((g) => g.done).length;
    this.count.textContent = `${done} of ${goals.length}`;
    // (done or not is said in words and a tick, never by colour alone)
    this.body.replaceChildren(...goals.map((g) => el('div.tr-goal', { role: 'listitem', class: g.done ? 'is-done' : '' },
      el('span.tr-goal-tick', { 'aria-hidden': 'true', text: g.done ? '✓' : '' }),
      el('span.tr-goal-text', {}, el('span', { text: g.text }), g.progress ? el('span.tr-goal-prog', { text: g.progress }) : null),
      el('span.tr-goal-pay', { text: g.done ? 'Done' : `+${g.credits} cr` }))));
  }

  show() { this.visible = true; this.refresh(); this.panel.hidden = false; try { this.closeBtn.focus({ preventScroll: true }); } catch (_) {} }
  hide() {
    const was = this.visible;
    this.visible = false; this.panel.hidden = true;
    if (was && this.onClose) { try { this.onClose(); } catch (e) { console.error(e); } }
  }
  handleBack() { if (!this.visible) return false; this.hide(); return true; }
}
