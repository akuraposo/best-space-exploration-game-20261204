// The captain's log: every event, discovery and decision, in order. The panel shows the
// most recent entries; the whole log is kept for the end screen.
export function createLog() {
  const entries = [];
  return {
    entries,
    add(day, text, tone) {
      entries.push({ day, text, tone: tone || 'info' });
    },
    recent(count) {
      return entries.slice(-count);
    },
  };
}
