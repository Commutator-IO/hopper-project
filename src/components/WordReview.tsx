import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LEDGERS, NOTEBOOKS } from '../content/catalogue.ts';
import { sheetPageUrl, sheetUrl } from '../lib/batches.ts';

/**
 * One doubtful word at a time, beside the photograph it was read from.
 *
 * The list further down the page says how much is open. This is for closing
 * it: a short question, the photograph already enlarged on the word, a click,
 * and the next question comes up. The photograph is the Whitney's own file,
 * asked of their server as everywhere else on this site.
 *
 * Answers stay in the reader's browser until they are copied out. They change
 * no reading and declare no batch « checked »: a correction is made in the
 * `.tex`, and the check of a batch is a person's, sheet by sheet.
 */

interface Word {
  id: string;
  kind: 'uncertain' | 'ill' | 'add';
  ledger: string;
  notebook: string | null;
  leaf: string | null;
  ref: number;
  before: string;
  word: string;
  after: string;
  /** Left, top, right, bottom, as fractions of the photograph. */
  box?: [number, number, number, number];
  /** A second reading, offered when the word was framed. */
  alt?: string;
}

type Verdict = 'yes' | 'other' | 'unreadable' | 'hers' | 'ours';
interface Answer {
  verdict: Verdict;
  text?: string;
}
type Answers = Record<string, Answer>;

const KEY = 'hopper-word-review';
const load = (): Answers => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Answers;
  } catch {
    return {};
  }
};

/** The page is in English; the questions are also in French, for a reader who works in it. */
const TEXT = {
  en: {
    title: 'One word at a time',
    ill: 'What is the framed word?',
    illFar: 'What is the missing word on this line?',
    uncertain: (w: string) => `Is the framed word “${w}”?`,
    uncertainFar: (w: string) => `Is this word on the sheet “${w}”?`,
    add: (w: string) => `Is “${w}” written on the sheet?`,
    yes: 'Yes',
    alt: (w: string) => `It reads “${w}”`,
    other: 'Another word',
    send: 'Save',
    unreadable: 'Cannot be read',
    hers: 'Yes, it is there',
    ours: 'No, it is not there',
    skip: 'Skip',
    back: 'Back',
    placeholder: 'What you read',
    framed: 'Framed only',
    all: 'All words',
    left: 'left',
    answered: 'answered',
    copy: 'Copy my answers',
    copied: 'Copied',
    done: 'Nothing left in this list.',
    line: 'On the line:',
    unread: 'unread',
    record: 'The sheet at the Whitney',
    whole: 'Whole sheet',
    close: 'Close up',
    failed: 'The Whitney’s server is not showing this photograph.',
    leaf: 'leaf',
    page: 'page',
    keep: 'Answers stay in this browser until you copy them. They do not change the edition or mark a batch as checked.',
  },
  fr: {
    title: 'Un mot à la fois',
    ill: 'Quel est le mot encadré ?',
    illFar: 'Quel est le mot manquant sur cette ligne ?',
    uncertain: (w: string) => `Le mot encadré est-il « ${w} » ?`,
    uncertainFar: (w: string) => `Ce mot du feuillet est-il « ${w} » ?`,
    add: (w: string) => `« ${w} » est-il écrit sur le feuillet ?`,
    yes: 'Oui',
    alt: (w: string) => `Je lis « ${w} »`,
    other: 'Un autre mot',
    send: 'Enregistrer',
    unreadable: 'Illisible',
    hers: 'Oui, il y est',
    ours: 'Non, il n’y est pas',
    skip: 'Passer',
    back: 'Précédent',
    placeholder: 'Ce que vous lisez',
    framed: 'Avec cadre',
    all: 'Tous les mots',
    left: 'à lire',
    answered: 'lus',
    copy: 'Copier mes réponses',
    copied: 'Copié',
    done: 'Il ne reste rien dans cette liste.',
    line: 'Sur la ligne :',
    unread: 'non lu',
    record: 'Le feuillet au Whitney',
    whole: 'Feuillet entier',
    close: 'Gros plan',
    failed: 'Le serveur du Whitney ne montre pas cette photographie.',
    leaf: 'feuillet',
    page: 'page',
    keep: 'Les réponses restent dans ce navigateur jusqu’à ce que vous les copiiez. Elles ne modifient pas l’édition et ne déclarent aucun lot vérifié.',
  },
};
type Lang = keyof typeof TEXT;

