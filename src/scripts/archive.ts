const PAGE_SIZE = 20;
const fold = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/gu, ' ').trim();

export function setupArchive(doc: Document) {
  const form = doc.querySelector<HTMLFormElement>('.filters')!;
  const toolbar = doc.querySelector<HTMLElement>('.toolbar')!;
  const query = doc.querySelector<HTMLInputElement>('#search')!;
  const select = doc.querySelector<HTMLSelectElement>('#category')!;
  const result = doc.querySelector<HTMLElement>('#result')!;
  const clear = doc.querySelector<HTMLButtonElement>('#clear')!;
  const empty = doc.querySelector<HTMLElement>('.empty')!;
  const pagination = doc.querySelector<HTMLElement>('.pagination')!;
  const numbers = pagination.querySelector<HTMLElement>('.pages')!;
  const [prev,next] = pagination.querySelectorAll<HTMLButtonElement>('[data-direction]');
  const entries = Array.from(doc.querySelectorAll<HTMLLIElement>('.records li'), node => ({
    node,
    category: node.dataset.category,
    version: node.dataset.version,
    text: fold(Array.from(node.querySelectorAll('strong, .description, .kind, time'), n => n.textContent || '').join(' ')),
  }));
  let page = 1;
  function render(requested: number) {
    const term = fold(query.value);
    const version = /^v?\d+\.\d+\.\d+$/.test(term) ? term.replace(/^v/, '') : null;
    const hits = entries.filter(row =>
      (!select.value || row.category === select.value) &&
      (version ? row.version === version : row.text.includes(term))
    );
    const last = Math.max(1, Math.ceil(hits.length / PAGE_SIZE));
    page = Number.isSafeInteger(requested) ? Math.min(last, Math.max(1, requested)) : 1;
    const start = (page - 1) * PAGE_SIZE;
    const show = hits.slice(start, start + PAGE_SIZE);
    const visible = new Set(show.map(row => row.node));
    for (const {node} of entries) {
      if (node.hidden === visible.has(node)) node.hidden = !visible.has(node);
    }
    result.textContent = hits.length ? hits.length + '건 중 ' + (start+1) + '–' + (start+show.length) + '번째' : '검색 결과 0건';
    clear.hidden = !query.value && !select.value;
    empty.hidden = hits.length > 0;
    pagination.hidden = last <= 1;
    prev.disabled = page === 1;
    next.disabled = page === last;
    numbers.replaceChildren();
    let previous = 0;
    const middle = Math.min(Math.max(3, page), last - 2);
    for (let i=1; i<=last; i++) {
      if (i !== 1 && i !== last && Math.abs(i - middle) > 1 && last > 5) continue;
      if (previous && previous < i-1) {
        const gap = doc.createElement('span');
        gap.setAttribute('aria-hidden','true');
        gap.textContent = '…';
        numbers.append(gap);
      }
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = String(i);
      button.setAttribute('aria-label', i + ' 페이지');
      if (page === i) button.setAttribute('aria-current','page');
      button.addEventListener('click', () => go(i));
      numbers.append(button);
      previous = i;
    }
  }
  function save(push: boolean) {
    const url = new URL(location.href);
    for (const [key,value] of [['q',query.value.trim()],['type',select.value],['page',page > 1 ? String(page) : '']]) {
      if (value) url.searchParams.set(key,value);
      else url.searchParams.delete(key);
    }
    if (url.href !== location.href) {
      if (push) history.pushState(null,'',url);
      else history.replaceState(null,'',url);
    }
  }
  function go(number: number) {
    render(number);
    save(true);
    form.scrollIntoView({block:'start'});
    doc.querySelector<HTMLAnchorElement>('.records li:not([hidden]) a')?.focus({ preventScroll:true });
  }
  function filter() { render(1);save(false); }
  function restore() {
    const params = new URLSearchParams(location.search);
    query.value = (params.get('q') || '').slice(0,query.maxLength);
    select.value = params.get('type') || '';
    if (select.selectedIndex === -1) select.selectedIndex = 0;
    render(Number(params.get('page')));
  }
  prev.addEventListener('click', () => go(page-1));
  next.addEventListener('click', () => go(page+1));
  form.addEventListener('submit', e => {e.preventDefault();filter()});
  query.addEventListener('input',filter);
  select.addEventListener('change',filter);
  clear.addEventListener('click', () => {form.reset();filter();query.focus()});
  window.addEventListener('popstate',restore);
  window.addEventListener('pageshow',restore);
  restore();
  form.hidden = toolbar.hidden = false;
}
