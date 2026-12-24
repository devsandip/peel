import {
  NativeCloudAccount,
  type NativeCloudAccountProps,
} from "../../web/src/native-cloud-ui";
import { useEffect, useRef, useState } from "react";
import {
  newNote,
  setState,
  titleOf,
  type Note,
  type NoteState,
} from "@peel/core";
import { native, repository } from "@peel/storage";
import { invoke } from "@tauri-apps/api/core";
import { MarkdownEditor } from "../../web/src/editor";
import { useNoteSession } from "../../web/src/session";
import { useSearch } from "../../web/src/use-search";

function PhoneEditor({
  initial,
  onClose,
}: {
  initial: Note;
  onClose: () => void;
}) {
  const session = useNoteSession(initial);
  const [source, setSource] = useState(false);
  const [actions, setActions] = useState(false);
  const [closing, setClosing] = useState(false);
  const [failedState, setFailedState] = useState<NoteState | null>(null);
  const closeInProgress = useRef(false);
  const close = async (state?: NoteState) => {
    if (closeInProgress.current) return;
    closeInProgress.current = true;
    setActions(false);
    setFailedState(null);
    setClosing(true);
    session.freeze("put-away");
    try {
      await session.flush();
      if (session.untouchedEmpty()) {
        await repository.purge(
          session.current().noteId,
          session.current().localRevision,
        );
      } else if (state) {
        await repository.save(
          setState(session.current(), state),
          session.current().localRevision,
        );
      }
      onClose();
    } catch (error) {
      setFailedState(state ?? null);
      session.setError(String(error));
      session.unfreeze("put-away");
      setClosing(false);
    } finally {
      closeInProgress.current = false;
    }
  };
  return (
    <main className="iphone-editor" aria-label="Note editor">
      <header className="iphone-note-header">
        <button
          className="iphone-put-away"
          aria-label="Save and close note"
          disabled={closing}
          onClick={() => void close()}
        >
          −
        </button>
        <span>{titleOf(session.note.bodyMarkdown)}</span>
      </header>
      {session.note.state !== "active" && (
        <p className="iphone-notice">
          {session.note.state === "archived" ? "Archived" : "In Trash"}
        </p>
      )}
      <MarkdownEditor
        value={session.note.bodyMarkdown}
        onChange={session.edit}
        onError={session.setError}
        source={source}
        readOnly={session.frozen || closing}
        canEdit={session.canEdit}
      />
      {session.error && (
        <aside role="alert" className="save-error">
          <strong>
            {session.status === "Could not save"
              ? "Could not save on this iPhone"
              : "Could not complete this action"}
          </strong>
          <p>{session.error.replace(/^Error: /, "")}</p>
          <button
            onClick={() =>
              failedState
                ? void close(failedState)
                : void session.flush().catch(() => {})
            }
          >
            Retry
          </button>
          <button
            onClick={() =>
              void navigator.clipboard
                .writeText(session.current().bodyMarkdown)
                .catch(() =>
                  session.setError(
                    "Could not copy text. Select and copy it from the editor.",
                  ),
                )
            }
          >
            Copy text
          </button>
        </aside>
      )}
      <footer className="iphone-editor-footer">
        <span role="status">{session.status}</span>
        <button
          aria-pressed={source}
          disabled={closing}
          onClick={() => setSource(!source)}
        >
          Markdown
        </button>
        <button
          aria-expanded={actions}
          disabled={closing}
          onClick={() => setActions(!actions)}
        >
          Actions
        </button>
      </footer>
      {actions && (
        <section className="iphone-sheet" aria-label="Note actions">
          <button
            disabled={closing}
            onClick={() =>
              void close(
                session.note.state === "active" ? "archived" : "active",
              )
            }
          >
            {session.note.state === "active" ? "Archive" : "Restore to Notes"}
          </button>
          {session.note.state !== "trashed" && (
            <button disabled={closing} onClick={() => void close("trashed")}>
              Move to Trash
            </button>
          )}
          <button onClick={() => setActions(false)}>Cancel</button>
        </section>
      )}
    </main>
  );
}

