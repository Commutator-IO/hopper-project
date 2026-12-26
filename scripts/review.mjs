#!/usr/bin/env node
/**
 * Builds the queue of the review page (/review/):
 *
 *   npm run review
 *
 * Everything on this site is a first machine pass over somebody else's
 * handwriting, and the home page says so. This is the list that follows from
 * saying it: the places where a person has to look at the photograph, written
 * down so the work can be shared out and so the size of it is visible.
 *
 * ## Where the items come from
 *
 * Every one is observed, and none is typed in here:
 *
 * — `transcripts/*.tex` and `transcripts/status.json` give the batches no
 *   person has compared with the sheets, and the apparatus marks inside them:
 *   `\ill{}` for a word nobody could read, `\uncertain{}` for a reading
 *   offered and flagged, `\add{}` for an insertion.
 * — `src/content/accounts.json` gives the rows where her arithmetic and ours
 *   disagree, and the rows the parser refused.
 * — `src/content/work-aliases.json` gives the identifications declared
 *   `likely`, each of which is a judgement somebody should confirm.
 *
 * An item leaves the queue when its id is listed in
 * `src/content/review-answered.json`, with the issue that answered it. That
 * file is the only hand-written part of this, and it records answers rather
 * than suppressing questions: an id that no longer occurs in the
 * transcriptions is reported on stderr so the file can be tidied.
 *
 * ## Why it samples
 *
 * There are thousands of apparatus marks and listing all of them would be a
 * file nobody opens. So the marks are sampled per batch, a couple of each
 * kind, while the **count** printed beside each kind is the true total. The
 * sample is where to start; the total is the size of the job. A batch whose
 * sample is answered is not a batch that has been checked, and only
 * `status.json` may say that.
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const T = join(ROOT, 'transcripts');

/**
 * How many of each mark to sample from one batch.
 *
 * `add` is the largest because of the macro split: until #33 one macro stood
 * for both the writer's insertion and the transcriber's supply, so every
 * `\add{}` written before it is a question rather than a reading.
 */
const SAMPLES = { ill: 2, uncertain: 2, add: 3 };
/** Words of context either side of a mark, so the question has a sentence. */
const CONTEXT_WORDS = 7;

const answeredFile = join(ROOT, 'src/content/review-answered.json');
const answeredItems = JSON.parse(readFileSync(answeredFile, 'utf8')).items;
const answered = new Set(Object.keys(answeredItems));
const seenIds = new Set();

const status = JSON.parse(readFileSync(join(T, 'status.json'), 'utf8'));
const accounts = JSON.parse(readFileSync(join(ROOT, 'src/content/accounts.json'), 'utf8'));
const aliases = JSON.parse(readFileSync(join(ROOT, 'src/content/work-aliases.json'), 'utf8'));

const items = [];
const totals = {};
const bump = (kind, n = 1) => (totals[kind] = (totals[kind] ?? 0) + n);

/** Keep an item unless somebody has already answered it. */
function add(item) {
  seenIds.add(item.id);
  if (!answered.has(item.id)) items.push(item);
}

/**
 * A short, stable digest of a row's own words.
 *
 * The ids are the keys of `review-answered.json`, so they have to survive the
 * next run or an answered question comes back. Numbering items by position
 * would not: inserting one row above would renumber every row below it and
 * silently un-answer them. So an id is made of what distinguishes the item,
 * and for a refused row that is the text of the row.
 */
function digest(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/**
 * The last resort when two items really are indistinguishable.
 *
 * One leaf can carry two rows with the same words and the same figures, and
 * then only their order tells them apart. The suffix is deterministic because
 * the files are read in sorted order.
 */
const usedIds = new Map();
function uniq(base) {
  const n = (usedIds.get(base) ?? 0) + 1;
  usedIds.set(base, n);
  return n === 1 ? base : `${base}-${n}`;
}

/* ---------- reading a transcription ---------- */

/**
 * The argument of a macro whose opening brace is at `i`, counting depth.
 *
 * A reading like `\add{Bought \ill{}}` nests, so a regex that stops at the
 * first `}` would cut the argument in half and quote half a word as the
 * doubtful one.
 */
function braced(s, i) {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') depth++;
    else if (s[j] === '}' && --depth === 0) return { body: s.slice(i + 1, j), end: j };
  }
  return null;
}

