const $ = (id) => document.getElementById(id);
const chatWindow = $("chatWindow");
const messagesEl = $("messages");
const emptyState = $("emptyState");
const chatForm = $("chatForm");
const messageInput = $("messageInput");
const sendBtn = $("sendBtn");
const chatList = $("chatList");
const nameInput = $("nameInput");
const fileInput = $("fileInput");
const fileList = $("fileList");
const sidebarBtn = $("sidebarBtn");
const themeBtn = $("themeBtn");
const jumpBtn = $("jumpBtn");
const toast = $("toast");
const charCount = $("charCount");
const announcer = $("announcer");

const CHAT_PREFIX = "chat.c.";
const ACTIVE_KEY = "chat.active";
const NAME_KEY = "chat.name";
const SIDEBAR_KEY = "chat.sidebar";
const OLD_CHAT_KEY = "chat.messages"; // From when only one chat was kept
const THEME_KEY = "chat.theme";
const HISTORY_LIMIT = 10;
const MAX_FILES = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_LENGTH = messageInput.maxLength;
const isTouch = matchMedia("(pointer: coarse)").matches;
const narrow = matchMedia("(max-width: 800px)");
const root = document.documentElement;

// [icon path, prompt]
const STARTERS = [
  ["M7.5 14.5h5M8.5 17h3M10 3a5 5 0 0 0-3 9c.4.4.5.9.5 1.500h5c0-.6.1-1.1.5-1.500a5 5 0 0 0-3-9z", "Explain how HTTPS keeps a website secure."],
  ["M3 5h14v10H3zM3 5.500l7 5.5 7-5.5", "Draft an email to move a meeting to next week."],
  ["M4 5h12v12H4zM4 8.500h12M7 3v3M13 3v3", "Plan one week of learning basic SQL."],
  ["M7 6l-4 4 4 4M13 6l4 4-4 4", "Write Python to remove duplicates from a list."],
];

// ---------- Storage (the page still works when storage is blocked) ----------

const store = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  /** False when the browser refused, because storage is blocked or full. */
  set(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing was stored in the first place.
    }
  },
  keys() {
    try {
      return Object.keys(localStorage);
    } catch {
      return [];
    }
  },
};

// ---------- Chats ----------

// Saved: { id, title, messages, updated }. Each message:
// { role, content, note?, files? }, and each file: { name, text, truncated }.
// A user message with no assistant message after it never got a reply.
// Unsaved, while the page is open:
//   turn    the reply in progress: { controller, text, el, previous, draw }
//   notice  why the last message has no reply: { text, error }
// Each chat has its own storage key so two open tabs don't overwrite each other.

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const blankChat = () => ({ id: newId(), title: "", messages: [], updated: 0 });

const isFile = (f) => typeof f?.name === "string" && typeof f.text === "string";

const cleanMessages = (list) =>
  list
    .filter((m) => ["user", "assistant"].includes(m?.role) && typeof m.content === "string")
    .map((m) => (m.files ? { ...m, files: [m.files].flat().filter(isFile) } : m));

function parseChat(id, json) {
  try {
    const { title, messages, updated } = JSON.parse(json);
    const chat = {
      id,
      title: typeof title === "string" ? title : "",
      messages: cleanMessages(messages),
      updated: Number(updated) || 0,
    };
    return chat.messages.length ? chat : null;
  } catch {
    return null;
  }
}

function saveChat(chat) {
  // A reply being regenerated stays saved until its replacement arrives.
  const messages = chat.turn?.previous ? [...chat.messages, chat.turn.previous] : chat.messages;
  const { title, updated } = chat;
  const saved = store.set(CHAT_PREFIX + chat.id, JSON.stringify({ title, messages, updated }));
  if (!saved && !storageWarned) {
    storageWarned = true;
    showToast("This chat can't be saved: browser storage is full or blocked");
  }
}

