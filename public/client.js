// client.js
(() => {
  const joinBtn = document.getElementById("joinBtn");
  const nameInput = document.getElementById("name");
  const loginDiv = document.getElementById("login");
  const chatUI = document.getElementById("chatUI");
  const messagesEl = document.getElementById("messages");
  const msgBox = document.getElementById("msgBox");
  const sendBtn = document.getElementById("sendBtn");
  const fileInput = document.getElementById("fileInput");
  const uploadBtn = document.getElementById("uploadBtn");
  const listBtn = document.getElementById("listBtn");

  let ws = null;
  let myName = null;

  function addMessage(obj) {
    // obj could be: {type:'system', message}, {type:'msg', name, color, message}, {type:'file', name, filename, url}
    const wrap = document.createElement("div");
    wrap.className = "msg";
    if (obj.type === "system") {
      wrap.classList.add("system");
      wrap.innerHTML = `<span class="system-bubble">${obj.message}</span>`;
    } else if (obj.type === "msg") {
      const dot = `<span class="author-dot" style="background:${obj.color}"></span>`;
      const author = `<span class="author" style="color:${obj.color}">${escapeHtml(obj.name)}</span>`;
      const text = `<span class="txt">${escapeHtml(obj.message)}</span>`;
      wrap.innerHTML = `${dot}${author}: ${text}`;
    } else if (obj.type === "file") {
      const dot = `<span class="author-dot" style="background:#f39c12"></span>`;
      const author = `<span class="author" style="color:${obj.color||'#fff'}">${escapeHtml(obj.name)}</span>`;
      const link = `<a href="${obj.url}" target="_blank" rel="noopener noreferrer">${escapeHtml(obj.filename)}</a>`;
      wrap.innerHTML = `${dot}${author} shared ${link}`;
      // system styling for the announcement if flagged system
      if (obj.system) wrap.classList.add("system");
    }
    messagesEl.appendChild(wrap);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  function connectWS(name) {
    // choose protocol
    const protocol = location.protocol === "https:" ? "wss://" : "ws://";
    const host = window.location.host;
    ws = new WebSocket(protocol + host);

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "join", name }));
    };

    ws.onmessage = (ev) => {
      try {
        const obj = JSON.parse(ev.data);
        if (obj.type === "history") {
          // load history
          (obj.items || []).forEach(it => addMessage(it));
        } else {
          addMessage(obj);
        }
      } catch (e) {
        // fallback: if server sent plain text, wrap as system
        addMessage({ type: "system", message: ev.data });
      }
    };

    ws.onclose = () => {
      addMessage({ type: "system", message: "Disconnected from server" });
    };

    ws.onerror = () => {
      addMessage({ type: "system", message: "Connection error" });
    };
  }

  joinBtn.addEventListener("click", () => {
    const name = nameInput.value.trim();
    if (!name) return alert("Enter your name");
    myName = name;
    loginDiv.classList.add("hidden");
    chatUI.classList.remove("hidden");
    connectWS(name);
  });

  sendBtn.addEventListener("click", () => {
    const txt = msgBox.value.trim();
    if (!txt) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "msg", message: txt }));
      msgBox.value = "";
    } else {
      alert("Not connected");
    }
  });

  msgBox.addEventListener("keydown", (e) => {
    if (e.key === "Enter") sendBtn.click();
  });

  uploadBtn.addEventListener("click", async () => {
    const file = fileInput.files[0];
    if (!file) return alert("Pick a file first");
    const form = new FormData();
    form.append("file", file);
    form.append("name", myName);

    try {
      const res = await fetch("/upload", { method: "POST", body: form });
      const j = await res.json();
      if (!j.ok) {
        alert("Upload failed");
      } else {
        addMessage({ type: "system", message: `Uploaded ${file.name}` });
        fileInput.value = "";
      }
    } catch (e) {
      alert("Upload error");
    }
  });

  listBtn.addEventListener("click", async () => {
    // request list by fetching /uploads folder (simple)
    try {
      // we will attempt to GET the uploads directory listing endpoint - simple approach:
      // The server doesn't expose dir listing, but uploaded messages are saved to history and clients will see them.
      addMessage({ type: "system", message: "Uploaded files are shown when someone uploads. Use the upload button to share." });
    } catch (e) {
      addMessage({ type: "system", message: "Cannot list files." });
    }
  });

})();