/** The marks on one line, with a few words either side of each. */
function marksOn(line) {
  const out = [];
  // `\ill{}` carries nothing, so it is matched on its own; the others are
  // matched by name and then read to their closing brace.
  const re = /\\(ill|uncertain|add)\b(\[[^\]]*\])?\{/g;
  let m;
  while ((m = re.exec(line))) {
    const open = m.index + m[0].length - 1;
    const arg = braced(line, open);
    if (!arg) continue;
    const kind = m[1];
    // A snippet is for reading, so the markup goes: the row break `\\` and the
    // cell separator `&` first, because neither is a word, then the named
    // macros, then the braces they leave behind.
    const plain = (s) =>
      s
        .replace(/\\\\/g, ' ')
        .replace(/\\[a-zA-Z]+\s*/g, '')
        .replace(/[{}&]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const words = (s, tail) => {
      const w = plain(s).split(' ').filter(Boolean);
      return tail ? w.slice(-CONTEXT_WORDS).join(' ') : w.slice(0, CONTEXT_WORDS).join(' ');
    };
    out.push({
      kind,
      // An `\ill{}` has no body: the hole is the point, and the snippet shows
      // what stands either side of it.
      word: kind === 'ill' ? '' : plain(arg.body),
      before: words(line.slice(0, m.index), true),
      after: words(line.slice(arg.end + 1), false),
    });
    re.lastIndex = arg.end;
  }
  return out;
}

/** Every transcription file, ledgers and notebooks alike. */
function files() {
  const out = [];
  for (const dir of readdirSync(T).sort()) {
    if (dir.startsWith('_') || dir === 'preamble' || !existsSync(join(T, dir))) continue;
    let names;
    try {
      names = readdirSync(join(T, dir)).filter((f) => f.endsWith('.tex')).sort();
    } catch {
      continue;
    }
    for (const f of names) {
      const batch = Number(/batch-(\d+)/.exec(f)?.[1] ?? 0);
      out.push({ dir, file: f, batch, path: join(T, dir, f) });
    }
  }
  return out;
}

/**
 * Where a sheet opens on this site.
 *
 * A ledger's sheet is addressed inside its volume's page, by batch and ref; a
 * notebook is one file under /diaries/, addressed by ref alone. The two forms
 * are the reading views' own, so a link here lands on the sheet with the
 * photograph beside it rather than at the top of a page.
 */
const linkFor = (dir, batch, ref) =>
  dir === 'notebooks' ? null : `/${dir}/#${dir}/${batch}/${ref}`;

/**
 * Every word a person can settle, for the one-at-a-time view of /review/.
 *
 * The list above samples; this does not, because a person working through the
 * words needs the next one and not a specimen. Left out: a mark inside a
 * `\note{}`, which describes a reading rather than being one, and a word that
 * lies under a pasted paper, which no photograph shows.
 *
 * The id is a digest of the word and its neighbours, not a position, so that
 * an answer still names the same word after a row is inserted above it.
 */
const words = [];
const settled = new Set();
const { boxes, readings = {} } = JSON.parse(
  readFileSync(join(ROOT, 'src/content/review-boxes.json'), 'utf8'),
);

/** The text with every `\note{…}` blanked, its line breaks kept. */
function withoutNotes(text) {
  let out = text;
  const re = /\\note(\[[^\]]*\])?\{/g;
  let m;
  while ((m = re.exec(text))) {
    const open = m.index + m[0].length - 1;
    const arg = braced(text, open);
    if (!arg) continue;
    out =
      out.slice(0, m.index) +
      text.slice(m.index, arg.end + 1).replace(/[^\n]/g, ' ') +
      out.slice(arg.end + 1);
    re.lastIndex = arg.end;
  }
  return out;
}

for (const f of files()) {
  const text = readFileSync(f.path, 'utf8');
  const lines = text.split('\n');
  const bare = withoutNotes(text).split('\n');
  const isNotebook = f.dir === 'notebooks';
  // A notebook's one file names itself; a ledger's batch is in its filename.
  const notebook = isNotebook
    ? /\\notebook\{([a-z-]+)\}/.exec(text)?.[1] ?? f.file.replace(/\.tex$/, '')
    : null;

  let ref = null;
  let leaf = null;
  let section = null;
  const perBatch = { ill: 0, uncertain: 0, add: 0 };

  for (const [at, raw] of lines.entries()) {
    const line = raw.trim();
    if (line.startsWith('%')) continue;
    const sheet = /\\sheet\{(\d+)\}\{([^}]*)\}/.exec(line);
    if (sheet) {
      ref = sheet[1];
      leaf = sheet[2] || null;
      continue;
    }
    const sec = /\\section\*?\{([^}]*)\}/.exec(line);
    if (sec) section = sec[1].replace(/\\[a-zA-Z]+/g, '').trim();
    if (ref === null) continue;

    for (const mark of marksOn(bare[at].replaceAll('\\ill[under paper]{}', ' ').trim())) {
      const dir = isNotebook ? notebook : f.dir;
      const context = digest([mark.before, mark.word, mark.after].join('|'));
      const id = uniq(`word-${dir}-${ref}-${mark.kind}-${context}`);
      seenIds.add(id);
      if (answered.has(id)) {
        settled.add(`${ref}-${mark.kind}-${context}`);
        continue;
      }
      words.push({
        id,
        kind: mark.kind,
        ledger: isNotebook ? 'notebooks' : f.dir,
        notebook,
        leaf,
        ref: Number(ref),
        before: mark.before,
        word: mark.word,
        after: mark.after,
        ...(boxes[id] ? { box: boxes[id] } : {}),
        ...(readings[id] ? { alt: readings[id] } : {}),
      });
    }

    for (const mark of marksOn(line)) {
      bump(mark.kind);
      // A word somebody has already tried and could not read is not asked again.
      const context = digest([mark.before, mark.word, mark.after].join('|'));
      if (settled.has(`${ref}-${mark.kind}-${context}`)) continue;
      if (perBatch[mark.kind] >= SAMPLES[mark.kind]) continue;
      perBatch[mark.kind] += 1;
      const n = perBatch[mark.kind];
      add({
        id: uniq(`${isNotebook ? notebook : f.dir}-${f.batch}-${ref}-${mark.kind}-${n}`),
        kind: mark.kind,
        ledger: isNotebook ? 'notebooks' : f.dir,
        notebook,
        batch: f.batch || null,
        leaf,
        ref,
        section,
        word: mark.word,
        before: mark.before,
        after: mark.after,
        link: isNotebook ? `/diaries/${notebook}/#read/${ref}` : linkFor(f.dir, f.batch, ref),
      });
    }
  }

  /**
   * The batch itself, as one item: nobody has read it against the sheets.
   *
   * This is the only kind that is about a whole batch rather than a spot on a
   * leaf, and it is first on the page because it is the one that matters. A
   * batch marked `checked` in `status.json` is gone from here, and nothing but
   * a person may put it there.
   */
  const key = isNotebook ? `notebook#${notebook}` : `${f.dir}#${f.batch}`;
  const declared = status[key];
  if (declared !== 'checked' && declared !== 'skipped') {
    bump('unchecked');
    add({
      id: uniq(`unchecked-${key}`),
      kind: 'unchecked',
      ledger: isNotebook ? 'notebooks' : f.dir,
      notebook,
      batch: f.batch || null,
      leaf: null,
      ref: null,
      section: null,
      sheets: (text.match(/\\sheet\{/g) ?? []).length,
      link: isNotebook ? `/diaries/${notebook}/` : `/${f.dir}/`,
    });
  }
}

