import { useMemo, useState } from 'react';
import { Page } from './components/Frame.tsx';
import { WordReview } from './components/WordReview.tsx';
import { LEDGERS, NOTEBOOKS, SHEETS } from './content/catalogue.ts';
import QUEUE from './content/review-queue.json';
import { url } from './lib/base.ts';
import { REPO } from './lib/report.ts';

/**
 * What a person still has to look at, and where.
 *
 * ## Why this page exists
 *
 * The home page says that nothing here has been checked sheet by sheet by a
 * person, and the method page prints the arithmetic of it. Neither of them
 * says what checking would consist of. This does: the batches nobody has read
 * against the photographs, the readings the pass flagged as doubtful, the
 * words it could not read at all, the rows whose figures do not reconcile, and
 * the identifications that are a judgement rather than a match.
 *
 * It is a worklist and not a verdict. Every item is a question about one spot
 * of one sheet, with a link that opens that sheet beside its photograph, which
 * is the only place the question can be settled.
 *
 * ## What it does not do
 *
 * It changes no reading. A correction belongs in the `.tex` file that holds the
 * reading, so that the apparatus and the TEI move with it. The one-at-a-time
 * view (`WordReview`) keeps a reader's answers in their browser only until they
 * are copied out and sent, and neither it nor the list declares a batch
 * checked: that is a person's, sheet by sheet, in `transcripts/status.json`.
 */

type Kind = 'unchecked' | 'uncertain' | 'ill' | 'add' | 'arithmetic' | 'unparsed' | 'likely';

interface Item {
  id: string;
  kind: Kind;
  ledger: string | null;
  notebook: string | null;
  batch: number | null;
  leaf: string | null;
  ref: string | null;
  section: string | null;
  link: string | null;
  word?: string;
  before?: string;
  after?: string;
  sheets?: number;
  work?: string | null;
  reason?: string;
  rowText?: string;
  figures?: { gross: number; rate: string; net: number; written: number | null };
  from?: string;
  to?: string;
  why?: string;
}

const ITEMS = QUEUE.items as Item[];
const TOTALS = QUEUE.totals as Partial<Record<Kind, number>>;

/**
 * The kinds, in the order the work is worth doing.
 *
 * The unchecked batches lead because they are the whole job and the rest are
 * samples of it. Inside that, the figures come before the words: a misread
 * price is cited and a misread adjective is not.
 */
const KINDS: { key: Kind; label: string; asks: string }[] = [
  {
    key: 'unchecked',
    label: 'Batches no person has read',
    asks:
      'Open the batch, put the transcription beside the photographs and go down it sheet by ' +
      'sheet. This is the only check that clears a batch, and only a person may declare it, by ' +
      'naming the batch in transcripts/status.json.',
  },
  {
    key: 'arithmetic',
    label: 'Figures that do not reconcile',
    asks:
      'The receipt she wrote is not the price less the commission written beside it. Read all ' +
      'three off the leaf. Every one of these so far has been the ledger saying more than the ' +
      'check could, rather than a misreading, but that is what wants confirming.',
  },
  {
    key: 'unparsed',
    label: 'Rows the parser would not read',
    asks:
      'The row is on the sheet and outside every total on the accounts page, for the reason ' +
      'given. Some of these are the ledger refusing to be tabular and some are a reading to ' +
      'fix; only the photograph says which.',
  },
  {
    key: 'uncertain',
    label: 'Readings offered and flagged',
    asks:
      'The pass read the marked words this way and said it was not sure. Confirm the reading, ' +
      'give a better one, or decide the word cannot be read and should become \\ill{}.',
  },
  {
    key: 'ill',
    label: 'Words nobody could read',
    asks:
      'A hole in the reading, never a guess. A person at the photograph may simply see it, and ' +
      'the surrounding words are here so you can tell what kind of word is missing.',
  },
  {
    key: 'add',
    label: 'Insertions written before the macro split',
    asks:
      'Until the two were separated, one macro stood for the writer’s own insertion and for ' +
      'what the transcriber supplies. Every \\add{} older than that split is a question: did ' +
      'she write this above the line, or did we supply it? The first stays \\add{}, the second ' +
      'becomes \\supplied{}.',
  },
  {
    key: 'likely',
    label: 'Identifications that are a judgement',
    asks:
      'The ledger’s title and a museum’s are not the same words, and this site has decided ' +
      'they are the same work. The link carries a * for exactly this reason. Confirm it against ' +
      'the catalogue, or say it is two works.',
  },
];

/** What the item's link opens, since three of the kinds are not one sheet. */
const OPENS: Record<Kind, string> = {
  unchecked: 'open the batch',
  likely: 'open the index',
  uncertain: 'open the sheet',
  ill: 'open the sheet',
  add: 'open the sheet',
  arithmetic: 'open the sheet',
  unparsed: 'open the sheet',
};

const named = (id: string | null, notebook: string | null) =>
  notebook
    ? NOTEBOOKS.find((n) => n.id === notebook)?.short ?? notebook
    : LEDGERS.find((l) => l.id === id)?.short ?? id ?? '';

