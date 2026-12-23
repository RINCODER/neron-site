// Сообщает Яндексу (протокол IndexNow), что страницы обновились. Ключ открытый, это не пароль.
import { readFile } from 'node:fs/promises';

const host = 'neronrp.ru';
const key = 'b944de9b21f36cfbd839a81e22448169';

const check = await fetch(`https://${host}/${key}.txt`, { signal: AbortSignal.timeout(20000) }).catch(() => null);
if (!check?.ok || (await check.text()).trim() !== key) {
  console.log('Домен ещё не подключён, пропускаем');
} else {
  const map = await readFile(new URL('../site/sitemap.xml', import.meta.url), 'utf8');
  const urlList = [...map.matchAll(/<loc>([^<]+)/g)].map((m) => m[1]);
  const r = await fetch('https://yandex.com/indexnow', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host, key, urlList }),
    signal: AbortSignal.timeout(20000),
  });
  console.log(`Яндекс ответил: ${r.status}`);
}
