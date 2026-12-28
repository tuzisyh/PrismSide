import type { RecordedAction } from '../shared/types';

function describeElement(el: HTMLElement): string {
  const aria = el.getAttribute('aria-label') || el.getAttribute('title');
  const placeholder = el.getAttribute('placeholder');
  const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  return (aria || text || placeholder || el.tagName.toLowerCase()).slice(0, 48);
}

function buildCompactSelector(el: HTMLElement): string {
  if (el.id) return `#${CSS.escape(el.id)}`;
  const tag = el.tagName.toLowerCase();
  const name = el.getAttribute('name');
  if (name) return `${tag}[name="${name.replace(/"/g, '\\"')}"]`;
  const role = el.getAttribute('role');
  if (role) return `${tag}[role="${role}"]`;
  return tag;
}

const SENSITIVE_RECORD_PATTERN =
  /(password|passcode|cvv|cvc|csc|cc-number|cc-exp|cardnumber|card_number|bank|otp|verification.?code)/i;

function isSensitiveField(el: HTMLElement): boolean {
  if (el instanceof HTMLInputElement && el.type === 'password') return true;
  const attrs = [
    el.getAttribute('name'),
    el.getAttribute('id'),
    el.getAttribute('autocomplete'),
    el.getAttribute('aria-label'),
    el.getAttribute('placeholder'),
  ]
    .filter(Boolean)
    .join(' ');
  return SENSITIVE_RECORD_PATTERN.test(attrs);
}

function isPrismSideUi(target: HTMLElement): boolean {
  return Boolean(
    target.closest('#prismside-shadow-host') || target.closest('#prismside-agent-live-banner'),
  );
}

export class ActionRecorder {
  private active = false;

  start(): void {
    if (this.active) return;
    this.active = true;
    document.addEventListener('click', this.onClick, true);
    document.addEventListener('change', this.onChange, true);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    document.removeEventListener('click', this.onClick, true);
    document.removeEventListener('change', this.onChange, true);
  }

  private emit(action: RecordedAction): void {
    if (typeof chrome === 'undefined' || !chrome?.runtime?.id) return;
    try {
      chrome.runtime
        .sendMessage({
          type: 'RECORDED_ACTION_EVENT',
          action,
        })
        ?.catch?.(() => {});
    } catch {
      // ignore if extension unloaded
    }
  }

  private onClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target || isPrismSideUi(target)) return;
    const interactive =
      target.closest<HTMLElement>('button, a, [role="button"], [role="tab"], input[type="submit"], input[type="checkbox"], input[type="radio"]') ||
      target;
    if (interactive instanceof HTMLInputElement && ['text', 'search', 'email', 'password'].includes(interactive.type)) {
      return;
    }
    this.emit({
      id: `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      type: 'click',
      url: window.location.href,
      pageTitle: document.title,
      selector: buildCompactSelector(interactive),
      label: describeElement(interactive),
      timestamp: Date.now(),
    });
  };

  private onChange = (e: Event) => {
    const target = e.target as HTMLElement | null;
    if (!target || isPrismSideUi(target)) return;
    if (isSensitiveField(target)) return;
    if (target instanceof HTMLInputElement) {
      if (target.type === 'password') return;
      if (target.type === 'checkbox' || target.type === 'radio') return;
      this.emit({
        id: `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        type: 'type',
        url: window.location.href,
        pageTitle: document.title,
        selector: buildCompactSelector(target),
        label: describeElement(target),
        value: target.value.slice(0, 80),
        timestamp: Date.now(),
      });
    } else if (target instanceof HTMLTextAreaElement) {
      this.emit({
        id: `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        type: 'type',
        url: window.location.href,
        pageTitle: document.title,
        selector: buildCompactSelector(target),
        label: describeElement(target),
        value: target.value.slice(0, 80),
        timestamp: Date.now(),
      });
    } else if (target instanceof HTMLSelectElement) {
      const optText = target.options[target.selectedIndex]?.text || target.value;
      this.emit({
        id: `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        type: 'select',
        url: window.location.href,
        pageTitle: document.title,
        selector: buildCompactSelector(target),
        label: describeElement(target),
        value: optText.slice(0, 60),
        timestamp: Date.now(),
      });
    }
  };
}