/** Where the item stands, in the words a reader of the book would use. */
function place(i: Item): string {
  const book = named(i.ledger, i.notebook);
  if (i.kind === 'likely') return 'the works index';
  if (i.kind === 'unchecked') {
    return i.notebook ? `${book}, the whole notebook` : `${book}, batch ${i.batch}`;
  }
  const leaf = i.leaf ? `${i.notebook ? 'page' : 'leaf'} ${i.leaf}` : 'an unnumbered leaf';
  return `${book}, ${leaf}`;
}

const money = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ReviewPage() {
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const shown = useMemo(() => (kind === 'all' ? ITEMS : ITEMS.filter((i) => i.kind === kind)), [kind]);

  // The size of the job, which is the totals and not what is listed: the
  // apparatus kinds are sampled, so a page that counted its own rows would
  // report the sample as the work.
  const work = useMemo(
    () => KINDS.reduce((n, k) => n + (TOTALS[k.key] ?? 0), 0),
    [],
  );
  const unchecked = TOTALS.unchecked ?? 0;

  return (
    <Page path="/review/">
      <header className="border-b border-ink-200 py-10">
        <h1 className="font-serif text-3xl text-ink-900">What still wants a person</h1>
        <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-ink-700">
          Every reading on this site was made by a machine on a first pass, and none of it has
          been checked against the photographs sheet by sheet. This is the list that follows from
          saying so: where somebody has to look, what the question is, and a link that opens the
          sheet beside the photograph it was read from.
        </p>
        <p className="prose-note mt-3 max-w-3xl">
          The list is read off the transcriptions, off{' '}
          <code className="font-mono text-[12.5px]">transcripts/status.json</code>, off the
          accounts and off the declared work aliases, by{' '}
          <code className="font-mono text-[12.5px]">npm run review</code>. Nothing on it is typed
          in by hand, so it cannot flatter the state of the edition, and it grows when a batch
          lands rather than when somebody remembers to add to it.
        </p>

        <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4">
          <Stat n={work} label="questions outstanding" />
          <Stat n={unchecked} label="batches unread by a person" />
          <Stat n={SHEETS.length} label="sheets in the archive" />
          <Stat n={QUEUE.answered} label="answered so far" />
        </dl>
      </header>

      <WordReview />

      <section className="border-b border-ink-200 py-8">
        <h2 className="font-serif text-2xl text-ink-900">How to read this list</h2>
        <div className="mt-3 max-w-3xl space-y-3 text-[14.5px] leading-relaxed text-ink-700">
          <p>
            The counts above and beside each heading are the true totals. The items under the
            apparatus headings are a <strong>sample</strong>, a couple of each kind from each
            batch, because there are {(TOTALS.uncertain ?? 0) + (TOTALS.ill ?? 0)} flagged and
            unread words in the corpus and a page listing all of them is a page nobody opens. The
            sample is where to start. The total is the size of the job, and answering a batch{'’'}s
            sample does not make the batch checked: only a person going down it sheet by sheet
            does that, and only a person may say so.
          </p>
          <p>
            Nothing here is a defect report. A flagged reading is the apparatus working: the pass
            said it was unsure, and said so in the file. What would be a defect is a doubtful
            figure printed as though it were certain, and this page exists so the doubtful ones
            stay countable.
          </p>
          <p>
            An answer belongs in the{' '}
            <code className="font-mono text-[13px]">.tex</code> file that holds the reading, so
            that the apparatus, the TEI and the derived tables all move with it. Each item below
            carries a link that opens the sheet, and{' '}
            <a
              href={url('/contribute/')}
              className="text-brand-700 underline decoration-brand-200 underline-offset-2 hover:decoration-brand-600"
            >
              Contribute
            </a>{' '}
            says what a report needs to contain. An item leaves this page when its id is listed
            in <code className="font-mono text-[12.5px]">src/content/review-answered.json</code>{' '}
            with the issue that settled it.
          </p>
        </div>
      </section>

      <section className="border-b border-ink-200 py-6">
        <h2 className="text-[11px] uppercase tracking-wider text-ink-400">The kinds of question</h2>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Pill on={kind === 'all'} onClick={() => setKind('all')}>
            Everything <span className="tabular text-ink-400">{ITEMS.length}</span>
          </Pill>
          {KINDS.filter((k) => (TOTALS[k.key] ?? 0) > 0).map((k) => (
            <Pill key={k.key} on={kind === k.key} onClick={() => setKind(k.key)}>
              {k.label} <span className="tabular text-ink-400">{TOTALS[k.key]}</span>
            </Pill>
          ))}
        </div>
      </section>

      {KINDS.filter((k) => (kind === 'all' || kind === k.key) && (TOTALS[k.key] ?? 0) > 0).map((k) => {
        const rows = shown.filter((i) => i.kind === k.key);
        const total = TOTALS[k.key] ?? 0;
        return (
          <section key={k.key} className="border-b border-ink-200 py-8">
            <h2 className="font-serif text-xl text-ink-900">
              {k.label}{' '}
              <span className="tabular font-sans text-[13px] font-normal text-ink-400">
                {rows.length === total ? total : `${rows.length} of ${total}`}
              </span>
            </h2>
            <p className="prose-note mt-1.5 max-w-3xl">{k.asks}</p>
            <ul className="mt-4 max-w-3xl">
              {rows.map((i) => (
                <li key={i.id} className="border-b border-ink-100 py-2.5">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-[13px] text-ink-900">{place(i)}</span>
                    {i.ref && <span className="font-mono text-[11.5px] text-ink-400">ref {i.ref}</span>}
                    {i.section && (
                      <span className="text-[11.5px] text-ink-400">{i.section}</span>
                    )}
                    {i.link && (
                      <a
                        href={url(i.link)}
                        className="text-[11.5px] text-brand-700 underline decoration-brand-200 underline-offset-2 hover:decoration-brand-600"
                      >
                        {OPENS[i.kind]} &rarr;
                      </a>
                    )}
                  </div>
                  <Body item={i} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <section className="py-8">
        <h2 className="font-serif text-xl text-ink-900">What is not on this list</h2>
        <div className="mt-3 max-w-3xl space-y-3 text-[14.5px] leading-relaxed text-ink-700">
          <p>
            Anything a script can decide for itself. The glossary{'’'}s entries are searched
            against the leaves on every build and an entry matching nothing fails it; the leaf
            number in every{' '}
            <code className="font-mono text-[13px]">\sheet&#123;&#125;</code> is checked against
            the Whitney{'’'}s own listing and a disagreement fails the build; the place names
            are checked the same way. A check a machine can run belongs in the build, where it
            runs every time, and not on a page where it waits for somebody to feel like it.
          </p>
          <p>
            The seven sheets of Garrulities whose stamped number disagrees with the
            Whitney{'’'}s descriptor are not here either. That disagreement is read, explained
            and printed beside the sheet, which is a finished piece of work rather than an open
            question.
          </p>
          <p className="prose-note">
            Something missing that should be asked?{' '}
            <a
              href={`${REPO}/issues/new`}
              target="_blank"
              rel="noreferrer"
              className="text-brand-700 underline decoration-brand-200 underline-offset-2 hover:decoration-brand-600"
            >
              Open an issue
            </a>
            . A kind of question is worth adding here only when it can be read off the files, so
            that it counts itself.
          </p>
        </div>
      </section>
    </Page>
  );
}

/** What the item is asking, in the shape its kind needs. */
function Body({ item: i }: { item: Item }) {
  if (i.kind === 'unchecked') {
    return (
      <p className="prose-note mt-1">
        {i.sheets} sheet{i.sheets === 1 ? '' : 's'} transcribed and none of them compared with the
        photographs.
      </p>
    );
  }
  if (i.kind === 'arithmetic' && i.figures) {
    const f = i.figures;
    return (
      <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
        {i.work ? <span className="text-ink-900">{i.work}: </span> : null}
        <span className="tabular">{money(f.gross)}</span> less {f.rate} is{' '}
        <span className="tabular">{money(f.net)}</span>, and she wrote{' '}
        <span className="tabular">{f.written === null ? 'nothing' : money(f.written)}</span>.
      </p>
    );
  }
  if (i.kind === 'unparsed') {
    return (
      <>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
          {i.work ? <span className="text-ink-900">{i.work}: </span> : null}
          {i.reason}
        </p>
        {i.rowText && (
          <p className="mt-1 font-mono text-[11.5px] leading-relaxed text-ink-500">{i.rowText}</p>
        )}
      </>
    );
  }
  if (i.kind === 'likely') {
    return (
      <>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
          The ledger{'’'}s <span className="text-ink-900">{i.from}</span> is read as the
          museums{'’'} <span className="text-ink-900">{i.to}</span>.
        </p>
        <p className="prose-note mt-1">{i.why}</p>
      </>
    );
  }
  // The apparatus marks, which are a spot in a line: the reading as it stands,
  // with the mark itself picked out of it.
  return (
    <p className="mt-1 text-[13px] leading-relaxed text-ink-600">
      {i.before}{' '}
      {i.kind === 'ill' ? (
        <span className="rounded bg-alerte-50 px-1 text-alerte-700">[unread]</span>
      ) : (
        <span
          className={`rounded px-1 ${
            i.kind === 'uncertain' ? 'bg-alerte-50 text-alerte-700' : 'bg-brand-100 text-brand-700'
          }`}
        >
          {i.word}
        </span>
      )}{' '}
      {i.after}
    </p>
  );
}

function Pill({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-full border px-2.5 py-0.5 text-[12px] transition ${
        on
          ? 'border-brand-400 bg-brand-100 text-brand-700'
          : 'border-ink-200 text-ink-600 hover:border-brand-400 hover:text-brand-700'
      }`}
    >
      {children}
    </button>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div>
      <dt className="text-[12px] uppercase tracking-wider text-ink-400">{label}</dt>
      <dd className="tabular font-serif text-3xl text-ink-900">{n}</dd>
    </div>
  );
}
