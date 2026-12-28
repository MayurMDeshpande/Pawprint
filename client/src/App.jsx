import { useEffect, useRef, useState } from 'react';

// Relative URL: works locally (Vite proxy) and in production (nginx),
// so there is no hard-coded server address to change when you deploy.
const API = '/api/notes';

function formatTime(iso) {
  return new Date(iso).toLocaleString();
}

export default function App() {
  const [notes, setNotes] = useState([]);
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    fetch(API)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.statusText)))
      .then(setNotes)
      .catch(() => setError('Could not reach the API. Is the server running?'));
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [notes.length]);

  async function addNote(e) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
    if (!res.ok) return setError('Could not save the note.');
    const note = await res.json();
    setNotes((n) => [...n, note]);
    setDraft('');
    setError('');
  }

  async function saveEdit(id) {
    const body = editText.trim();
    if (!body) return;
    const res = await fetch(`${API}/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
    if (!res.ok) return setError('Could not update the note.');
    const updated = await res.json();
    setNotes((n) => n.map((x) => (x.id === id ? updated : x)));
    setEditingId(null);
    setError('');
  }

  // Enter sends, Shift+Enter makes a new line.
  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) addNote(e);
  }

  return (
    <div className="app">
      <header>
        <h1>🐾 Pawprint</h1>
      </header>

      {error && <div className="error">{error}</div>}

      <ul className="notes">
        {notes.length === 0 && !error && <li className="empty">No notes yet.</li>}
        {notes.map((note) => (
          <li key={note.id} className="note">
            <div className="meta">
              {formatTime(note.created_at)}
              {note.updated_at !== note.created_at && ' · edited'}
            </div>
            {editingId === note.id ? (
              <div className="edit">
                <textarea value={editText} onChange={(e) => setEditText(e.target.value)} />
                <button onClick={() => saveEdit(note.id)}>Save</button>
                <button className="secondary" onClick={() => setEditingId(null)}>
                  Cancel
                </button>
              </div>
            ) : (
              <div className="body">
                <p>{note.body}</p>
                <button
                  className="secondary"
                  onClick={() => {
                    setEditingId(note.id);
                    setEditText(note.body);
                  }}
                >
                  Edit
                </button>
              </div>
            )}
          </li>
        ))}
        <li ref={bottomRef} />
      </ul>

      <form className="composer" onSubmit={addNote}>
        <textarea
          placeholder="Type a note… (Enter to send)"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          rows={2}
        />
        <button type="submit">Send</button>
      </form>
    </div>
  );
}
