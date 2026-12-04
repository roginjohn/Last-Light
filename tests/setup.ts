import { loadJournal, loadMaps } from '../src/content';

// The maps load apart from the rest of the content (B31); tests use them from the start. So is the journal (B53).
await loadMaps();
await loadJournal();
