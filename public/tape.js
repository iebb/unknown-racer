// Chance that can be repeated. When somebody drags a corner, what was drawn by lot the first time has to come out the same again, even where
// the search before it took more or fewer tries.
/** Passes on the numbers of r and writes them down in .tape. */
export const recorded = r => { const f = () => { const v = r(); f.tape.push(v); return v; }; f.tape = []; return f; };
/** The numbers on a tape, and after its end those of r. */
export const replayed = (tape, r) => { let i = 0; return () => (i < tape.length ? tape[i++] : r()); };
