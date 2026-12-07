// Tyre Roll: Awhitu — the pause sheet: Resume, Restart, Settings, Quit. Over the frozen run, like the settings panel;
// the Android back button (or Esc) resumes.
//
//   new PauseSheet({ root, onResume, onRestart, onSettings, onQuit })
//   .show() .hide() .visible .handleBack()
// The sheet owns nothing: it reports presses; main.js stops and starts the game (game/pause.js).

import { el, ensureUiRoot } from './dom.js';

export class PauseSheet {
  constructor({ root = null, onResume = () => {}, onRestart = () => {}, onSettings = () => {}, onQuit = () => {}, onClose = null } = {}) {
    this.onClose = onClose;        // (once, each time it closes)
    this.root = root || ensureUiRoot();
    this.visible = false;
    const act = (fn) => () => { try { fn(); } catch (e) { console.error(e); } };
    this.resumeBtn = el('button.tr-btn.tr-btn-primary.tr-pause-resume', { type: 'button', onclick: act(onResume) }, '▶ Resume');
    this.panel = el('section.tr-diag.tr-pause', { hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Paused' },
      el('div.tr-panel.tr-diag-card.tr-pause-card', {},
        el('h2.tr-lobby-title', { text: 'Paused' }),
        this.resumeBtn,
        el('button.tr-btn.tr-btn-ghost.tr-pause-btn', { type: 'button', onclick: act(onRestart) }, '↻ Restart throw'),
        el('button.tr-btn.tr-btn-ghost.tr-pause-btn', { type: 'button', onclick: act(onSettings) }, '⚙ Settings'),
        el('button.tr-btn.tr-btn-ghost.tr-pause-btn', { type: 'button', onclick: act(onQuit) }, '✕ Quit to spots')));
    this.onResume = onResume;
    this.root.append(this.panel);
  }

  show() { this.visible = true; this.panel.hidden = false; try { this.resumeBtn.focus({ preventScroll: true }); } catch (_) {} }
  hide() {
    const was = this.visible;
    this.visible = false; this.panel.hidden = true;
    if (was && this.onClose) { try { this.onClose(); } catch (e) { console.error(e); } }
  }
  handleBack() { if (!this.visible) return false; try { this.onResume(); } catch (e) { console.error(e); } return true; }
}
