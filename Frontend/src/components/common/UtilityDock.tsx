import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useNavigate } from "react-router";
import {
  BellRing,
  CalendarClock,
  Check,
  Megaphone,
  Plus,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { deleteTriggeredReminder, getUtilityData, listAnnouncements, listTriggeredReminders, markAnnouncementRead, saveUtilityData, updateTriggeredReminder, type Announcement, type TriggeredReminder } from "@/api/utility";

type DockPanel = "announcements" | "reminders" | "notes";

type LocalReminder = {
  id: string;
  title: string;
  dueAt: string;
  completed: boolean;
};

type LocalNote = {
  id: string;
  title: string;
  content: string;
};

type StoredDockData = {
  reminders: LocalReminder[];
  notes: LocalNote[];
};

const STORAGE_KEY = "yatzar-utility-dock-v1";

function isStoredDockData(value: unknown): value is StoredDockData {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  return (
    Array.isArray(data.reminders) &&
    data.reminders.every((reminder: unknown) =>
      !!reminder &&
      typeof reminder === "object" &&
      typeof (reminder as LocalReminder).id === "string" &&
      typeof (reminder as LocalReminder).title === "string" &&
      typeof (reminder as LocalReminder).dueAt === "string" &&
      typeof (reminder as LocalReminder).completed === "boolean",
    ) &&
    Array.isArray(data.notes) &&
    data.notes.every((note: unknown) =>
      !!note &&
      typeof note === "object" &&
      typeof (note as LocalNote).id === "string" &&
      typeof (note as LocalNote).title === "string" &&
      typeof (note as LocalNote).content === "string",
    )
  );
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unable to sync utility data.";
}

function createId() {
  return crypto.randomUUID();
}

export default function UtilityDock() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [activePanel, setActivePanel] = useState<DockPanel | null>(null);
  const [storedData, setStoredData] = useState<StoredDockData>({ reminders: [], notes: [] });
  const [isStorageReady, setIsStorageReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [triggeredReminders, setTriggeredReminders] = useState<TriggeredReminder[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [notesPosition, setNotesPosition] = useState<{ left: number; top: number; width: number } | null>(null);
  const [notesSize, setNotesSize] = useState<{ width: number; height: number } | null>(null);
  const notesPanelRef = useRef<HTMLElement>(null);
  const noteDragRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const noteResizeRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    setIsStorageReady(false);
    setStorageError("");
    setStoredData({ reminders: [], notes: [] });
    setTriggeredReminders([]);
    try {
      const cached = window.localStorage.getItem(`${STORAGE_KEY}:${user.id}`);
      if (cached) {
        const parsed: unknown = JSON.parse(cached);
        if (isStoredDockData(parsed)) setStoredData(parsed);
      }
    } catch { /* Server data remains the source of truth. */ }
    void Promise.all([getUtilityData(), listTriggeredReminders()]).then(async ([remote, triggered]) => {
      if (!active) return;
      let saved = { reminders: remote.reminders.map((item) => ({ id: item.id, title: item.title, dueAt: item.due_at, completed: item.completed })), notes: remote.notes };
      let fallbackLegacy: StoredDockData | null = null;
      try {
        const legacyRaw = window.localStorage.getItem(STORAGE_KEY);
        const legacy: unknown = legacyRaw ? JSON.parse(legacyRaw) : null;
        if (isStoredDockData(legacy)) fallbackLegacy = legacy;
        if (!remote.notes.length && !remote.reminders.length && isStoredDockData(legacy) && (legacy.notes.length || legacy.reminders.length)) {
          const imported = await saveUtilityData({
            notes: legacy.notes,
            reminders: legacy.reminders.map((item) => ({ id: item.id, title: item.title, due_at: item.dueAt, completed: item.completed })),
          });
          if (!active) return;
          saved = { notes: imported.notes, reminders: imported.reminders.map((item) => ({ id: item.id, title: item.title, dueAt: item.due_at, completed: item.completed })) };
          window.localStorage.removeItem(STORAGE_KEY);
        }
      } catch (error) {
        if (fallbackLegacy) saved = fallbackLegacy;
        setStorageError(getErrorMessage(error));
      }
      setStoredData(saved);
      setTriggeredReminders(triggered);
      setIsStorageReady(true);
    }).catch((error: unknown) => {
      if (!active) return;
      setStorageError(getErrorMessage(error));
      setIsStorageReady(true);
    });
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!isStorageReady || !user?.id) return;
    const timeout = window.setTimeout(() => {
      void saveUtilityData({
        notes: storedData.notes,
        reminders: storedData.reminders.map((item) => ({ id: item.id, title: item.title, due_at: item.dueAt, completed: item.completed })),
      }).then(() => setStorageError("")).catch((error: unknown) => setStorageError(getErrorMessage(error)));
      try { window.localStorage.setItem(`${STORAGE_KEY}:${user.id}`, JSON.stringify(storedData)); } catch (error) { setStorageError(getErrorMessage(error)); }
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [isStorageReady, storedData, user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const refresh = () => void listTriggeredReminders()
      .then((items) => { if (active) setTriggeredReminders(items); })
      .catch((error: unknown) => { if (active) setStorageError(getErrorMessage(error)); });
    refresh();
    const interval = window.setInterval(refresh, 30_000);
    return () => { active = false; window.clearInterval(interval); };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) {
      setAnnouncements([]);
      return;
    }
    let active = true;
    const refresh = () => void listAnnouncements()
      .then((items) => { if (active) setAnnouncements(items); })
      .catch((error: unknown) => { if (active) setStorageError(getErrorMessage(error)); });
    refresh();
    const interval = window.setInterval(refresh, 30_000);
    return () => { active = false; window.clearInterval(interval); };
  }, [user?.id]);

  useEffect(() => {
    setActiveNoteId((current) => current && storedData.notes.some((note) => note.id === current)
      ? current
      : storedData.notes[0]?.id ?? null);
  }, [storedData.notes]);

  const markAnnouncementAsRead = async (announcement: Announcement) => {
    if (announcement.read_at) return;
    try {
      const updated = await markAnnouncementRead(announcement.id);
      setAnnouncements((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (error) { setStorageError(getErrorMessage(error)); }
  };

  const openAnnouncement = (announcement: Announcement) => {
    setSelectedAnnouncement(announcement);
    void markAnnouncementAsRead(announcement);
  };

  const completeTriggeredReminder = async (reminder: TriggeredReminder) => {
    try {
      const updated = await updateTriggeredReminder(reminder.id, !reminder.completed);
      setTriggeredReminders((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (error) { setStorageError(getErrorMessage(error)); }
  };

  const removeTriggeredReminder = async (id: string) => {
    try {
      await deleteTriggeredReminder(id);
      setTriggeredReminders((current) => current.filter((item) => item.id !== id));
    } catch (error) { setStorageError(getErrorMessage(error)); }
  };

  const togglePanel = (panel: DockPanel) => {
    setActivePanel((current) => current === panel ? null : panel);
  };

  const updateReminder = (id: string, update: Partial<LocalReminder>) => {
    setStoredData((current) => ({
      ...current,
      reminders: current.reminders.map((reminder) =>
        reminder.id === id ? { ...reminder, ...update } : reminder,
      ),
    }));
  };

  const removeReminder = (id: string) => {
    setStoredData((current) => ({
      ...current,
      reminders: current.reminders.filter((reminder) => reminder.id !== id),
    }));
  };

  const startNoteDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest("[data-no-drag]"))) return;
    const bounds = notesPanelRef.current?.getBoundingClientRect();
    if (!bounds) return;
    noteDragRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      left: bounds.left,
      top: bounds.top,
      width: bounds.width,
      height: bounds.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveNote = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = noteDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const maxLeft = Math.max(8, window.innerWidth - drag.width - 8);
    const maxTop = Math.max(8, window.innerHeight - drag.height - 8);
    setNotesPosition({
      left: Math.min(maxLeft, Math.max(8, drag.left + event.clientX - drag.clientX)),
      top: Math.min(maxTop, Math.max(8, drag.top + event.clientY - drag.clientY)),
      width: drag.width,
    });
  };

  const stopNoteDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (noteDragRef.current?.pointerId === event.pointerId) noteDragRef.current = null;
  };

  const startNoteResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.button !== 0) return;
    const bounds = notesPanelRef.current?.getBoundingClientRect();
    if (!bounds) return;
    setNotesPosition({ left: bounds.left, top: bounds.top, width: bounds.width });
    noteResizeRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      left: bounds.left,
      top: bounds.top,
      width: bounds.width,
      height: bounds.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const resizeNote = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const resize = noteResizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    const maxWidth = Math.max(220, window.innerWidth - resize.left - 8);
    const maxHeight = Math.max(220, window.innerHeight - resize.top - 8);
    setNotesSize({
      width: Math.min(maxWidth, Math.max(Math.min(280, maxWidth), resize.width + event.clientX - resize.clientX)),
      height: Math.min(maxHeight, Math.max(Math.min(220, maxHeight), resize.height + event.clientY - resize.clientY)),
    });
  };

  const stopNoteResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (noteResizeRef.current?.pointerId === event.pointerId) noteResizeRef.current = null;
  };

  const resizeNoteByKeyboard = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const bounds = notesPanelRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const step = event.shiftKey ? 40 : 20;
    const widthDelta = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
    const heightDelta = event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0;
    setNotesPosition((current) => current ?? { left: bounds.left, top: bounds.top, width: bounds.width });
    setNotesSize({
      width: Math.min(window.innerWidth - bounds.left - 8, Math.max(220, (notesSize?.width ?? bounds.width) + widthDelta)),
      height: Math.min(window.innerHeight - bounds.top - 8, Math.max(220, (notesSize?.height ?? bounds.height) + heightDelta)),
    });
  };

  const addNote = () => {
    const note: LocalNote = { id: createId(), title: "Sticky note", content: "" };
    setStoredData((current) => ({ ...current, notes: [note, ...current.notes] }));
    setActiveNoteId(note.id);
  };

  const deleteNote = (id: string) => {
    setStoredData((current) => {
      const remainingNotes = current.notes.filter(
        (note) => note.id !== id
      );

      setActiveNoteId((activeId) =>
        activeId === id
          ? remainingNotes[0]?.id ?? null
          : activeId
      );

      return {
        ...current,
        notes: remainingNotes,
      };
    });
  };

  const activeNote = storedData.notes.find((note) => note.id === activeNoteId) ?? null;
  const incompleteReminderCount = storedData.reminders.filter((reminder) => !reminder.completed).length + triggeredReminders.filter((reminder) => !reminder.completed).length;
  const unreadAnnouncementCount = announcements.filter((announcement) => !announcement.read_at).length;
  const showBackdrop = activePanel === "announcements" || activePanel === "notes";

  return (
    <>
      {showBackdrop && (
        <div aria-hidden="true" className="fixed inset-0 z-[70] bg-gray-950/35" />
      )}

      {activePanel === "announcements" && (
        <aside
          role="dialog"
          aria-modal="true"
          aria-labelledby="utility-announcements-title"
          className="fixed inset-y-0 end-0 z-[71] flex w-[min(360px,100vw)] flex-col border-s border-gray-200 bg-white shadow-theme-xl dark:border-gray-800 dark:bg-gray-dark"
        >
          <div className="flex items-center justify-between bg-[#00a6f4] px-4 py-3 text-white">
            <h2 id="utility-announcements-title" className="text-sm font-semibold">Announcements</h2>
            <button type="button" onClick={() => setActivePanel(null)} aria-label="Close announcements" className="rounded-md p-1 transition-colors hover:bg-red-500/20 hover:text-red-100">
              <X size={18} />
            </button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4 dark:bg-[#000000]">
            {storageError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">{storageError}</p>}
            {announcements.length === 0 ? <div className="flex h-full flex-col items-center justify-center px-6 text-center"><Megaphone size={38} className="text-gray-400 dark:text-gray-500" aria-hidden="true" /><p className="mt-4 text-sm font-semibold text-gray-800 dark:text-white/90">No new announcements</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Announcements will appear here.</p></div> : announcements.map((announcement) => (
              <article key={announcement.id} className={`rounded-lg border p-3 ${announcement.read_at ? "border-gray-200 dark:border-gray-800" : "border-[#00a6f4]/50 bg-[#00a6f4]/5 dark:bg-[#00a6f4]/10"}`}>
                <button type="button" onClick={() => openAnnouncement(announcement)} className="block w-full text-left"><div className="flex items-start justify-between gap-3"><h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">{announcement.title}</h3>{!announcement.read_at && <span className="mt-1 size-2 shrink-0 rounded-full bg-[#00a6f4]" aria-label="Unread" />}</div><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-5 text-gray-600 dark:text-gray-300">{announcement.message}</p><time className="mt-3 block text-[11px] text-gray-500 dark:text-gray-400" dateTime={announcement.created_at}>{new Date(announcement.created_at).toLocaleString()}</time></button>
                {!announcement.read_at && <div className="mt-2 flex justify-end"><button type="button" onClick={() => void markAnnouncementAsRead(announcement)} className="text-xs font-medium text-[#007db8] hover:underline dark:text-[#70ceff]">Mark read</button></div>}
              </article>
            ))}
          </div>
        </aside>
      )}

      {selectedAnnouncement && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-gray-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedAnnouncement(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="announcement-detail-title" className="w-full max-w-lg overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-dark">
          <header className="flex items-center justify-between bg-[#00a6f4] px-5 py-4 text-white"><h2 id="announcement-detail-title" className="text-base font-semibold">Announcement details</h2><button type="button" aria-label="Close announcement details" onClick={() => setSelectedAnnouncement(null)} className="rounded-md p-1 transition-colors hover:bg-red-500/20 hover:text-red-100"><X size={18} /></button></header>
          <div className="p-5"><h3 className="text-lg font-semibold text-gray-900 dark:text-white">{selectedAnnouncement.title}</h3><p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6 text-gray-700 dark:text-gray-300">{selectedAnnouncement.message}</p><time className="mt-5 block text-xs text-gray-500 dark:text-gray-400" dateTime={selectedAnnouncement.created_at}>{new Date(selectedAnnouncement.created_at).toLocaleString()}</time></div>
          <footer className="flex justify-end border-t border-gray-200 px-5 py-4 dark:border-gray-700"><button type="button" onClick={() => setSelectedAnnouncement(null)} className="rounded-lg bg-[#00a6f4] px-4 py-2 text-sm font-medium text-white hover:bg-[#008ed0]">Close</button></footer>
        </section>
      </div>}

      {activePanel === "reminders" && (
        <section
          role="dialog"
          aria-modal="false"
          aria-labelledby="utility-reminders-title"
          className="fixed inset-x-3 bottom-[4.5rem] z-[71] flex max-h-[min(560px,calc(100vh-6rem))] w-auto flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-theme-xl sm:inset-x-auto sm:end-4 sm:w-[min(360px,calc(100vw-2rem))] dark:border-gray-800 dark:bg-gray-dark"
        >
          <div className="flex items-center justify-between bg-[#00a6f4] px-4 py-3 text-white">
            <h2 id="utility-reminders-title" className="flex items-center gap-2 text-sm font-semibold">
              <BellRing size={16} aria-hidden="true" />
              Reminders
              {incompleteReminderCount > 0 && <span className="rounded-full bg-error-700 px-2 py-0.5 text-xs text-white">{incompleteReminderCount}</span>}
            </h2>
            <button type="button" onClick={() => setActivePanel(null)} aria-label="Close reminders" className="rounded-md p-1 transition-colors hover:bg-red-500/20 hover:text-red-100">
              <X size={18} />
            </button>
          </div>
          <div className="space-y-3 overflow-y-auto p-4 dark:bg-[#000000]">
            {storageError && <p role="alert" className="rounded-lg bg-[#00a6f4]/10 px-3 py-2 text-xs text-[#007db8] dark:bg-[#00a6f4]/15 dark:text-[#70ceff]">Could not sync reminders: {storageError}</p>}

            {storedData.reminders.length === 0 && triggeredReminders.length === 0 ? (
              <div className="py-5 text-center">
                <CalendarClock size={28} className="mx-auto text-gray-400 dark:text-gray-500" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-gray-700 dark:text-gray-300">No reminders yet</p>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Activity reminders appear here when they are due.</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {triggeredReminders.map((reminder) => (
                  <li key={`triggered:${reminder.id}`} className="flex items-start gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
                    <button type="button" role="checkbox" aria-checked={reminder.completed} aria-label={reminder.completed ? `Mark ${reminder.title} incomplete` : `Complete ${reminder.title}`} onClick={() => void completeTriggeredReminder(reminder)} className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded border ${reminder.completed ? "border-[#00a6f4] bg-[#00a6f4] text-white" : "border-gray-300 dark:border-gray-600"}`}>{reminder.completed && <Check size={13} aria-hidden="true" />}</button>
                    <div className="min-w-0 flex-1"><button type="button" onClick={() => { setActivePanel(null); navigate(reminder.target_path); }} className={`break-words text-left text-sm hover:underline ${reminder.completed ? "text-gray-400 line-through dark:text-gray-500" : "text-gray-800 dark:text-gray-200"}`}>{reminder.title}</button><p className="mt-1 break-words text-xs text-gray-500 dark:text-gray-400">{reminder.message}</p><time className="mt-1 block text-xs text-gray-500 dark:text-gray-400" dateTime={reminder.due_at}>{new Date(reminder.due_at).toLocaleString()}</time></div>
                    <button type="button" onClick={() => void removeTriggeredReminder(reminder.id)} aria-label={`Delete ${reminder.title}`} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-white/5 dark:hover:text-gray-200"><Trash2 size={15} aria-hidden="true" /></button>
                  </li>
                ))}
                {storedData.reminders.map((reminder) => (
                  <li key={reminder.id} className="flex items-start gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={reminder.completed}
                      aria-label={reminder.completed ? `Mark ${reminder.title} incomplete` : `Complete ${reminder.title}`}
                      onClick={() => updateReminder(reminder.id, { completed: !reminder.completed })}
                      className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded border ${reminder.completed ? "border-[#00a6f4] bg-[#00a6f4] text-white" : "border-gray-300 dark:border-gray-600"}`}
                    >
                      {reminder.completed && <Check size={13} aria-hidden="true" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className={`break-words text-sm ${reminder.completed ? "text-gray-400 line-through dark:text-gray-500" : "text-gray-800 dark:text-gray-200"}`}>{reminder.title}</p>
                      {reminder.dueAt && <time className="mt-1 block text-xs text-gray-500 dark:text-gray-400" dateTime={reminder.dueAt}>{new Date(reminder.dueAt).toLocaleString()}</time>}
                    </div>
                    <button type="button" onClick={() => removeReminder(reminder.id)} aria-label={`Delete ${reminder.title}`} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-white/5 dark:hover:text-gray-200">
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {activePanel === "notes" && (
        <section
          ref={notesPanelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="utility-notes-title"
          style={{
            ...(notesPosition ? { left: notesPosition.left, top: notesPosition.top, right: "auto", bottom: "auto", width: notesPosition.width } : {}),
            ...(notesSize ? { width: notesSize.width, height: notesSize.height } : {}),
          }}
          className="fixed inset-x-3 bottom-[4.5rem] z-[71] flex h-[320px] max-h-[calc(100vh-6rem)] min-h-[220px] w-auto min-w-[220px] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-900 shadow-theme-xl sm:inset-x-auto sm:end-4 sm:w-[min(420px,calc(100vw-2rem))] dark:border-gray-700 dark:bg-[#101010] dark:text-gray-100"
        >
          <h2 id="utility-notes-title" className="sr-only">{activeNote?.title || "Sticky Notes"}</h2>
          <div
            onPointerDown={startNoteDrag}
            onPointerMove={moveNote}
            onPointerUp={stopNoteDrag}
            onPointerCancel={stopNoteDrag}
            className="flex touch-none select-none cursor-move items-center justify-between border-b border-[#008ed0] bg-[#00a6f4] px-3 py-2 text-white"
          >
            <div className="flex min-w-0 items-center gap-2">
              <StickyNote size={16} className="shrink-0" aria-hidden="true" />
              {activeNote ? (
                <input
                  aria-label="Sticky note title"
                  id="utility-sticky-note-title"
                  data-no-drag
                  value={activeNote.title}
                  maxLength={60}
                  onChange={(event) => setStoredData((current) => ({
                    ...current,
                    notes: current.notes.map((note) => note.id === activeNote.id ? { ...note, title: event.target.value } : note),
                  }))}
                  className="min-w-0 bg-transparent text-sm font-semibold text-white outline-none placeholder:text-white/70"
                  placeholder="Note title"
                />
              ) : (
                <span className="text-sm font-semibold">Sticky Notes</span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" data-no-drag onClick={addNote} aria-label="Add sticky note" title="Add note" className="rounded-md p-1.5 hover:bg-white/15">
                <Plus size={16} />
              </button>
              {activeNote && (
                <button type="button" data-no-drag onClick={() => deleteNote(activeNote.id)} aria-label={`Delete ${activeNote.title || "sticky note"}`} title="Delete note" className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs hover:bg-white/15">
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              )}
              <button type="button" data-no-drag onClick={() => setActivePanel(null)} aria-label="Close sticky notes" className="rounded-md p-1.5 transition-colors hover:bg-red-500/20 hover:text-red-100">
                <X size={16} />
              </button>
            </div>
          </div>
          {storedData.notes.length > 1 && (
            <div className="flex gap-1 overflow-x-auto border-b border-gray-200 px-2 py-1.5 dark:border-gray-700">
              {storedData.notes.map((note) => (
                <div key={note.id} className={`flex shrink-0 items-center rounded-md ${note.id === activeNote?.id ? "bg-[#00a6f4]/10 dark:bg-[#00a6f4]/15" : "hover:bg-gray-100 dark:hover:bg-white/5"}`}>
                  <button type="button" data-no-drag onClick={() => setActiveNoteId(note.id)} className={`max-w-32 truncate rounded-s-md px-2 py-1 text-xs ${note.id === activeNote?.id ? "font-medium text-[#007db8] dark:text-[#70ceff]" : "text-gray-600 dark:text-gray-300"}`}>
                    {note.title || "Untitled"}
                  </button>
                  <button type="button" data-no-drag onClick={() => deleteNote(note.id)} aria-label={`Delete ${note.title || "untitled sticky note"}`} title={`Delete ${note.title || "untitled note"}`} className="rounded-e-md p-1 text-gray-500 hover:text-[#007db8] dark:text-gray-400 dark:hover:text-[#70ceff]">
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {activeNote ? (
            <textarea
              aria-label="Sticky note content"
              value={activeNote.content}
              onChange={(event) => setStoredData((current) => ({
                ...current,
                notes: current.notes.map((note) => note.id === activeNote.id ? { ...note, content: event.target.value } : note),
              }))}
              placeholder="Write a note..."
              className="min-h-52 flex-1 resize-none bg-transparent p-4 pb-7 text-sm leading-6 text-gray-900 outline-none placeholder:text-gray-400 dark:text-gray-100 dark:placeholder:text-gray-500"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
              <p className="text-sm text-gray-600 dark:text-gray-400">Keep quick notes here. They are saved to your account.</p>
              <button type="button" onClick={addNote} className="inline-flex items-center gap-1.5 rounded-lg bg-[#00a6f4] px-3 py-2 text-sm font-medium text-white hover:bg-[#008ed0]">
                <Plus size={15} aria-hidden="true" />
                Create a note
              </button>
            </div>
          )}
          {storageError && <p role="alert" className="border-t border-gray-200 px-3 py-2 text-xs text-[#007db8] dark:border-gray-700 dark:text-[#70ceff]">Could not sync notes: {storageError}</p>}
          <button
            type="button"
            aria-label="Resize sticky note"
            title="Resize (use arrow keys for precise resizing)"
            onPointerDown={startNoteResize}
            onPointerMove={resizeNote}
            onPointerUp={stopNoteResize}
            onPointerCancel={stopNoteResize}
            onKeyDown={resizeNoteByKeyboard}
            className="absolute bottom-1 end-1 grid size-6 touch-none cursor-nwse-resize place-items-center rounded text-[#00a6f4] hover:bg-[#00a6f4]/10 focus-visible:outline-2 focus-visible:outline-[#00a6f4]"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 fill-none stroke-current">
              <path d="M5 13h8V5M9 13l4-4M2 13h1M13 2v1" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </section>
      )}

      <nav aria-label="Quick tools" className="no-print utility-dock fixed inset-x-0 bottom-0 z-[60] flex w-full justify-end border-t bg-white/95 px-3 py-1.5 shadow-theme-lg backdrop-blur dark:bg-[#000000] dark:border-gray-800">
        <div className="flex w-fit items-center bg-white dark:bg-[#000000]">
        <button
          type="button"
          onClick={() => togglePanel("announcements")}
          aria-label="Announcements"
          aria-pressed={activePanel === "announcements"}
          title="Announcements"
          className={`relative grid size-10 place-items-center rounded-lg transition ${activePanel === "announcements" ? "bg-[#00a6f4]/10 text-[#007db8] dark:bg-[#00a6f4]/15 dark:text-[#70ceff]" : "text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-white"}`}
        >
          <Megaphone size={18} aria-hidden="true" />
          {unreadAnnouncementCount > 0 && <span className="absolute -end-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-error-700 px-1 text-[10px] font-semibold leading-none text-white" aria-label={`${unreadAnnouncementCount} unread announcements`}>{unreadAnnouncementCount > 99 ? "99+" : unreadAnnouncementCount}</span>}
        </button>
        <button
          type="button"
          onClick={() => togglePanel("reminders")}
          aria-label="Reminders"
          aria-pressed={activePanel === "reminders"}
          title="Reminders"
          className={`relative grid size-10 place-items-center rounded-lg transition ${activePanel === "reminders" ? "bg-[#00a6f4]/10 text-[#007db8] dark:bg-[#00a6f4]/15 dark:text-[#70ceff]" : "text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-white"}`}
        >
          <BellRing size={18} aria-hidden="true" />
          {incompleteReminderCount > 0 && <span className="absolute -end-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-error-700 px-1 text-[10px] font-semibold leading-none text-white" aria-label={`${incompleteReminderCount} unread reminders`}>{incompleteReminderCount > 99 ? "99+" : incompleteReminderCount}</span>}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!activeNoteId || !storedData.notes.some((note) => note.id === activeNoteId)) {
              setActiveNoteId(storedData.notes[0]?.id ?? null);
            }
            togglePanel("notes");
          }}
          aria-label="Sticky Notes"
          aria-pressed={activePanel === "notes"}
          title="Sticky Notes"
          className={`grid size-10 place-items-center rounded-lg transition ${activePanel === "notes" ? "bg-[#00a6f4]/10 text-[#007db8] dark:bg-[#00a6f4]/15 dark:text-[#70ceff]" : "text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-white"}`}
        >
          <StickyNote size={18} aria-hidden="true" />
        </button>
        </div>
      </nav>
    </>
  );
}