const bookOf = (w: Word) =>
  w.notebook
    ? (NOTEBOOKS.find((n) => n.id === w.notebook)?.short ?? w.notebook)
    : (LEDGERS.find((l) => l.id === w.ledger)?.short ?? w.ledger);

export function WordReview() {
  const [words, setWords] = useState<Word[] | null>(null);
  const [answers, setAnswers] = useState<Answers>(load);
  const [lang, setLang] = useState<Lang>(() => (navigator.language.startsWith('fr') ? 'fr' : 'en'));
  const [framedOnly, setFramedOnly] = useState(true);
  const [id, setId] = useState<string | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const t = TEXT[lang];

  useEffect(() => {
    let alive = true;
    void import('../content/review-words.json').then((m) => {
      if (alive) setWords((m.default as unknown as { items: Word[] }).items);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Frames are placed by hand, a set of sheets at a time; with none waiting,
  // every word is shown.
  const anyFramed = (words ?? []).some((w) => w.box);
  const list = useMemo(
    () => (words ?? []).filter((w) => !framedOnly || !anyFramed || w.box),
    [words, framedOnly, anyFramed],
  );
  const open = list.filter((w) => !answers[w.id]);
  const current = list.find((w) => w.id === id) ?? open[0] ?? null;

  // No answer means « skip »: nothing is kept, and the word comes round again.
  const answer = useCallback(
    (a: Answer | null) => {
      if (!current) return;
      const next = a ? { ...answers, [current.id]: a } : answers;
      setAnswers(next);
      localStorage.setItem(KEY, JSON.stringify(next));
      setTrail((tr) => [...tr, current.id]);
      setText('');
      // The next open word after this one, and round to the start of the list.
      const at = list.indexOf(current);
      const rest = [...list.slice(at + 1), ...list.slice(0, at)];
      setId(rest.find((w) => !next[w.id])?.id ?? null);
    },
    [answers, current, list],
  );

  const back = () => {
    const last = trail.at(-1);
    if (!last) return;
    const next = { ...answers };
    delete next[last];
    setAnswers(next);
    localStorage.setItem(KEY, JSON.stringify(next));
    setTrail(trail.slice(0, -1));
    setText('');
    setId(last);
  };

  if (!words || words.length === 0) return null;
  const given = words.filter((w) => answers[w.id]);

  const copy = async () => {
    const lines = given.map((w) => {
      const a = answers[w.id];
      const said = a.verdict === 'other' ? `reads "${a.text}"` : a.verdict;
      return `- ${w.id} (${bookOf(w)}, ${w.leaf ?? 'no leaf'}, ref ${w.ref}; ours: ${w.word || '[unread]'}): ${said}`;
    });
    await navigator.clipboard.writeText(`Hopper word review, ${given.length} answers\n${lines.join('\n')}\n`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const button =
    'rounded border border-ink-300 bg-white px-3 py-1.5 text-[14px] text-ink-900 transition hover:border-brand-500 hover:text-brand-700';
  const quiet = 'text-[12.5px] text-ink-500 underline underline-offset-2 hover:text-brand-700';

  return (
    <section className="border-b border-ink-200 py-8" lang={lang}>
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
        <h2 className="font-serif text-2xl text-ink-900">{t.title}</h2>
        <span className="tabular text-[13px] text-ink-500">
          {open.length} {t.left}, {given.length} {t.answered}
        </span>
        <span className="ml-auto flex flex-wrap gap-x-4">
          {anyFramed && (
            <button type="button" className={quiet} onClick={() => { setFramedOnly(!framedOnly); setId(null); }}>
              {framedOnly ? t.all : t.framed}
            </button>
          )}
          <button type="button" className={quiet} onClick={() => setLang(lang === 'en' ? 'fr' : 'en')}>
            {lang === 'en' ? 'Français' : 'English'}
          </button>
        </span>
      </div>

      {!current ? (
        <p className="mt-4 text-[15px] text-ink-700">{t.done}</p>
      ) : (
        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <p className="text-[12.5px] text-ink-500">
              {bookOf(current)}
              {current.leaf ? `, ${current.notebook ? t.page : t.leaf} ${current.leaf}` : ''}, ref {current.ref}
            </p>
            <p className="mt-2 font-serif text-2xl leading-snug text-ink-900">
              {current.kind === 'add'
                ? t.add(current.word)
                : current.kind === 'ill'
                  ? current.box ? t.ill : t.illFar
                  : current.box ? t.uncertain(current.word) : t.uncertainFar(current.word)}
            </p>
            <p className="mt-3 text-[14px] leading-relaxed text-ink-600">
              {t.line} {current.before}{' '}
              <mark className="rounded bg-alerte-50 px-1 text-alerte-700">{current.word || `[${t.unread}]`}</mark>{' '}
              {current.after}
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              {current.kind === 'uncertain' && (
                <button type="button" className={button} onClick={() => answer({ verdict: 'yes' })}>
                  {t.yes}
                </button>
              )}
              {current.alt && (
                <button
                  type="button"
                  className={button}
                  onClick={() => answer({ verdict: 'other', text: current.alt })}
                >
                  {t.alt(current.alt)}
                </button>
              )}
              {current.kind === 'add' ? (
                <>
                  <button type="button" className={button} onClick={() => answer({ verdict: 'hers' })}>{t.hers}</button>
                  <button type="button" className={button} onClick={() => answer({ verdict: 'ours' })}>{t.ours}</button>
                </>
              ) : (
                <button type="button" className={button} onClick={() => answer({ verdict: 'unreadable' })}>
                  {t.unreadable}
                </button>
              )}
              <button type="button" className={button} onClick={() => answer(null)}>{t.skip}</button>
            </div>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) answer({ verdict: 'other', text: text.trim() });
                else input.current?.focus();
              }}
            >
              <input
                ref={input}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t.placeholder}
                aria-label={t.other}
                className="min-w-0 flex-1 rounded border border-ink-300 bg-white px-3 py-1.5 text-[14px]"
              />
              <button type="submit" className={button}>{t.send}</button>
            </form>

            <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2">
              {trail.length > 0 && <button type="button" className={quiet} onClick={back}>{t.back}</button>}
              {given.length > 0 && (
                <button type="button" className={quiet} onClick={() => void copy()}>
                  {copied ? t.copied : `${t.copy} (${given.length})`}
                </button>
              )}
              <a className={quiet} href={sheetPageUrl(current.ref)} target="_blank" rel="noreferrer">{t.record}</a>
            </div>
            <p className="prose-note mt-4">{t.keep}</p>
          </div>
          <Photograph key={current.id} word={current} t={t} />
        </div>
      )}
    </section>
  );
}

/** The sheet, opened on the framed word; the whole sheet is one click away. */
function Photograph({ word, t }: { word: Word; t: (typeof TEXT)[Lang] }) {
  const pane = useRef<HTMLDivElement>(null);
  const [close, setClose] = useState(!!word.box);
  const [ratio, setRatio] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const box = word.box;
  // Wide enough that the word fills about a third of the pane, and never so
  // large that the photograph has no more to show.
  const zoom = close && box ? Math.min(4.5, Math.max(1.6, 0.34 / (box[2] - box[0]))) : 1;

  useEffect(() => {
    const el = pane.current;
    if (!el || !ratio) return;
    const w = el.clientWidth * zoom;
    const h = w * ratio;
    if (box && close) {
      el.scrollLeft = ((box[0] + box[2]) / 2) * w - el.clientWidth / 2;
      el.scrollTop = ((box[1] + box[3]) / 2) * h - el.clientHeight / 2;
    } else {
      el.scrollLeft = 0;
      el.scrollTop = 0;
    }
  }, [box, close, ratio, zoom]);

  const pct = (n: number) => `${n * 100}%`;
  return (
    <div>
      <div ref={pane} className="h-[62vh] overflow-auto rounded border border-ink-200 bg-ink-100">
        {failed ? (
          <p className="p-6 text-[14px] text-ink-600">{t.failed}</p>
        ) : (
          <div className="relative" style={{ width: pct(zoom) }}>
            <img
              src={sheetUrl(word.ref)}
              alt=""
              className="block w-full max-w-none"
              onLoad={(e) => setRatio(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)}
              onError={() => setFailed(true)}
            />
            {box && ratio && (
              <span
                className="pointer-events-none absolute rounded-sm border-2 border-alerte-500"
                style={{ left: pct(box[0]), top: pct(box[1]), width: pct(box[2] - box[0]), height: pct(box[3] - box[1]) }}
              />
            )}
          </div>
        )}
      </div>
      {box && (
        <button
          type="button"
          onClick={() => setClose(!close)}
          className="mt-2 text-[12.5px] text-ink-500 underline underline-offset-2 hover:text-brand-700"
        >
          {close ? t.whole : t.close}
        </button>
      )}
    </div>
  );
}