/* ---------- the figures, from the accounts ---------- */

/**
 * A row whose receipt is not the price less the commission.
 *
 * Every one of these so far has been the ledger being richer than the check
 * rather than a misreading, but a disagreement is not an error until somebody
 * has looked, and looking means the photograph.
 */
for (const e of accounts.entries.filter((x) => x.check === 'disagrees')) {
  bump('arithmetic');
  add({
    id: uniq(`arithmetic-${e.ledger}-${e.ref}-${Math.round((e.gross ?? 0) * 100)}-${digest(String(e.rateWritten))}`),
    kind: 'arithmetic',
    ledger: e.ledger,
    notebook: null,
    batch: e.batch,
    leaf: e.leaf,
    ref: e.ref,
    section: e.section ?? null,
    work: e.work,
    figures: {
      gross: e.gross,
      rate: e.rateWritten,
      net: e.net,
      written: e.receiptWritten,
    },
    link: linkFor(e.ledger, e.batch, e.ref),
  });
}

/**
 * A row the parser would not read, with the reason it refused.
 *
 * `accounts.json` publishes a sample of these rather than all of them, taken a
 * reason at a time, and the sample is what can be listed here. The count is
 * the true one.
 */
bump('unparsed', accounts.unparsed.count);
for (const u of accounts.unparsed.sample) {
  add({
    id: uniq(`unparsed-${u.ledger}-${u.ref}-${digest(u.rowText ?? (u.row ?? []).join('|'))}`),
    kind: 'unparsed',
    ledger: u.ledger,
    notebook: null,
    batch: u.batch,
    leaf: u.leaf,
    ref: u.ref,
    section: u.section ?? null,
    work: u.work,
    reason: u.reason,
    rowText: u.rowText ?? (u.row ?? []).filter(Boolean).join('  |  '),
    link: linkFor(u.ledger, u.batch, u.ref),
  });
}