function loadChats() {
  const found = store
    .keys()
    .filter((key) => key.startsWith(CHAT_PREFIX))
    .map((key) => parseChat(key.slice(CHAT_PREFIX.length), store.get(key)))
    .filter(Boolean);

  const old = parseChat(newId(), `{"messages":${store.get(OLD_CHAT_KEY)}}`);
  if (old) {
    old.updated = Date.now();
    found.push(old);
    const { title, messages, updated } = old;
    if (store.set(CHAT_PREFIX + old.id, JSON.stringify({ title, messages, updated }))) {
      store.remove(OLD_CHAT_KEY);
      store.set(ACTIVE_KEY, old.id);
    }
  }
  return found;
}

const chatTitle = (chat) => {
  const text = chat.title || chat.messages[0].content.replace(/\s+/g, " ");
  return text.length > 60 ? `${text.slice(0, 60).trimEnd()}…` : text;
};

// ---------- State ----------

let storageWarned = false;
let chats = loadChats();
let active = chats.find((chat) => chat.id === store.get(ACTIVE_KEY)) || blankChat();
let renaming = null;
let attachments = []; // In the composer: { name, text?, truncated?, error?, controller }
let attachmentLimit = Infinity; // Characters, from the server
let stickToBottom = true;

/** Completed exchanges before the message being sent. */
function buildHistory(before) {
  const history = [];
  for (let i = 0; i + 1 < before.length; i += 1) {
    if (before[i].role === "user" && before[i + 1].role === "assistant") {
      history.push(before[i], before[i + 1]);
    }
  }
  return history.slice(-HISTORY_LIMIT).map(({ role, content, files }) => ({ role, content, files }));
}

// ---------- Markdown ----------

const escapeHtml = (text) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

marked.use({
  breaks: true,
  gfm: true,
  renderer: {
    // Show HTML written by the model as text instead of rendering it.
    html: ({ text }) => escapeHtml(text),
    // Loading a remote image would contact whatever server the model named.
    image: ({ href, text }) => `<a href="${escapeHtml(href)}">${escapeHtml(text || href)}</a>`,
  },
});

DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
});

function renderMarkdown(el, text) {
  const html = marked.parse(text);
  el.innerHTML = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["img", "style", "form", "button", "audio", "video"],
    FORBID_ATTR: ["style", "id"],
  });

  // Models often start at ### or skip levels, which breaks the outline that
  // screen readers navigate by. The visual size stays as written.
  let level = 1; // The page title
  for (const heading of el.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    level = Math.min(Math.max(Number(heading.tagName[1]), 2), level + 1);
    heading.setAttribute("aria-level", level);
  }

  for (const pre of el.querySelectorAll("pre")) {
    const code = pre.querySelector("code");
    const language = code?.className.match(/language-(\S+)/)?.[1] || "code";
    const block = make("div", "code-block");
    const head = make("div", "code-head");
    head.append(make("span", "", language), copyButton(() => pre.textContent, "Copy code"));
    pre.replaceWith(block);
    pre.tabIndex = 0; // Lets keyboard users scroll long lines.
    block.append(head, pre);
  }
  for (const table of el.querySelectorAll("table")) {
    const wrap = make("div", "table-wrap");
    wrap.tabIndex = 0;
    table.replaceWith(wrap);
    wrap.append(table);
  }
}

// ---------- Rendering ----------

