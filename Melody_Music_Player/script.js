(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const audio = $("audio"), fileInput = $("fileInput"), trackList = $("trackList");
  const searchInput = $("searchInput"), seekBar = $("seekBar"), volumeBar = $("volumeBar");
  const DB_NAME = "melody-music-library", STORE = "tracks";
  let db, songs = [], currentId = null, category = "all", view = "all";
  let shuffle = false, repeat = 0, toastTimer;

  function notify(message) {
    const toast = $("toast"); toast.textContent = message; toast.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }
  function openDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("addedAt", "addedAt");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  function dbRequest(mode, action, value) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode), store = tx.objectStore(STORE);
      const req = value === undefined ? store[action]() : store[action](value);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  const currentSong = () => songs.find(s => s.id === currentId) || null;
  const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function time(seconds) {
    if (!Number.isFinite(seconds)) return "0:00";
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  }
  function guessGenre(name) {
    const n = name.toLowerCase();
    if (/rock|metal|punk|guitar/.test(n)) return "rock";
    if (/classical|piano|symphony|sonata|mozart|bach/.test(n)) return "classical";
    if (/pop|dance|love|remix/.test(n)) return "pop";
    return "other";
  }
  function visibleSongs() {
    const q = searchInput.value.trim().toLowerCase();
    let list = songs.filter(s => {
      const matchesQuery = `${s.name} ${s.artist}`.toLowerCase().includes(q);
      const matchesCategory = category === "all" || s.genre === category;
      const matchesView = view === "favorites" ? s.favorite : view === "recent" ? true : true;
      return matchesQuery && matchesCategory && matchesView;
    });
    if (view === "recent") list.sort((a,b) => b.addedAt - a.addedAt);
    else if ($("sortSelect").value === "az") list.sort((a,b) => a.name.localeCompare(b.name));
    else if ($("sortSelect").value === "artist") list.sort((a,b) => a.artist.localeCompare(b.artist));
    else list.sort((a,b) => b.addedAt - a.addedAt);
    return list;
  }
  function render() {
    const list = visibleSongs();
    $("trackCount").textContent = `${list.length} ${list.length === 1 ? "track" : "tracks"}`;
    $("sectionTitle").textContent = view === "favorites" ? "Liked songs" : view === "recent" ? "Recently added" : "Your playlist";
    if (!list.length) {
      trackList.innerHTML = `<div class="empty-state"><div class="empty-icon"><i class="fa-solid ${view === "favorites" ? "fa-heart" : "fa-headphones"}"></i></div><h3>${songs.length ? "Nothing here just yet" : "Your playlist is waiting"}</h3><p>${songs.length ? "Try another category or search." : "Add audio files from your device to get started."}</p>${songs.length ? "" : '<button class="text-btn" id="emptyAdd"><i class="fa-solid fa-plus"></i> Choose music</button>'}</div>`;
      $("emptyAdd")?.addEventListener("click", () => fileInput.click());
    } else {
      trackList.innerHTML = list.map((s, i) => `<div class="track-row ${s.id === currentId ? "current" : ""}" data-id="${s.id}" role="button" tabindex="0" aria-label="Play ${escapeHTML(s.name)}">
        <span class="row-number">${s.id === currentId && !audio.paused ? '<i class="fa-solid fa-volume-high"></i>' : String(i + 1).padStart(2,"0")}</span>
        <span class="track-info"><span class="track-thumb"><i class="fa-solid fa-music"></i></span><span class="track-text"><span class="track-name">${escapeHTML(s.name)}</span><span class="track-artist">${escapeHTML(s.artist)}</span></span></span>
        <span class="genre-tag">${escapeHTML(s.genre[0].toUpperCase()+s.genre.slice(1))}</span><span class="track-duration">${time(s.duration)}</span>
        <span class="row-actions"><button class="row-like ${s.favorite ? "liked" : ""}" data-like="${s.id}" title="Like song"><i class="${s.favorite ? "fa-solid" : "fa-regular"} fa-heart"></i></button></span></div>`).join("");
    }
    $("queueCount").textContent = `${Math.max(0,songs.length-(currentId ? 1 : 0))} songs`;
    renderQueue(); updateLikeButton();
  }
  function renderQueue() {
    const next = songs.filter(s => s.id !== currentId).slice(0,3);
    $("upNext").innerHTML = next.length ? next.map(s => `<div class="queue-item"><span class="queue-mini"><i class="fa-solid fa-music"></i></span><span class="queue-info"><strong>${escapeHTML(s.name)}</strong><small>${escapeHTML(s.artist)}</small></span></div>`).join("") : '<span class="queue-empty">Your next songs will appear here.</span>';
  }
  function updateLikeButton() {
    const s = currentSong(), btn = $("nowLike");
    btn.classList.toggle("liked", !!s?.favorite);
    btn.innerHTML = `<i class="${s?.favorite ? "fa-solid" : "fa-regular"} fa-heart"></i>`;
  }
  async function persist(song) { await dbRequest("readwrite","put",song); }
  async function addFiles(files) {
    const valid = Array.from(files).filter(f => f.type.startsWith("audio/"));
    if (!valid.length) { notify("Please choose supported audio files."); return; }
    let added = 0;
    for (const file of valid) {
      const song = {id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/,""), artist:"Your device", genre:guessGenre(file.name), duration:0, favorite:false, addedAt:Date.now()+added, blob:file};
      await persist(song); songs.push(song); added++;
    }
    render(); notify(`${added} ${added === 1 ? "song" : "songs"} added to your library.`);
    if (!currentId && songs.length) await play(songs[0].id);
  }
  async function play(id) {
    const song = songs.find(s => s.id === id); if (!song) return;
    currentId = id;
    if (audio.dataset.objectUrl) URL.revokeObjectURL(audio.dataset.objectUrl);
    const url = URL.createObjectURL(song.blob);
    audio.dataset.objectUrl = url; audio.src = url;
    $("nowTitle").textContent = song.name; $("nowArtist").textContent = song.artist;
    $("albumArt").classList.add("playing-art");
    try { await audio.play(); } catch { notify("This audio file could not be played by your browser."); }
    render();
  }
  function playPause() {
    if (!currentId) { if (songs[0]) play(songs[0].id); return; }
    if (audio.paused) audio.play().catch(() => notify("Unable to play this audio file."));
    else audio.pause();
  }
  function nextSong(direction=1) {
    if (!songs.length) return;
    let index = songs.findIndex(s => s.id === currentId);
    if (shuffle && songs.length > 1) {
      let n; do { n = Math.floor(Math.random()*songs.length); } while (n === index);
      index = n;
    } else index = (index + direction + songs.length) % songs.length;
    play(songs[index].id);
  }
  async function toggleFavorite(id) {
    const song = songs.find(s => s.id === id); if (!song) return;
    song.favorite = !song.favorite; await persist(song); render();
  }

  fileInput.addEventListener("change", e => { addFiles(e.target.files); fileInput.value = ""; });
  ["heroAdd","emptyAdd","dropAdd"].forEach(id => $(id)?.addEventListener("click", () => fileInput.click()));
  $("dropZone").addEventListener("dragover", e => { e.preventDefault(); $("dropZone").classList.add("dragover"); });
  $("dropZone").addEventListener("dragleave", () => $("dropZone").classList.remove("dragover"));
  $("dropZone").addEventListener("drop", e => { e.preventDefault(); $("dropZone").classList.remove("dragover"); addFiles(e.dataTransfer.files); });
  trackList.addEventListener("click", e => {
    const like = e.target.closest("[data-like]");
    if (like) { e.stopPropagation(); toggleFavorite(like.dataset.like); return; }
    const row = e.target.closest("[data-id]"); if (row) play(row.dataset.id);
  });
  trackList.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-id]")) { e.preventDefault(); play(e.target.dataset.id); } });
  searchInput.addEventListener("input", render);
  $("sortSelect").addEventListener("change", render);
  $("categoryFilters").addEventListener("click", e => {
    const btn = e.target.closest("[data-category]"); if (!btn) return;
    category = btn.dataset.category;
    document.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c === btn));
    render();
  });
  document.querySelectorAll(".nav-item").forEach(btn => btn.addEventListener("click", () => {
    view = btn.dataset.view;
    document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b === btn));
    category = "all"; document.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c.dataset.category === "all"));
    render();
  }));
  $("playBtn").addEventListener("click", playPause);
  $("prevBtn").addEventListener("click", () => { if (audio.currentTime > 3) audio.currentTime = 0; else nextSong(-1); });
  $("nextBtn").addEventListener("click", () => nextSong(1));
  $("shuffleBtn").addEventListener("click", () => { shuffle = !shuffle; $("shuffleBtn").classList.toggle("active",shuffle); notify(shuffle ? "Shuffle is on" : "Shuffle is off"); });
  $("repeatBtn").addEventListener("click", () => {
    repeat = (repeat + 1) % 3;
    audio.loop = repeat === 2;
    $("repeatBtn").classList.toggle("active", repeat !== 0);
    $("repeatBtn").innerHTML = repeat === 2 ? '<i class="fa-solid fa-repeat"></i><sup>1</sup>' : '<i class="fa-solid fa-repeat"></i>';
    $("repeatBtn").title = ["Repeat off","Repeat playlist","Repeat one"][repeat];
    notify($("repeatBtn").title);
  });
  $("nowLike").addEventListener("click", () => { if (currentId) toggleFavorite(currentId); });
  $("clearQueue").addEventListener("click", async () => {
    if (!songs.length) { notify("Your playlist is already empty."); return; }
    if (!confirm("Remove all songs from your library? This cannot be undone.")) return;
    audio.pause(); if (audio.dataset.objectUrl) URL.revokeObjectURL(audio.dataset.objectUrl);
    await dbRequest("readwrite","clear"); songs=[]; currentId=null; audio.removeAttribute("src"); audio.load();
    $("nowTitle").textContent="Nothing playing yet"; $("nowArtist").textContent="Choose a song from your library";
    render(); notify("Your playlist has been cleared.");
  });
  volumeBar.addEventListener("input", () => { audio.volume = Number(volumeBar.value); $("volumeValue").textContent = `${Math.round(audio.volume*100)}%`; });
  audio.volume = .75;
  seekBar.addEventListener("input", () => { if (audio.duration) audio.currentTime = (Number(seekBar.value)/1000)*audio.duration; });
  audio.addEventListener("timeupdate", () => {
    if (!audio.duration) return;
    seekBar.value = String(Math.round(audio.currentTime/audio.duration*1000));
    $("elapsed").textContent = time(audio.currentTime); $("totalTime").textContent = time(audio.duration);
  });
  audio.addEventListener("loadedmetadata", async () => {
    $("totalTime").textContent = time(audio.duration);
    const s = currentSong(); if (s && Number.isFinite(audio.duration)) { s.duration = audio.duration; await persist(s); render(); }
  });
  audio.addEventListener("play", () => { $("playBtn").innerHTML='<i class="fa-solid fa-pause"></i>'; render(); });
  audio.addEventListener("pause", () => { $("playBtn").innerHTML='<i class="fa-solid fa-play"></i>'; render(); });
  audio.addEventListener("ended", () => { if (repeat === 2) return; if (repeat === 1 || songs.length > 1) nextSong(1); else { audio.currentTime=0; audio.pause(); } });
  window.addEventListener("keydown", e => {
    if (e.key === "/" && !["INPUT","TEXTAREA"].includes(document.activeElement.tagName)) { e.preventDefault(); searchInput.focus(); }
    if (e.code === "Space" && !["INPUT","TEXTAREA","BUTTON"].includes(document.activeElement.tagName)) { e.preventDefault(); playPause(); }
  });
  (async function init() {
    try {
      db = await openDB();
      songs = await dbRequest("readonly","getAll");
      songs.sort((a,b) => b.addedAt-a.addedAt);
      render();
      if (songs.length) notify(`Welcome back — ${songs.length} saved ${songs.length===1?"song":"songs"} ready.`);
    } catch (err) {
      console.error(err); notify("Your browser storage is unavailable. Try a recent browser.");
    }
  })();
})();