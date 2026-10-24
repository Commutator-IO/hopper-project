#!/usr/bin/env node
/**
 * The card a link to this site shows when it is shared.
 *
 *   npm run og
 *
 * LinkedIn, Slack, Mastodon and the rest read Open Graph tags and render the
 * image they name. Every page here already carried `og:title`, `og:description`
 * and `og:url`; none carried `og:image`, and a card with no image is the grey
 * box with a line of text that says nothing about what is behind the link.
 *
 * ## Why it is drawn rather than photographed
 *
 * The obvious image is a leaf. It cannot be used. The repository stores no
 * photograph of the archive and commits none — the reader's browser fetches
 * the Whitney's file as it is looked at, and the rights are the Heirs' and the
 * museum's, not ours to put on a social card. So the card is drawn from what
 * this project does own: its own ruling, its own palette, and its own counts.
 *
 * ## The counts are observed
 *
 * The figures on the card are read from `public/transcripts/manifest.json` and
 * `src/content/catalogue.ts`, the same two files the site reads, so that a
 * card cannot claim a sheet that was never transcribed. Run `npm run manifest`
 * first; this script refuses to guess.
 *
 * ## How it is made
 *
 * TikZ on a page measuring exactly 12 by 6.3 inches, compiled with Tectonic
 * and rasterised by pdftoppm at 100 dpi, which gives 1200 by 630 pixels — the
 * size the platforms want, and the pipeline `docs/study/tei.mjs` already uses
 * for the article's figures, so the deploy runner needs nothing new.
 *
 * The face is XCharter: the free twin of the Charter the PDFs are set in, and
 * present in TeX Live, so the card looks the same on a laptop and on a runner.
 *
 * The output, `public/og.png`, is generated and git-ignored like the TEI and
 * the transcripts' HTML. It is built in CI before the site.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const run = (cmd, args, cwd) =>
  execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });

/* ------------------------------------------------------- what is true today */

const manifest = JSON.parse(readFileSync(resolve(root, 'public/transcripts/manifest.json'), 'utf8'));
const catalogue = readFileSync(resolve(root, 'src/content/catalogue.ts'), 'utf8');

const [ledgerPart, notebookPart] = catalogue.split('export const NOTEBOOKS');
if (!notebookPart) throw new Error('og: catalogue.ts has no NOTEBOOKS — run npm run catalogue');

const count = (s, re) => (s.match(re) ?? []).length;
const sheetsDigitised = count(ledgerPart, /^\s*\{ ref:/gm);
const notebookSheetsDigitised = count(notebookPart, /ref:/g);
const sum = (o) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);
const sheetsRead = sum(manifest.read);
const notebookSheetsRead = sum(manifest.readNotebooks);
const volumes = Object.keys(manifest.read ?? {}).length;
const notebooks = Object.keys(manifest.readNotebooks ?? {}).length;

if (!sheetsDigitised || !sheetsRead) {
  throw new Error('og: no sheets counted — run npm run catalogue and npm run manifest first');
}

/** A count with a thin space before its thousands, as the site writes them. */
const n = (x) => x.toLocaleString('en-GB');

/* ------------------------------------------------------------- the drawing */

// The site's own palette, from src/index.css. Repeated here rather than
// parsed, because a card that changed colour when a stylesheet was refactored
// would be a surprise nobody asked for; the five values are stable and named.
const INK50 = 'faf9f5';
const INK300 = 'ccc6b6';
const INK400 = '9e9887';
const INK500 = '736e60';
const INK900 = '141311';
const BRAND = '963a2d';

const TITLE = "The Hopper ledgers";
// LaTeX makes its own apostrophes: a literal ’ reaches the page as nothing
// at all under this font encoding, which cost one rendering to discover.
const APOS = String.raw`\textquoteright{}`;
const STANDFIRST = [
  `The six artist${APOS}s ledgers of Edward and Josephine Hopper,`,
  `read beside the Whitney${APOS}s photograph of every sheet.`,
];

// Stacked rather than ranged across, so that a label can be a phrase and not
// an abbreviation, and so that no line has to be measured against a column.
const figures = [
  [`${n(sheetsRead)} of ${n(sheetsDigitised)}`, 'ledger sheets transcribed'],
  [`${n(notebookSheetsRead)} of ${n(notebookSheetsDigitised)}`, 'notebook sheets transcribed'],
  [`${volumes} + ${notebooks}`, 'volumes and notebooks'],
];