function make(tag, className = "", text = "") {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

function makeButton(className, text, onClick) {
  const button = make("button", className, text);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

async function copyText(text) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  // The clipboard API is missing when the page is served over plain HTTP.
  const area = make("textarea", "sr-only");
  area.value = text;
  document.body.append(area);
  area.select();
  const copied = document.execCommand("copy");
  area.remove();
  if (!copied) throw new Error("Copy failed");
}

function copyButton(getText, label) {
  const button = makeButton("text-btn", label, async () => {
    try {
      await copyText(getText());
      button.textContent = "Copied";
      announce("Copied");
    } catch {
      button.textContent = "Couldn't copy";
      announce("Couldn't copy");
    }
    button.focus({ preventScroll: true });
    setTimeout(() => (button.textContent = label), 1800);
  });
  return button;
}

function messageElement(message, isLast) {
  if (message.role === "user") {
    const el = make("div", "message user");
    el.append(make("span", "sr-only", "You: "), message.content);
    if (message.files?.length) {
      const list = make("ul", "files");
      list.append(...message.files.map((file) => fileChip(file)));
      el.append(list);
    }
    return el;
  }

  const el = make("div", "message assistant");
  const body = make("div", "prose");
  renderMarkdown(body, message.content);
  el.append(make("span", "sr-only", "Assistant: "), body);
  if (message.note) el.append(make("p", "note", message.note));

  const actions = make("div", "message-actions");
  actions.append(copyButton(() => message.content, "Copy"));
  if (isLast) actions.append(makeButton("text-btn", "Regenerate", regenerate));
  el.append(actions);
  return el;
}

function pendingElement() {
  const el = make("div", "message assistant");
  const typing = make("div", "typing");
  typing.append(make("div", "orb"));
  el.append(make("span", "sr-only", "Assistant is replying"), typing);
  return el;
}

function noticeElement() {
  const { text, error } = active.notice || { text: "This message didn't get a reply.", error: false };
  const el = make("div", error ? "notice error" : "notice");
  el.append(make("span", "", text), makeButton("btn", "Retry", () => startReply(active)));
  return el;
}

function render() {
  const { messages, turn } = active;
  const last = messages.at(-1);
  messagesEl.replaceChildren(
    ...messages.map((message) => messageElement(message, message === last && !turn)),
  );
  if (turn) {
    turn.el = pendingElement();
    messagesEl.append(turn.el);
    if (turn.text) turn.draw(); // Returning to a chat mid-reply
  } else if (last?.role === "user") {
    messagesEl.append(noticeElement());
  }

  emptyState.hidden = messages.length > 0;
  renderSidebar();
  updateComposer();
  followScroll();
}

function updateComposer() {
  const { turn } = active;
  messageInput.style.height = "auto";
  messageInput.style.height = `${messageInput.scrollHeight}px`;

  sendBtn.classList.toggle("is-stop", Boolean(turn));
  sendBtn.setAttribute("aria-label", turn ? "Stop reply" : "Send message");
  const reading = attachments.some(isReading);
  sendBtn.disabled = !turn && (reading || !messageInput.value.trim());
  messageInput.placeholder = attachments.length ? "Ask about the attached files" : "Type a message";

  const length = messageInput.value.length;
  charCount.hidden = length < MAX_LENGTH * 0.9;
  charCount.textContent = `${length} / ${MAX_LENGTH}`;
}

function announce(text) {
  announcer.textContent = "";
  requestAnimationFrame(() => (announcer.textContent = text));
}

// ---------- Scrolling: follow the reply only while the reader is at the end ----------

const isAtBottom = () =>
  chatWindow.scrollHeight - chatWindow.scrollTop - chatWindow.clientHeight < 40;

function followScroll() {
  if (active.messages.length === 0) {
    chatWindow.scrollTop = 0;
    jumpBtn.hidden = true;
    return;
  }
  if (stickToBottom) chatWindow.scrollTop = chatWindow.scrollHeight;
  jumpBtn.hidden = isAtBottom();
}

chatWindow.addEventListener("scroll", () => {
  stickToBottom = isAtBottom();
  jumpBtn.hidden = stickToBottom || active.messages.length === 0;
});

jumpBtn.addEventListener("click", () => {
  stickToBottom = true;
  followScroll();
  chatWindow.focus({ preventScroll: true });
});

new ResizeObserver(followScroll).observe(chatWindow);

// ---------- Talking to the server ----------

class ReplyError extends Error {}

async function* readEvents(response) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (line) yield JSON.parse(line);
    }
  }
}

