// Browser-only IPC fixture. This does not establish native SQLite or iOS acceptance.
export function installPhoneFixture() {
  type Note = { noteId: string; localRevision: number; bodyMarkdown: string };
  const state = {
    failSaves: false,
    failLists: false,
    holdSave: false,
    releaseSave: () => {},
    calls: [] as string[],
  };
  const read = (): Note[] =>
    JSON.parse(localStorage.getItem("synthetic-iphone-notes") || "[]");
  const write = (notes: Note[]) =>
    localStorage.setItem("synthetic-iphone-notes", JSON.stringify(notes));
  Reflect.set(window, "iphoneFixture", state);
  Reflect.set(window, "isTauri", true);
  Reflect.set(window, "__TAURI_INTERNALS__", {
    async invoke(command: string, args: Record<string, unknown> = {}) {
      state.calls.push(command);
      if (command === "native_cloud_capability") return null;
      if (command === "maintenance" || command === "retry_open_notes") return;
      if (command === "list_notes") {
        if (state.failLists)
          throw new Error("Synthetic native storage unavailable");
        return read();
      }
      if (command === "save_note") {
        if (state.holdSave)
          await new Promise<void>((resolve) => {
            state.releaseSave = resolve;
          });
        if (state.failSaves) throw new Error("Synthetic native storage full");
        const notes = read();
        const note = args.note as Note;
        const index = notes.findIndex((item) => item.noteId === note.noteId);
        if ((notes[index]?.localRevision ?? 0) !== args.expectedRevision)
          throw new Error("Synthetic revision mismatch");
        const saved = {
          ...note,
          localRevision: Number(args.expectedRevision) + 1,
        };
        if (index < 0) notes.push(saved);
        else notes[index] = saved;
        write(notes);
        return saved;
      }
      if (command === "purge_note") {
        const notes = read();
        const note = notes.find((item) => item.noteId === args.noteId);
        if (note?.localRevision !== args.expectedRevision)
          throw new Error("Synthetic revision mismatch");
        write(notes.filter((item) => item.noteId !== args.noteId));
        return;
      }
      throw new Error("Unexpected phone command");
    },
  });
}
