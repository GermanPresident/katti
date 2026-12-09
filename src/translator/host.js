// Läuft im unsichtbaren Übersetzer-Fenster: Bergamot (Firefox-Übersetzung) + Spracherkennung.
import { BatchTranslator, TranslatorBacking } from '@browsermt/bergamot-translator/translator.js';
import { francAll } from 'franc-min';

const api = window.kattiUebersetzer;

// Sprachpakete nicht selbst aus dem Netz holen, sondern über Katti (mit Zwischenspeicher).
class KattiBacking extends TranslatorBacking {
  async loadModelRegistery() {
    return api.verzeichnis();
  }

  async fetch(url, checksum) {
    const data = await api.datei(url, checksum);
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }
}

let translator = null;
function getTranslator() {
  if (!translator) {
    const cores = navigator.hardwareConcurrency || 2;
    const options = {
      workers: cores >= 8 ? 2 : 1,
      batchSize: 8,
      downloadTimeout: 0,
      pivotLanguage: 'en',
      onerror: (err) => console.error('Übersetzer-Fehler:', err && err.message)
    };
    translator = new BatchTranslator(options, new KattiBacking(options));
  }
  return translator;
}

// franc kennt ISO-639-3-Kürzel, Mozillas Pakete die kurzen.
const ISO3 = {
  eng: 'en', deu: 'de', fra: 'fr', spa: 'es', ita: 'it', nld: 'nl', por: 'pt', pol: 'pl', ces: 'cs', slk: 'sk',
  slv: 'sl', hrv: 'hr', srp: 'sr', bos: 'bs', bul: 'bg', ron: 'ro', hun: 'hu', ell: 'el', dan: 'da', swe: 'sv',
  nob: 'nb', nno: 'nn', fin: 'fi', est: 'et', lvs: 'lv', lit: 'lt', isl: 'is', rus: 'ru', ukr: 'uk', bel: 'be',
  tur: 'tr', azj: 'az', arb: 'ar', pes: 'fa', heb: 'he', hin: 'hi', ben: 'bn', urd: 'ur', tam: 'ta', tel: 'te',
  mal: 'ml', kan: 'kn', mar: 'mr', guj: 'gu', tha: 'th', vie: 'vi', ind: 'id', zlm: 'ms', tgl: 'tl', jpn: 'ja',
  kor: 'ko', cmn: 'zh-Hans', cat: 'ca', glg: 'gl', eus: 'eu', afr: 'af', uig: 'ug', swh: 'sw', als: 'sq'
};

function erkennen({ text }) {
  const list = francAll(String(text || ''), { minLength: 20 }).slice(0, 3);
  const [first, second] = list;
  if (!first || first[0] === 'und') return { code: '', score: 0 };
  let code = ISO3[first[0]] || '';
  // Traditionelle Schriftzeichen erkennen (franc unterscheidet das nicht).
  if (code === 'zh-Hans' && /[們個這來說時會對開關體]/.test(text)) code = 'zh-Hant';
  // Abstand zur zweitbesten Sprache als grobe Sicherheit.
  const score = second ? Math.min(1, 0.5 + (first[1] - second[1]) * 2) : 1;
  return { code, score, raw: first[0] };
}

async function uebersetzen({ from, to, items }) {
  const t = getTranslator();
  return Promise.all((items || []).map((item) =>
    t.translate({ from, to, text: String(item.text || ''), html: !!item.html })
      .then((res) => res.target.text)
  ));
}

const AUFGABEN = { erkennen, uebersetzen };

api.beiAuftrag(async ({ id, name, payload }) => {
  try {
    const fn = AUFGABEN[name];
    if (!fn) throw new Error('Unbekannte Aufgabe ' + name);
    const result = await fn(payload || {});
    api.antwort({ id, result });
  } catch (err) {
    api.antwort({ id, error: String((err && err.message) || err) });
  }
});
api.bereit();