async function streamReply({ content, files }, history, signal, onText) {
  const response = await fetch("/api/chat/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: content, files, history }),
    signal,
  });
  if (!response.ok) throw new ReplyError("The server couldn't handle that message. Please try again.");

  for await (const event of readEvents(response)) {
    if (event.type === "delta") onText(event.text);
    else if (event.type === "error") throw new ReplyError(event.message);
    else if (event.type === "done") return event;
  }
  throw new ReplyError("The connection closed before the reply finished.");
}

/** Reply to the chat's last user message. `previous` is restored if nothing arrives. */
async function startReply(chat, previous = null) {
  if (chat.turn) return;
  const current = { controller: new AbortController(), text: "", el: null, previous };
  chat.turn = current;
  chat.notice = null;
  stickToBottom = true;
  render();
  messageInput.focus({ preventScroll: true });

  let frame = 0;
  const draw = () => {
    frame = 0;
    if (chat.turn !== current || chat !== active) return;
    let body = current.el.querySelector(".prose");
    if (!body) {
      body = make("div", "prose");
      current.el.querySelector(".typing").replaceWith(body);
    }
    renderMarkdown(body, current.text);
    followScroll();
  };
  current.draw = draw;

  let note = "";
  let failure = null;
  try {
    const history = buildHistory(chat.messages.slice(0, -1));
    const result = await streamReply(chat.messages.at(-1), history, current.controller.signal, (text) => {
      current.text += text;
      frame ||= requestAnimationFrame(draw);
    });
    if (result.truncated) note = "This reply reached the length limit and was cut short.";
    if (!current.text.trim()) failure = { text: "The model sent an empty reply.", error: true };
  } catch (err) {
    if (current.controller.signal.aborted) {
      failure = { text: "You stopped this reply.", error: false };
    } else if (err instanceof ReplyError) {
      failure = { text: err.message, error: true };
    } else {
      failure = { text: "Couldn't reach the server. Check that it is running.", error: true };
    }
    note = failure.text;
  }
  cancelAnimationFrame(frame);

  // The chat was deleted meanwhile, so this reply belongs nowhere.
  if (chat.turn !== current) return;
  chat.turn = null;

  // Replies can finish in a chat that isn't open; don't read those out in full.
  const tell = (text) =>
    announce(chat === active ? text : `Reply finished in ${chatTitle(chat)}`);

  if (current.text.trim()) {
    chat.messages.push({ role: "assistant", content: current.text, ...(note && { note }) });
    tell(note ? `${current.text} ${note}` : current.text);
  } else if (previous) {
    chat.messages.push({ ...previous, note: `${failure.text} Showing the previous reply.` });
    tell(failure.text);
  } else {
    chat.notice = failure;
    tell(failure.text);
  }
  saveChat(chat);
  if (chat === active) render();
  else renderSidebar();
}

// ---------- Actions ----------

function send(text, files = []) {
  const content = text.trim();
  if (!content || active.turn) return;
  if (!chats.includes(active)) chats.push(active);
  active.messages.push({ role: "user", content, ...(files.length && { files }) });
  active.updated = Date.now();
  saveChat(active);
  store.set(ACTIVE_KEY, active.id);
  startReply(active);
}

function regenerate() {
  if (active.turn || active.messages.at(-1)?.role !== "assistant") return;
  startReply(active, active.messages.pop());
}

function openChat(chat) {
  active = chat;
  store.set(ACTIVE_KEY, chat.id);
  stickToBottom = true;
  render();
  if (narrow.matches) setSidebar(false);
  if (!isTouch) messageInput.focus();
}

const newChat = () => openChat(active.messages.length ? blankChat() : active);