const tex = String.raw`
\documentclass[12pt]{article}
\usepackage[paperwidth=12in,paperheight=6.3in,margin=0pt]{geometry}
\usepackage{XCharter}
\usepackage[T1]{fontenc}
\usepackage{tikz}
\usetikzlibrary{calc}
\pagestyle{empty}
\definecolor{ink50}{HTML}{${INK50}}
\definecolor{ink300}{HTML}{${INK300}}
\definecolor{ink400}{HTML}{${INK400}}
\definecolor{ink500}{HTML}{${INK500}}
\definecolor{ink900}{HTML}{${INK900}}
\definecolor{brand}{HTML}{${BRAND}}
\begin{document}
\noindent\begin{tikzpicture}[x=1in,y=1in,inner sep=0pt,outer sep=0pt]
  % The page. Cream, as the leaves are, and as the site's background is.
  \fill[ink50] (0,0) rectangle (12,6.3);

  % The leaf's own border, which the favicon draws too.
  \draw[ink400,line width=1.2pt,rounded corners=4pt] (0.42,0.42) rectangle (11.58,5.88);

  % The right third is the leaf: ruled before it is written on, with the two
  % money columns Book IV rules, and the box Edward Hopper drew his record
  % sketch into. Nothing is written on it, because nothing on it would be ours
  % to publish. It is kept clear of the text so that no rule crosses a word.
  \begin{scope}
    \foreach \y in {1.15,1.6,2.05,2.5,2.95,3.4} {
      \draw[ink300,line width=0.9pt] (7.95,\y) -- (11.05,\y);
    }
    \draw[ink300,line width=0.9pt] (9.95,0.95) -- (9.95,3.6);
    \draw[ink300,line width=0.9pt] (10.5,0.95) -- (10.5,3.6);
    \draw[brand,line width=1.6pt] (8.5,4.15) rectangle (11.05,5.35);
  \end{scope}

  % The title, set as the PDFs are.
  \node[anchor=north west,ink900,font=\fontsize{58}{62}\selectfont]
    at (0.95,5.55) {${TITLE}};
  \draw[brand,line width=2.2pt] (0.95,4.62) -- (2.45,4.62);
  \node[anchor=north west,ink500,font=\fontsize{22}{30}\selectfont,align=left]
    at (0.95,4.4) {${STANDFIRST.join('\\\\')}};

  % What is true today, read from the manifest and the catalogue.
  \foreach \i/\big/\small in {${figures.map(([big, small], i) => `${i}/{${big}}/{${small}}`).join(',')}} {
    \node[anchor=base west,ink900,font=\fontsize{27}{31}\selectfont]
      at (0.95,{3.0-\i*0.62}) {\big};
    \node[anchor=base west,ink500,font=\fontsize{16}{20}\selectfont]
      at (4.45,{3.0-\i*0.62}) {\small};
  }

  \node[anchor=south west,ink400,font=\fontsize{19}{23}\selectfont]
    at (0.95,0.72) {hopper.commutator.io};
  \node[anchor=south west,ink400,font=\fontsize{15}{19}\selectfont]
    at (0.95,0.5) {Whitney Museum of American Art, 96.208--96.213};
\end{tikzpicture}
\end{document}
`;

/* ------------------------------------------------------------- the build */

const work = mkdtempSync(resolve(tmpdir(), 'hopper-og-'));
try {
  writeFileSync(resolve(work, 'og.tex'), tex);
  run('tectonic', ['-X', 'compile', 'og.tex', '--outdir', '.'], work);
  // pdftoppm rather than ImageMagick for the PDF: magick shells out to
  // Ghostscript for one and fails without it. 100 dpi on a 12 by 6.3 inch
  // page is 1200 by 630 pixels exactly, which is what the tags declare.
  run('pdftoppm', ['-png', '-r', '100', '-singlefile', 'og.pdf', 'og'], work);
  copyFileSync(resolve(work, 'og.png'), resolve(root, 'public/og.png'));
} finally {
  rmSync(work, { recursive: true, force: true });
}

/* ------------------------------------------ and that every page names it */

// A page added later with no `og:image` is a link that shares as a grey box,
// and nothing would say so. The entry list is vite's own, so a new tab cannot
// be forgotten here without failing this build.
const vite = readFileSync(resolve(root, 'vite.config.ts'), 'utf8');
const inputs = vite.slice(vite.indexOf('input: {'), vite.indexOf('},', vite.indexOf('input: {')));
const pages = [...inputs.matchAll(/resolve\(import\.meta\.dirname, '([^']+)'\)/g)].map((m) => m[1]);
if (!pages.length) throw new Error('og: no entry pages found in vite.config.ts');
const missing = pages.filter((f) => !readFileSync(resolve(root, f), 'utf8').includes('og:image'));
if (missing.length) {
  throw new Error(
    `og: ${missing.length} page(s) carry no og:image and would share as a grey box:\n  ` +
      `${missing.join('\n  ')}\nAdd the block the other pages carry, after their og:url.`,
  );
}

process.stdout.write(
  `og: 1200x630 card -> public/og.png, named by ${pages.length} page(s)\n` +
    `    ${n(sheetsRead)} of ${n(sheetsDigitised)} ledger sheets, ` +
    `${n(notebookSheetsRead)} of ${n(notebookSheetsDigitised)} notebook sheets, ` +
    `${volumes} volumes and ${notebooks} notebooks, observed\n`,
);