/**
 * An identification this site calls `likely` rather than `certain`.
 *
 * The link beside such a work carries a `*`, and the page saying so is not the
 * same as somebody having confirmed it against a catalogue.
 */
for (const a of aliases.filter((x) => x.mapping === 'likely')) {
  bump('likely');
  add({
    id: uniq(`likely-${a.from.toLowerCase().replace(/\W+/g, '-')}`),
    kind: 'likely',
    ledger: null,
    notebook: null,
    batch: null,
    leaf: null,
    ref: null,
    section: null,
    from: a.from,
    to: a.to,
    why: a.why,
    link: '/timeline/',
  });
}

/* ---------- out ---------- */

const stale = [...answered].filter((id) => !seenIds.has(id));
if (stale.length) {
  process.stderr.write(
    `review: ${stale.length} answered item(s) no longer occur and can leave review-answered.json: ${stale.join(', ')}\n`,
  );
}

const out = {
  generated: new Date().toISOString(),
  basis:
    'Read off the transcriptions, transcripts/status.json, the accounts and the declared work ' +
    'aliases. The counts are the true totals; the items listed under the apparatus marks are a ' +
    'sample of a couple per batch, because there are thousands of them and a list of all of them ' +
    'is a file nobody opens.',
  totals,
  answered: Object.keys(answeredItems).length,
  items,
};
writeFileSync(resolve(ROOT, 'src/content/review-queue.json'), `${JSON.stringify(out, null, 2)}\n`);

// The framed words first: they are the ones a person can answer at a glance.
// Among them, those with two readings to choose from, then the other doubts,
// then the insertions, which only need to be seen on the sheet.
const rank = (w) => (w.box ? 0 : 4) + (w.alt ? 0 : w.kind === 'add' ? 2 : 1);
words.sort((a, b) => rank(a) - rank(b));
writeFileSync(
  resolve(ROOT, 'src/content/review-words.json'),
  `{"items":[\n${words.map((w) => JSON.stringify(w)).join(',\n')}\n]}\n`,
);
const lost = Object.keys(boxes).filter((id) => !seenIds.has(id));
if (lost.length) process.stderr.write(`review: ${lost.length} frame(s) name no word: ${lost.join(', ')}\n`);

const say = Object.entries(totals)
  .sort((a, b) => b[1] - a[1])
  .map(([k, n]) => `${n} ${k}`)
  .join(', ');
process.stdout.write(`review: ${items.length} item(s) queued of ${say}\n`);