function deleteChat(chat) {
  if (chat.turn) {
    const { controller, text, previous } = chat.turn;
    chat.turn = null;
    controller.abort();
    if (text.trim()) {
      chat.messages.push({ role: "assistant", content: text, note: "You stopped this reply." });
    } else if (previous) {
      chat.messages.push(previous);
    }
  }
  const wasActive = chat === active;
  chats = chats.filter((other) => other !== chat);
  store.remove(CHAT_PREFIX + chat.id);
  if (wasActive) active = blankChat();
  render();

  showToast("Chat deleted", () => {
    chats.push(chat);
    saveChat(chat);
    if (wasActive && !active.messages.length) openChat(chat);
    else renderSidebar();
  });
  // The button that had focus is gone, so move focus somewhere predictable.
  $("newChatBtn").focus();
}

// ---------- Toast ----------

let undoAction = null;
let toastTimer = 0;

function hideToast() {
  clearTimeout(toastTimer);
  toast.hidden = true;
  undoAction = null;
}

function showToast(text, undo = null) {
  clearTimeout(toastTimer);
  undoAction = undo;
  $("toastText").textContent = text;
  $("undoBtn").hidden = !undo;
  toast.hidden = false;
  toastTimer = setTimeout(hideToast, 8000);
  announce(undo ? `${text}. Undo is available for a few seconds.` : text);
}

$("undoBtn").addEventListener("click", () => {
  const undo = undoAction;
  hideToast();
  undo?.();
  messageInput.focus();
});

// ---------- Sidebar ----------

const ICONS = {
  rename: "M4 16l.8-3.500L13 4.300l2.7 2.7-8.2 8.200zM11.5 5.800l2.7 2.7",
  file: "M5 3h6l4 4v10H5zM11 3v4h4M7.5 11h5M7.5 13.8h5",
  close: "M6 6l8 8M14 6l-8 8",
  delete: "M4 6h12M8 6V4h4v2M6 6l.7 10h6.600L14 6",
};

function icon(path) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}

function iconButton(path, label, onClick) {
  const button = makeButton("row-btn", "", onClick);
  button.setAttribute("aria-label", label);
  button.title = label.split(":")[0];
  button.append(icon(path));
  return button;
}

function renameField(chat) {
  const input = make("input", "rename-input");
  input.value = chat.title || chatTitle(chat);
  input.maxLength = 60;
  input.setAttribute("aria-label", "Chat name");
  const finish = (keep) => {
    if (renaming !== chat) return;
    renaming = null;
    if (keep && input.value.trim()) {
      chat.title = input.value.trim();
      saveChat(chat);
    }
    // Replace only this row: the blur may come from clicking another one.
    input.closest(".chat-row").replaceWith(chatRow(chat));
  };
  input.addEventListener("blur", () => finish(true));
  input.addEventListener("keydown", (event) => {
    if (event.isComposing || !["Enter", "Escape"].includes(event.key)) return;
    event.stopPropagation(); // Escape would also close the drawer.
    finish(event.key === "Enter");
    chatList.querySelector(`[data-id="${chat.id}"] .chat-link`)?.focus();
  });
  return input;
}

function chatRow(chat) {
  const row = make("li", "chat-row");
  row.dataset.id = chat.id;
  if (chat === renaming) {
    row.append(renameField(chat));
    return row;
  }
  const title = chatTitle(chat);
  const link = makeButton("chat-link", "", () => openChat(chat));
  link.append(make("span", "chat-title", title));
  link.title = title;
  if (chat === active) link.setAttribute("aria-current", "page");
  if (chat.turn) link.append(make("span", "busy-dot"), make("span", "sr-only", "Replying"));
  row.append(
    link,
    iconButton(ICONS.rename, `Rename: ${title}`, () => {
      renaming = chat;
      renderSidebar();
      chatList.querySelector(".rename-input").select();
    }),
    iconButton(ICONS.delete, `Delete: ${title}`, () => deleteChat(chat)),
  );
  return row;
}

