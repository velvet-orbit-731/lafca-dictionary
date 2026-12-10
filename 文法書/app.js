'use strict';
// 文法書の画面の動き。目次の開閉と現在位置の表示、例文のラフカ文字表示。
(() => {
  const contents = document.getElementById('contents');
  const toggle = document.getElementById('contents-toggle');
  const script = document.getElementById('lafca-script');
  const links = new Map();
  for (const a of contents.querySelectorAll('a')) links.set(decodeURIComponent(a.hash.slice(1)), a);
  const heads = [...document.querySelectorAll('.book h2, .book h3, .book h4')].filter((h) => links.has(h.id));

  // 例文をラフカ文字で表示する。
  script.addEventListener('change', () => document.body.classList.toggle('lafca-script', script.checked));

  // 狭い画面では、目次をボタンで開閉する。
  const setOpen = (open) => {
    contents.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => setOpen(!contents.classList.contains('open')));
  contents.addEventListener('click', (e) => {
    if (e.target.closest('a')) setOpen(false);
  });

  // 章の見出しを押したときは、その章へ移動し、章の中の目次も開く。
  // 狭い画面では、まず章の中の目次を開き、もう一度押すと章へ移動する。
  const chapters = [...contents.querySelectorAll('details')];
  const go = (hash) => {
    const id = decodeURIComponent(hash.slice(1));
    if (decodeURIComponent(location.hash.slice(1)) === id) document.getElementById(id).scrollIntoView();
    else location.hash = hash;
  };
  for (const summary of contents.querySelectorAll('summary')) {
    summary.addEventListener('click', (e) => {
      const a = summary.querySelector('a');
      if (!a) return;
      e.preventDefault();
      const chapter = summary.parentElement;
      if (contents.classList.contains('open') && !chapter.open) {
        e.stopPropagation();
        for (const d of chapters) d.open = d === chapter;
        return;
      }
      chapter.open = true;
      go(a.hash);
    });
  }

  // 読んでいる節を目次に示し、その章を開く。
  let current = null;
  const mark = () => {
    const line = 80;
    let now = heads[0];
    for (const h of heads) {
      if (h.getBoundingClientRect().top <= line) now = h;
      else break;
    }
    const a = now && links.get(now.id);
    if (!a || a === current) return;
    if (current) current.classList.remove('current');
    current = a;
    a.classList.add('current');
    const chapter = a.closest('details');
    for (const d of chapters) d.open = d === chapter;
    // 目次の中だけを動かして、現在の節を見える位置に置く。
    const box = contents.getBoundingClientRect();
    const item = a.getBoundingClientRect();
    if (item.top < box.top + 8) contents.scrollTop -= box.top + 8 - item.top;
    else if (item.bottom > box.bottom - 8) contents.scrollTop += item.bottom - box.bottom + 8;
  };
  let waiting = false;
  addEventListener('scroll', () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      mark();
    });
  }, { passive: true });
  mark();
})();
