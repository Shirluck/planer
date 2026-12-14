const { net } = require('electron');

const { sniff } = require('./media');

const topics = new Map([
  ['design', ['графический дизайн', 'визуальные коммуникации', 'типографика', 'дизайн интерфейса']],
  ['science', ['зрительное восприятие', 'когнитивная психология', 'рабочая память', 'зрительное внимание']],
  ['trend', ['виртуальная реальность', 'компьютерная графика', 'цифровое искусство', 'генеративные модели']]
]);

async function fetchDevelopmentFeed(category) {
  if (category==='behance') return (await readPublic('https://www.behance.net/feeds/projects',1500000)).toString('utf8');
  const list=topics.get(category);
  if (!list) throw Error('Неизвестная рубрика');
  const query=new URLSearchParams({
    filter:'language:ru,has_abstract:true,type:article,primary_location.source.type:journal',
    search:list[Math.floor(Date.now()/86400000)%list.length],
    select:'title,primary_location,doi,publication_year,abstract_inverted_index',per_page:'40'
  });
  const result=JSON.parse((await readPublic('https://api.openalex.org/works?'+query,3500000)).toString('utf8'));
  return result.results.flatMap(paperEntry);
}

// OpenAlex хранит аннотацию как позиции слов. Берём целые предложения из неё, без генерации выводов.
function paperEntry(work){
  const words=[];
  for(const [word,positions] of Object.entries(work.abstract_inverted_index||{})){
    if(Array.isArray(positions))for(const i of positions)if(Number.isInteger(i)&&i>=0&&i<4000)words[i]=word;
  }
  const sentences=words.join(' ').replace(/\s+/g,' ').trim().split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z])/)
    .filter(x=>/[а-яё]{3}/i.test(x)&&x.length>35&&x.length<=560);
  if(!sentences.length)return [];
  const first=sentences[0];
  const next=sentences.slice(1).find(x=>/выявлен|показан|получен|результат|установлен|обнаружен/i.test(x))||sentences[1];
  const summary=next&&first.length+next.length<650?first+' '+next:first;
  const title=work.title?.trim(),source=work.primary_location?.source?.display_name;
  const url=[work.doi,work.primary_location?.landing_page_url].find(u=>typeof u==='string'&&/^https:\/\//.test(u));
  if(!title||!source||!url)return [];
  return [{title:title.slice(0,240),summary,url,source:[source,work.publication_year].filter(Boolean).join(' · ')}];
}

const logos=new Set(['figma','adobe-after-effects','adobe-premiere','adobe-photoshop','blender','notion','github','youtube']);
async function treeLogo(name,media){
  if(!logos.has(name))return null;
  try{
    const id=['github','youtube'].includes(name)?name+'-icon':name;
    const bytes=await readPublic('https://api.iconify.design/logos/'+id+'.svg',128*1024);
    if(sniff(bytes)!=='svg')return null;
    const saved=await media.importBuffer(name+'.svg','image/svg+xml',bytes);
    return saved.ok?saved.meta.id:null;
  }catch{return null;}
}

async function readPublic(url, limit) {
  const response = await net.fetch(url, {
    redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(10000)
  });
  if (!response.ok || !response.body) throw Error('Источник недоступен');
  const chunks = [];
  let size = 0;
  const reader = response.body.getReader();
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw Error('Слишком большой ответ');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
async function developmentCover(raw, media) {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  try {
    const url = new URL(raw);
    const hosts = ['mir-s3-cdn-cf.behance.net'];
    if (url.protocol !== 'https:' || !hosts.includes(url.hostname) || url.port || url.username || url.password) return null;
    const bytes = await readPublic(url.href, 6 * 1024 * 1024);
    const ext = sniff(bytes);
    if (!['jpg','png','webp','avif','gif'].includes(ext)) return null;
    const saved = await media.importBuffer('cover.' + ext, 'image/' + (ext === 'jpg' ? 'jpeg' : ext), bytes);
    return saved.ok ? saved.meta.id : null;
  } catch { return null; }
}
module.exports = {fetchDevelopmentFeed, developmentCover, treeLogo, paperEntry};