function renderSidebar() {
  // Rebuilding would throw away a name being typed.
  if (renaming && chatList.querySelector(".rename-input")) return;
  chats.sort((a, b) => b.updated - a.updated);
  chatList.replaceChildren(...chats.map(chatRow));
  $("noChats").hidden = chats.length > 0;
}

function setSidebar(open) {
  root.dataset.sidebar = open ? "open" : "closed";
  sidebarBtn.setAttribute("aria-expanded", open);
  sidebarBtn.setAttribute("aria-label", open ? "Close sidebar" : "Open sidebar");
  sidebarBtn.title = open ? "Close sidebar" : "Open sidebar";
  // On small screens the sidebar covers the page, so keep focus inside it.
  $("page").inert = open && narrow.matches;
}

function closeDrawer() {
  setSidebar(false);
  sidebarBtn.focus();
}

sidebarBtn.addEventListener("click", () => {
  const open = root.dataset.sidebar !== "open";
  setSidebar(open);
  if (narrow.matches) $("newChatBtn").focus();
  else store.set(SIDEBAR_KEY, open ? "open" : "closed");
});
$("closeSidebarBtn").addEventListener("click", closeDrawer);
$("backdrop").addEventListener("click", closeDrawer);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && narrow.matches && root.dataset.sidebar === "open") closeDrawer();
});
narrow.addEventListener("change", () =>
  setSidebar(!narrow.matches && store.get(SIDEBAR_KEY) !== "closed"),
);

function showGreeting() {
  $("greeting").textContent = `Hey ${nameInput.value.trim() || "there"}`;
}

nameInput.addEventListener("input", () => {
  store.set(NAME_KEY, nameInput.value.trim());
  showGreeting();
});

// Another tab changed a chat.
window.addEventListener("storage", (event) => {
  if (!event.key?.startsWith(CHAT_PREFIX)) return;
  const id = event.key.slice(CHAT_PREFIX.length);
  const mine = chats.find((chat) => chat.id === id);
  if (mine?.turn) return;
  const theirs = parseChat(id, event.newValue);
  chats = chats.filter((chat) => chat !== mine);
  if (theirs) chats.push(theirs);
  if (mine && mine === active) {
    active = theirs || blankChat();
    render();
  } else {
    renderSidebar();
  }
});

$("newChatBtn").addEventListener("click", newChat);
$("headerNewBtn").addEventListener("click", newChat);

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (active.turn) {
    active.turn.controller.abort();
    return;
  }
  if (sendBtn.disabled) return;
  const text = messageInput.value;
  const files = attachments
    .filter(isFile)
    .map(({ name, text, truncated }) => ({ name, text, truncated }));
  messageInput.value = "";
  attachments = [];
  renderAttachments();
  send(text, files);
});

messageInput.addEventListener("input", updateComposer);

messageInput.addEventListener("keydown", (event) => {
  // isComposing: Enter is confirming a word in an input method editor.
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || isTouch) return;
  event.preventDefault();
  if (!active.turn && !sendBtn.disabled) chatForm.requestSubmit();
});

// ---------- Attachments ----------

const isReading = (file) => file.text === undefined && !file.error;

function fileChip(file, onRemove = null) {
  const chip = make("li", file.error ? "file error" : "file");
  const label = make("span", "file-label");
  label.append(make("span", "file-name", file.name));
  const status =
    file.error ||
    (isReading(file) && "Reading…") ||
    (file.truncated && `Only the first ${file.text.length.toLocaleString()} characters`);
  if (status) label.append(make("span", "file-status", status));
  chip.title = file.name;
  chip.append(icon(ICONS.file), label);
  if (onRemove) chip.append(iconButton(ICONS.close, `Remove: ${file.name}`, onRemove));
  return chip;
}

function renderAttachments() {
  fileList.replaceChildren(
    ...attachments.map((file) =>
      fileChip(file, () => {
        file.controller.abort();
        attachments = attachments.filter((other) => other !== file);
        renderAttachments();
        messageInput.focus();
      }),
    ),
  );
  fileList.hidden = attachments.length === 0;
  updateComposer();
}

