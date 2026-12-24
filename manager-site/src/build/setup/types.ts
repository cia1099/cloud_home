/** Two texts of one string: [English, 简体中文]. Inline markup: `code`, **bold** and [label](target), see inline.ts. */
export type Bi2 = [string, string];

/** One command in a copy box: an optional label and the text the Copy button copies. */
export interface CopyCmd {
  label?: Bi2;
  text: string;
}

/** A paragraph, a code block, copyable commands, or a bullet list. */
export type Block = Bi2 | { code: string[] } | { copy: CopyCmd[] } | { list: Bi2[] };

export interface Step {
  /** Anchor on the page, so another page can link straight to this step. */
  id?: string;
  title: Bi2;
  body: Block[];
}

export interface Section {
  id: string;
  title: Bi2;
  blocks?: Block[];
  steps?: Step[];
  /** Question and answer pairs of the "If it fails" kind. An answer can carry more blocks (commands) after its paragraph. */
  faq?: [Bi2, Bi2, Block[]?][];
  /** Adds the "keep it secret" notice under the section. */
  secret?: boolean;
}

/** Whether the box side exists today; partial = built but only partly tested with a real account. */
export type Availability = 'works' | 'partial' | 'later';

export interface Guide {
  slug: string;
  /** Name of the generated wiki page (without .md). */
  wiki: string;
  title: Bi2;
  lede: Bi2;
  blurb: Bi2;
  availability: Availability;
  /** Optional notice under the title, for example "not wired yet". */
  status?: { title: Bi2; text: Bi2 };
  /** What approved this setup: decision ids (A-005) or requirement ids (R-099). The pages link to them even after they close. */
  approvedBy: string[];
  sections: Section[];
  /** A shortcut on the index card to the one step people come back for most. */
  shortcut?: { step: string; label: Bi2 };
}