export function IphoneApp({
  cloudAccount,
}: { cloudAccount?: NativeCloudAccountProps } = {}) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [section, setSection] = useState<NoteState>("active");
  const [editor, setEditor] = useState<Note | null>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(80);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const createInProgress = useRef(false);
  const search = useSearch(
    notes,
    {
      query,
      state: section === "active" && query.trim() ? undefined : section,
    },
    limit,
  );
  const refresh = async () => {
    if (!native) {
      setLoading(false);
      return;
    }
    try {
      setNotes(await repository.list());
      setError("");
    } catch (failure) {
      setError(String(failure));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (!native) return;
    void repository
      .maintenance()
      .then(refresh)
      .catch((failure) => {
        setError(String(failure));
        setLoading(false);
      });
  }, []);
  const create = async () => {
    if (createInProgress.current) return;
    createInProgress.current = true;
    setCreating(true);
    try {
      const saved = await repository.save(newNote(), 0);
      setEditor(saved);
      setError("");
    } catch (failure) {
      setError(String(failure));
    } finally {
      createInProgress.current = false;
      setCreating(false);
    }
  };
  if (!native)
    return (
      <main className="iphone-app">
        <h1>Synkies for iPhone</h1>
        <p>Open this app on your iPhone to use its local notes storage.</p>
      </main>
    );
  if (editor)
    return (
      <PhoneEditor
        key={editor.noteId}
        initial={editor}
        onClose={() => {
          setEditor(null);
          void refresh();
        }}
      />
    );
  const visible = (query.trim() ? search.results.map((row) => row.note) : notes)
    .filter((note) =>
      query.trim() && section === "active"
        ? note.state !== "trashed"
        : note.state === section,
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <main className="iphone-app">
      <header className="iphone-library-header">
        <div>
          <p className="iphone-brand">Synkies</p>
          <h1>
            {section === "active"
              ? "Notes"
              : section === "archived"
                ? "Archive"
                : "Trash"}
          </h1>
        </div>
        <button disabled={loading || creating} onClick={() => void create()}>
          {creating ? "Opening…" : "New note"}
        </button>
      </header>
      <p className="iphone-storage">Local storage · This iPhone</p>
      <label className="iphone-search">
        Search notes
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(80);
          }}
          placeholder="Words or ##tags"
        />
      </label>
      <nav className="iphone-collections" aria-label="Collections">
        {(["active", "archived", "trashed"] as const).map((state) => (
          <button
            key={state}
            aria-current={section === state ? "page" : undefined}
            onClick={() => {
              setSection(state);
              setQuery("");
              setLimit(80);
            }}
          >
            {state === "active"
              ? "Notes"
              : state === "archived"
                ? "Archive"
                : "Trash"}
          </button>
        ))}
      </nav>
      {error && (
        <aside role="alert">
          <p>{error}</p>
          <button
            onClick={() =>
              void invoke("retry_open_notes")
                .then(refresh)
                .catch((failure) => setError(String(failure)))
            }
          >
            Retry opening notes
          </button>
        </aside>
      )}
      {search.error && (
        <aside role="alert">
          <p>{search.error}</p>
          <button onClick={search.retry}>Retry search</button>
        </aside>
      )}
      {loading ? (
        <p role="status">Opening your notes…</p>
      ) : (
        <section className="iphone-cards" aria-label="Saved notes">
          {visible.map((note) => (
            <button
              className="iphone-card"
              key={note.noteId}
              onClick={() => setEditor(note)}
            >
              <strong>{titleOf(note.bodyMarkdown)}</strong>
              <span>{note.bodyMarkdown || "Empty note"}</span>
              <small>Saved on this device</small>
            </button>
          ))}
        </section>
      )}
      {!loading && !error && visible.length === 0 && !search.pending && (
        <p className="iphone-empty">
          {query.trim() ? "No matching notes." : "Your notes will appear here."}
        </p>
      )}
      {query.trim() && search.pending && <p role="status">Searching notes…</p>}
      {query.trim() && search.total > search.results.length && (
        <button onClick={() => setLimit(limit + 80)}>Show more results</button>
      )}
      {cloudAccount && <NativeCloudAccount {...cloudAccount} />}
      <p className="iphone-cloud-status">
        Cloud storage is not available in this build. Notes stay on this iPhone.
      </p>
    </main>
  );
}