async function readAttachment(file, source) {
  try {
    if (source.size > MAX_FILE_BYTES) throw new ReplyError("This file is larger than 10 MB.");
    const response = await fetch(`/api/attachments?name=${encodeURIComponent(source.name)}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: source,
      signal: file.controller.signal,
    });
    const result = await response.json();
    if (!response.ok) {
      throw new ReplyError(typeof result.detail === "string" ? result.detail : "This file couldn't be read.");
    }
    const used = attachments.reduce((sum, other) => sum + (other.text?.length || 0), 0);
    if (used && used + result.text.length > attachmentLimit) {
      throw new ReplyError("Too long to send together with the other files.");
    }
    file.text = result.text;
    file.truncated = result.truncated;
    announce(`${file.name} attached`);
  } catch (err) {
    if (file.controller.signal.aborted) return;
    file.error = err instanceof ReplyError ? err.message : "This file couldn't be read.";
    announce(`${file.name}: ${file.error}`);
  }
  renderAttachments();
}

function addFiles(sources) {
  const usable = attachments.filter((file) => !file.error);
  const room = MAX_FILES - usable.length;
  if (sources.length > room) showToast(`You can attach up to ${MAX_FILES} files at a time`);
  const added = sources.slice(0, room).map((source) => {
    const file = { name: source.name, controller: new AbortController() };
    return { file, source };
  });
  attachments = [...usable, ...added.map(({ file }) => file)];
  renderAttachments();
  for (const { file, source } of added) readAttachment(file, source);
  messageInput.focus();
}

$("attachBtn").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  addFiles([...fileInput.files]);
  fileInput.value = ""; // Lets the same file be picked again.
});

messageInput.addEventListener("paste", (event) => {
  const { files } = event.clipboardData;
  // Copying from Word or Excel adds a picture next to the text; keep the text.
  if (!files.length || event.clipboardData.getData("text/plain")) return;
  event.preventDefault();
  addFiles([...files]);
});

const hasFiles = (event) => event.dataTransfer?.types.includes("Files");
const setDragging = (on) => chatForm.classList.toggle("is-dragging", on);

window.addEventListener("dragover", (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  setDragging(true);
});
window.addEventListener("dragleave", (event) => {
  if (!event.relatedTarget) setDragging(false);
});
window.addEventListener("drop", (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault(); // Otherwise the browser opens the file.
  setDragging(false);
  addFiles([...event.dataTransfer.files]);
});

// ---------- Theme ----------

function applyTheme(theme) {
  root.dataset.theme = theme;
  const next = theme === "dark" ? "light" : "dark";
  themeBtn.setAttribute("aria-label", `Switch to ${next} theme`);
  themeBtn.title = `Switch to ${next} theme`;
}

themeBtn.addEventListener("click", () => {
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  store.set(THEME_KEY, next);
  applyTheme(next);
});

// ---------- Start ----------

async function showModel() {
  const el = $("modelInfo");
  try {
    const info = await (await fetch("/api/info")).json();
    attachmentLimit = info.attachment_chars;
    el.textContent = info.ready ? info.model : "Model not set up";
    el.title = info.ready ? `${info.model} (${info.provider})` : "";
    el.classList.toggle("not-ready", !info.ready);
    el.hidden = false;
  } catch {
    el.hidden = true;
  }
}

for (const [path, prompt] of STARTERS) {
  const button = makeButton("", "", () => send(prompt));
  button.append(icon(path), make("span", "", prompt));
  const item = make("li");
  item.append(button);
  $("starters").append(item);
}

if (isTouch) $("composerHint").textContent = "Replies can be wrong.";
applyTheme(root.dataset.theme);
setSidebar(root.dataset.sidebar === "open");
nameInput.value = store.get(NAME_KEY) || "";
showGreeting();
showModel();
render();
if (!isTouch) messageInput.focus();
