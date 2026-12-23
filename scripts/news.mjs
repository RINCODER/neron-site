// Забирает последние записи открытого Telegram-канала, складывает их в site/assets/news
// и вписывает готовые карточки прямо в страницы: так их сразу видят поисковики.
// Запуск: node scripts/news.mjs   (для проверки можно передать путь к сохранённой странице)
import { readFile, writeFile } from 'node:fs/promises';

const CHANNEL = 'neron_project';
const KEEP = 20;
const DIR = new URL('../site/assets/news/', import.meta.url);

const decode = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&quot;/g, '"').replace(/&#x27;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// HTML записи в обычный текст: без эмодзи и голых ссылок
const plain = (h) => decode(h
  .replace(/<tg-emoji[\s\S]*?<\/tg-emoji>/g, '')
  .replace(/<i class="emoji"[\s\S]*?<\/i>/g, '')
  .replace(/<br\s*\/?>/g, '\n')
  .replace(/<[^>]+>/g, ''))
  .replace(/https?:\/\/\S+/g, '')
  .replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, '')
  .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

const cut = (s, n) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '').replace(/[,.:;—-]+$/, '') + '…');
const when = (iso) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute}`;
};

export function parse(page) {
  const out = [];
  for (const chunk of page.split('tgme_widget_message_wrap').slice(1)) {
    const id = Number(chunk.match(new RegExp(`data-post="${CHANNEL}/(\\d+)"`))?.[1]);
    if (!id || /service_message/.test(chunk)) continue;
    const time = chunk.match(/class="tgme_widget_message_date"[\s\S]*?<time[^>]*datetime="([^"]+)"/)?.[1];
    const start = chunk.search(/<div class="tgme_widget_message_text/);
    if (!time || start < 0) continue; // записи без подписи пропускаем
    const end = chunk.slice(start).search(/<div class="(?:tgme_widget_message_(?:reactions|footer|link_preview)|media_not_supported_cont)|<a class="tgme_widget_message_link_preview/);
    const lines = plain(chunk.slice(start, end < 0 ? undefined : start + end));
    if (!lines.length) continue;
    const photo = chunk.match(/tgme_widget_message_(?:photo_wrap|video_thumb)[^>]*background-image:url\('([^']+)'\)/)?.[1];
    out.push({ id, date: when(time), iso: time, title: cut(lines[0], 90), text: cut(lines.slice(1).join(' '), 220), photo });
  }
  return out.sort((a, b) => b.id - a.id);
}

const file = new URL('news.js', DIR);
const load = async () => {
  const src = await readFile(file, 'utf8');
  return [src, JSON.parse(src.slice(src.indexOf('['), src.lastIndexOf(']') + 1))];
};
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Карточки на главной и в дневнике + дата обновления в sitemap.xml
export async function render() {
  const [, all] = await load();
  const cards = JSON.parse(await readFile(new URL('cards.json', import.meta.url), 'utf8'));
  let changed = false;
  for (const [page, c] of Object.entries(cards)) {
    const url = new URL(`../site/${page}.html`, import.meta.url);
    const was = await readFile(url, 'utf8');
    const list = all.slice(0, c.count).map((n) => c.html.replace(/\{\{(\w+)\}\}/g, (_, k) => (k === 'img'
      ? (n.image ? `<img class="${c.imgClass}" src="${esc(n.image)}" alt="${esc(n.alt)}" loading="lazy">` : '')
      : esc(n[k])))).join('');
    const now = was.replace(/<!--news-->[\s\S]*?<!--\/news-->/, () => `<!--news-->${list}<!--/news-->`);
    if (now !== was) { await writeFile(url, now); changed = true; }
  }
  if (!changed) return;
  const map = new URL('../site/sitemap.xml', import.meta.url);
  const today = new Date().toISOString().slice(0, 10);
  await writeFile(map, (await readFile(map, 'utf8')).replace(/(<loc>[^<]*(?:\/|diary\.html)<\/loc><lastmod>)[^<]*/g, `$1${today}`));
  console.log('Карточки на страницах обновлены');
}

async function update() {
  const [src, old] = await load();
  let page;
  if (process.argv[2]) page = await readFile(process.argv[2], 'utf8');
  else {
    const r = await fetch(`https://t.me/s/${CHANNEL}`, { headers: { 'user-agent': 'Mozilla/5.0 (neronrp.ru news)' }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`Telegram ответил ${r.status}`);
    page = await r.text();
  }
  const posts = parse(page);
  if (!posts.length) throw new Error('Записей не нашлось: возможно, Telegram поменял разметку');
  // берём только записи новее тех, что уже есть на сайте
  const last = Math.max(0, ...old.map((n) => n.id));
  const fresh = [];
  let fixed = 0;
  for (const { photo, ...post } of posts) {
    const saved = old.find((o) => o.id === post.id);
    if (saved ? !saved.retry : post.id <= last) continue;
    const n = saved || post; // retry: в прошлый раз не скачалась картинка
    if (photo) {
      try {
        const r = await fetch(photo, { signal: AbortSignal.timeout(30000) });
        if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) throw new Error(String(r.status));
        await writeFile(new URL(`${n.id}.jpg`, DIR), Buffer.from(await r.arrayBuffer()));
        n.image = `assets/news/${n.id}.jpg`;
        n.alt = `Кадр из записи «${n.title}»`;
        delete n.retry;
        if (saved) fixed++;
      } catch (e) { n.retry = true; console.warn(`Картинка записи ${n.id} не скачалась: ${e.message}`); }
    }
    if (!saved) fresh.push(n);
  }
  if (!fresh.length && !fixed) return console.log('Новых записей нет');
  const all = [...fresh, ...old].sort((a, b) => b.id - a.id).slice(0, KEEP);
  await writeFile(file, src.slice(0, src.indexOf('window.NEWS')) + `window.NEWS = ${JSON.stringify(all, null, 2)};\n`);
  console.log(`Добавлено записей: ${fresh.length}`);
}
if (process.argv[1]?.endsWith('news.mjs')) {
  // страницы собираем в любом случае, даже если Telegram не ответил
  await update().catch((e) => { console.error(e.message); process.exitCode = 1; });
  await render();
}
