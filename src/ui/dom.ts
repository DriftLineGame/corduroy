type Kid = Node | string | null | undefined | false;
/** Tiny element builder: h('button.big', { onclick }, 'Text'). */
export function h(tag: string, props?: Record<string, any> | null, ...kids: Kid[]): HTMLElement {
  const [name, ...cls] = tag.split('.');
  const e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const k in props ?? {}) {
    const v = props![k];
    if (k.startsWith('on')) (e as any)[k] = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}
export function svg(markup: string): SVGElement {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild as SVGElement;
}
/** Only touch the page when the text really changes. */
export function put(e: HTMLElement, s: string): boolean {
  if ((e as any)._t === s) return false;
  (e as any)._t = s;
  e.textContent = s;
  return true;
}
