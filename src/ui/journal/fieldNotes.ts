import type { FieldNote } from '../hud/tutorialTypes';
import { EN_HINTS, EN_TUTORIAL } from '../strings/enTutorial';
import type { JournalRow, JournalView } from './types';

/** The Journal with the Field notes page (B65): the hints shown in this game, newest first. */
export function withFieldNotes(j: JournalView | null, notes: readonly FieldNote[]): JournalView | null {
  if (!j) return null;
  const row: JournalRow = {
    id: 'field-notes',
    name: EN_HINTS.page,
    count: String(notes.length),
    locked: false,
    done: false,
    entries: [...notes]
      .reverse()
      .map((n) => ({ id: n.id, title: n.title, text: n.text, by: '', day: EN_TUTORIAL.day(n.day), found: true, clue: '' })),
    note: notes.length ? EN_HINTS.pageNote : EN_HINTS.empty,
  };
  return { ...j, groups: [...j.groups, { heading: EN_HINTS.page, rows: [row] }] };
}
