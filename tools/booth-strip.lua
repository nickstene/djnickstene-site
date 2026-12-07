-- DJ Nick Stene · booth strip for Hammerspoon (goes in ~/.hammerspoon/init.lua)
-- v2 (12/7/26): a request LIST at the top of the screen, above Serato (even full screen).
-- It never takes keyboard focus. Each request stays until you click Played.
--   Drag any empty spot to move it; drag any edge or corner to resize to any shape; ↺ resets.
--   ‹ ›     cycle through the list (count shows "2 of 5")
--   Copy    puts "Song - Artist" on the clipboard (the Apple Music spelling when one was found)
--   Open    opens the guest's link (only shows when they sent one)
--   Played  clears that request
-- Order: PAID first, then pledged tips (biggest first), then free requests (oldest first).
-- Spelling: each song is looked up in Apple's free music catalog (iTunes Search, no account).
--   Wrong letters in what the guest typed show in red; the catalog spelling shows under it.
-- Tips: when a tip arrives, djnickstene.com/booth opens in Chrome behind Serato if it isn't open.
-- The list is saved, so it survives a Hammerspoon reload. Menu bar 🎵: tests, undo, clear, reconnect.

boothTopic = "djns-lt2i2ry7nunlxf5p5ocm"
boothURL = "wss://ntfy.sh/" .. boothTopic .. "/ws"
boothBoothPage = "https://djnickstene.com/booth/"
boothList = {}        -- every request not yet played
boothAt = 1           -- which one the strip shows
boothLastPlayed = nil
boothStrip, boothFlash, boothWS, boothRetry, boothCopiedTimer = nil, nil, nil, nil, nil

local W_MAX, H = 1100, 156
local GOLD  = { red = 0.88, green = 0.72, blue = 0.38, alpha = 1 }
local GREEN = { red = 0.30, green = 0.82, blue = 0.49, alpha = 1 }
local DARK  = { red = 0.11, green = 0.11, blue = 0.11, alpha = 1 }
local RED   = { red = 0.85, green = 0.10, blue = 0.10, alpha = 1 }
local BTN   = { red = 0, green = 0, blue = 0, alpha = 0.22 }

-- ---------- saving ----------
local function save()
  local keep = {}
  for _, r in ipairs(boothList) do
    local c = {}
    for k, v in pairs(r) do if k ~= "pending" then c[k] = v end end
    table.insert(keep, c)
  end
  hs.settings.set("boothList", hs.json.encode(keep))
end
local function load()
  local s = hs.settings.get("boothList")
  if s then local ok, t = pcall(hs.json.decode, s); if ok and type(t) == "table" then boothList = t end end
end

-- ---------- sorting ----------
local function rank(r) if r.kind == "paid" then return 3 elseif r.kind == "tip" then return 2 end return 1 end
local function sortList()
  table.sort(boothList, function(a, b)
    if rank(a) ~= rank(b) then return rank(a) > rank(b) end
    if (a.amount or 0) ~= (b.amount or 0) then return (a.amount or 0) > (b.amount or 0) end
    return (a.t or 0) < (b.t or 0)
  end)
end
local function indexOf(id) for i, r in ipairs(boothList) do if r.id == id then return i end end return nil end

-- ---------- spelling ----------
local function chars(s) local t = {}; for _, c in utf8.codes(s) do t[#t + 1] = utf8.char(c) end; return t end
local function clean(s)
  s = (s or ""):lower()
  s = s:gsub("%b()", ""):gsub("%b[]", ""):gsub(" %- .*$", "")   -- drop (feat. x), [remix], " - Remastered"
  s = s:gsub("[^%w%s&']", " "):gsub("%s+", " ")
  return (s:gsub("^%s+", ""):gsub("%s+$", ""))
end
local function lcsTable(a, b)
  local m, n, L = #a, #b, {}
  for i = 0, m do L[i] = {}; for j = 0, n do L[i][j] = 0 end end
  for i = 1, m do for j = 1, n do
    if a[i] == b[j] then L[i][j] = L[i - 1][j - 1] + 1 else L[i][j] = math.max(L[i - 1][j], L[i][j - 1]) end
  end end
  return L
end
local function similarity(x, y)
  local a, b = chars(clean(x)), chars(clean(y))
  if #a + #b == 0 then return 0 end
  return 2 * lcsTable(a, b)[#a][#b] / (#a + #b)
end
-- which letters of `typed` are not in `right` (case-insensitive); returns a set of positions
local function wrongLetters(typed, right)
  local a, b = chars(typed:lower()), chars(right:lower())
  local L, bad, i, j = lcsTable(a, b), {}, #a, #b
  local keep, gap = {}, {}
  while i > 0 and j > 0 do
    if a[i] == b[j] then keep[i] = true; i, j = i - 1, j - 1
    elseif L[i - 1][j] >= L[i][j - 1] then i = i - 1
    else
      if b[j]:match("%w") then gap[math.min(i + 1, #a)] = true end   -- a letter is missing here
      j = j - 1
    end
  end
  while j > 0 do if b[j]:match("%w") then gap[1] = true end; j = j - 1 end
  for k, c in ipairs(a) do if (not keep[k] or gap[k]) and c:match("%w") then bad[k] = true end end
  return bad
end

local redraw
local function lookup(r)
  if not r.song or r.song == "" or r.check then return end
  r.pending = true
  local term = hs.http.encodeForQuery(r.song .. " " .. (r.artist or ""))
  hs.http.asyncGet("https://itunes.apple.com/search?entity=song&limit=8&country=US&term=" .. term, nil,
    function(status, body)
      r.pending = nil
      local best, score = nil, 0
      if status == 200 then
        local ok, j = pcall(hs.json.decode, body)
        if ok and j and j.results then
          for _, x in ipairs(j.results) do
            local s = similarity(r.song, x.trackName or "") * (r.artist ~= "" and 0.6 or 1)
                    + (r.artist ~= "" and similarity(r.artist, x.artistName or "") * 0.4 or 0)
            if s > score then best, score = x, s end
          end
        end
      end
      if best and score >= 0.45 then
        local title = (best.trackName or ""):gsub(" %(feat%..-%)", ""):gsub(" %[feat%..-%]", "")
        r.check = { title = title, artist = best.artistName or "" }
      else
        r.check = { none = true }
      end
      save(); if redraw then redraw(false) end
    end)
end

-- ---------- /booth behind Serato ----------
local function boothTabOpen()
  if not hs.application.get("Google Chrome") then return false end
  local ok, res = hs.osascript.applescript([[
    tell application "Google Chrome"
      repeat with w in windows
        repeat with t in tabs of w
          if URL of t contains "djnickstene.com/booth" then return true
        end repeat
      end repeat
    end tell
    return false]])
  return ok and res == true
end
local function openBoothBehind()
  if boothTabOpen() then return end
  local front = hs.application.frontmostApplication()
  hs.execute('open -g -a "Google Chrome" "' .. boothBoothPage .. '"')
  hs.timer.doAfter(1.2, function() if front then front:activate() end end)   -- keep Serato in front
end

-- ---------- drawing ----------
local function clearStrip()
  if boothFlash then boothFlash:stop(); boothFlash = nil end
  if boothStrip then boothStrip:delete(); boothStrip = nil end
end

local function tipLine(r)
  if r.kind == "paid" then return "PAID $" .. (r.amount or "?") .. " · " .. (r.via or "Venmo"):upper() end
  if r.kind == "tip" then return "$" .. r.amount .. " TIP PLEDGED" end
  return "NO TIP"
end

local function typedLine(r, color, S)
  local base = { font = { name = "Helvetica-Bold", size = 30 * (S or 1) }, color = color }
  if not r.song or r.song == "" then
    return hs.styledtext.new((r.linkApp or "Song") .. " link — tap Open", base)
  end
  local typed = r.song .. (r.artist ~= "" and (" — " .. r.artist) or "")
  if not (r.check and r.check.title) then return hs.styledtext.new(typed, base) end
  local right = r.check.title .. " — " .. r.check.artist
  local bad = wrongLetters(typed, right)
  local out = hs.styledtext.new("", base)
  for k, c in ipairs(chars(typed)) do
    if bad[k] then
      out = out .. hs.styledtext.new(c, { font = base.font, color = RED, underlineStyle = hs.styledtext.lineStyles.single })
    else
      out = out .. hs.styledtext.new(c, base)
    end
  end
  return out
end

local function checkLine(r)
  if not r.song or r.song == "" then return "" end
  if r.pending then return "Checking spelling…" end
  if not r.check then return "" end
  if r.check.none then return "Not found in Apple Music: check the spelling by ear" end
  local typed = clean(r.song .. " " .. (r.artist or ""))
  local right = clean(r.check.title .. " " .. r.check.artist)
  if typed == right then return "✓ Spelled right (Apple Music)" end
  return "Apple Music: " .. r.check.title .. " — " .. r.check.artist
end

-- ---------- size and position (drag the strip, resize from any edge or corner, ↺ resets) ----------
local BASE_W = W_MAX
local OY = 0          -- vertical offset (base units) that centers the content in a tall strip
local function screenFrame() return hs.screen.mainScreen():fullFrame() end
local function defaultSize() local f = screenFrame(); local w = math.min(BASE_W, f.w - 40); return { w = w, h = H * w / BASE_W } end
local function defaultPos(sz) local f = screenFrame(); return { x = f.x + (f.w - sz.w) / 2, y = f.y + 32 } end
local function loadGeom()
  local sz = hs.settings.get("boothSize")
  sz = (type(sz) == "table" and sz.w and sz.h) and { w = sz.w, h = sz.h } or defaultSize()
  local pos = hs.settings.get("boothPos")
  local p = (type(pos) == "table" and pos.x and pos.y) and { x = pos.x, y = pos.y } or defaultPos(sz)
  -- if it would land off every screen (monitor unplugged), put it back to default
  local onScreen = false
  for _, sc in ipairs(hs.screen.allScreens()) do
    local f = sc:fullFrame()
    if p.x + 80 > f.x and p.x < f.x + f.w - 80 and p.y + 40 > f.y and p.y < f.y + f.h - 40 then onScreen = true end
  end
  if not onScreen then sz = defaultSize(); p = defaultPos(sz) end
  return sz, p
end
hs.settings.clear("boothScale")            -- old v2 setting
boothSize, boothPos = loadGeom()
local function saveGeom()
  hs.settings.set("boothSize", { w = boothSize.w, h = boothSize.h }); hs.settings.set("boothPos", { x = boothPos.x, y = boothPos.y })
end
function boothResetGeom()
  hs.settings.clear("boothSize"); hs.settings.clear("boothPos")
  boothSize = defaultSize(); boothPos = defaultPos(boothSize); redraw(false)
end
local MIN_W, MIN_H = 380, 90
boothDragTimer = nil

local function button(id, label, x, y, w, ink, S, h, size)
  h = h or 44; size = size or 20
  return
    { id = id, type = "rectangle", action = "fill", fillColor = BTN, trackMouseDown = true,
      roundedRectRadii = { xRadius = 10 * S, yRadius = 10 * S }, frame = { x = x * S, y = (y + OY) * S, w = w * S, h = h * S } },
    { id = id, type = "text", text = label, textSize = size * S, textFont = "Helvetica-Bold", textColor = ink,
      textAlignment = "center", trackMouseDown = true,
      frame = { x = x * S, y = (y + OY + (h - size * 1.25) / 2) * S, w = w * S, h = size * 1.4 * S } }
end

-- follow the mouse while the left button is held (no Accessibility permission needed)
local function track(onMove)
  if boothDragTimer then boothDragTimer:stop() end
  local start = hs.mouse.absolutePosition()
  boothDragTimer = hs.timer.doEvery(1 / 30, function()
    local m = hs.mouse.absolutePosition()
    onMove(m.x - start.x, m.y - start.y)
    if not hs.eventtap.checkMouseButtons().left then
      boothDragTimer:stop(); boothDragTimer = nil; saveGeom(); redraw(false)
    end
  end)
end

-- ---------- layout: text and buttons keep a readable size; the layout flows to fit the strip ----------
local WIDE_AT = 720                            -- narrower than this: buttons move to a row along the bottom
local function textW(str, size, bold)
  local ok, sz = pcall(hs.drawing.getTextDrawingSize, str or "", { font = bold and "Helvetica-Bold" or "Helvetica", size = size })
  return (ok and sz and sz.w) or (#(str or "") * size * 0.55)
end
local function nLines(str, size, bold, avail)
  if not str or str == "" then return 0 end
  return math.max(1, math.ceil(textW(str, size, bold) * 1.04 / math.max(avail, 50)))
end
-- everything in base units (S = 1 means today's size); returns the parts and the height they need
local function layout(r, W)
  local L = { wide = W >= WIDE_AT }
  local tx = 24
  local tw = L.wide and (W - 300) or (W - 48)
  local songText = (r.song and r.song ~= "") and (r.song .. (r.artist ~= "" and (" — " .. r.artist) or ""))
                   or ((r.linkApp or "Song") .. " link — tap Open")
  local extra = {}
  if r.shout and r.shout ~= "" then table.insert(extra, "📣 " .. r.shout) end
  if r.name and r.name ~= "" then table.insert(extra, "🙋 " .. r.name) end
  local extraText, check = table.concat(extra, "     "), checkLine(r)
  local y = 10
  L.tip = { x = tx, y = y, w = L.wide and tw or (W - 220), h = 24 }; y = y + 28
  local sl = nLines(songText, 30, true, tw)
  L.song = { x = tx, y = y, w = tw, h = 38 * sl }; y = y + 38 * sl + 4
  local cl = nLines(check, 19, true, tw)
  L.check = { x = tx, y = y, w = tw, h = 25 * cl }; y = y + (cl > 0 and 25 * cl + 6 or 0)
  local el = nLines(extraText, 17, false, tw)
  L.extra = { x = tx, y = y, w = tw, h = 23 * el, text = extraText }; y = y + (el > 0 and 23 * el or 0)
  local textBottom = y + 12
  L.count = { x = W - 272, y = 10, w = 116, h = 24 }
  L.reset = { x = W - 148, y = 6, w = 40, h = 30 }
  if not L.wide then L.count = { x = W - 196, y = 10, w = 116, h = 24 }; L.reset = { x = W - 72, y = 6, w = 48, h = 30 } end
  local hasOpen = r.link and r.link ~= ""
  if L.wide then
    local bx = W - 272
    L.btn = { prev = { bx, 40, 54 }, next = { bx + 62, 40, 54 }, copy = { bx + 124, 40, 124 }, played = { bx + 124, 96, 124 } }
    if hasOpen then L.btn.open = { bx, 96, 116 } end
    L.need = math.max(156, textBottom)
  else
    local ids = hasOpen and { "prev", "next", "copy", "open", "played" } or { "prev", "next", "copy", "played" }
    local weight = { prev = 1, next = 1, copy = 2, open = 2, played = 2 }
    local tot = 0; for _, id in ipairs(ids) do tot = tot + weight[id] end
    local gap, avail = 8, W - 48 - 8 * (#ids - 1)
    L.btn, L.btnRowY = {}, textBottom
    local x = 24
    for _, id in ipairs(ids) do local bw = avail * weight[id] / tot; L.btn[id] = { x, textBottom, bw }; x = x + bw + gap end
    L.need = textBottom + 44 + 14
  end
  L.songText = songText; L.checkText = check
  return L
end
local function scaleFor(sz) return math.max(1, math.min(1.8, math.min(sz.w / BASE_W, sz.h / H))) end
function boothNeededHeight(w)        -- smallest height (pixels) that shows everything at this width
  local r = boothList[boothAt]; if not r then return MIN_H end
  return layout(r, w).need          -- at today's text size; a taller strip only makes it bigger
end

redraw = function(flash)
  clearStrip()
  if #boothList == 0 then return end
  if boothAt > #boothList then boothAt = #boothList end
  if boothAt < 1 then boothAt = 1 end
  local r = boothList[boothAt]
  local S = scaleFor(boothSize)
  local W = boothSize.w / S
  local L = layout(r, W)
  if L.need * S > boothSize.h + 0.5 then boothSize = { w = boothSize.w, h = L.need * S }; saveGeom() end   -- grow so nothing is cut off
  local Hh = boothSize.h / S
  OY = L.wide and math.max(0, (Hh - L.need) / 2) or 0
  if not L.wide then for _, b in pairs(L.btn) do b[2] = b[2] + (Hh - L.need) end end    -- button row hugs the bottom
  local bg = (r.kind == "paid") and GREEN or ((r.kind == "tip") and GOLD or DARK)
  local ink = (r.kind == "req") and { white = 1 } or { white = 0 }
  local function fr(t) return { x = t.x * S, y = (t.y + OY) * S, w = t.w * S, h = t.h * S } end

  boothStrip = hs.canvas.new({ x = boothPos.x, y = boothPos.y, w = boothSize.w, h = boothSize.h })
  boothStrip:level(hs.canvas.windowLevels.screenSaver)
  boothStrip:behavior({ "canJoinAllSpaces", "stationary", "fullScreenAuxiliary" })
  boothStrip:clickActivating(false)            -- clicking it never steals focus from Serato
  boothStrip:appendElements(
    { id = "bg", type = "rectangle", action = "fill", fillColor = bg, trackMouseDown = true,
      roundedRectRadii = { xRadius = 16 * S, yRadius = 16 * S } },
    { type = "text", text = tipLine(r), textSize = 18 * S, textFont = "Helvetica-Bold", textColor = ink, frame = fr(L.tip) },
    { type = "text", text = typedLine(r, ink, S), frame = fr(L.song) },
    { type = "text", text = L.checkText, textSize = 19 * S, textFont = "Helvetica-Bold", textColor = ink, frame = fr(L.check) },
    { type = "text", text = L.extra.text, textSize = 17 * S, textColor = ink, frame = fr(L.extra) },
    { type = "text", text = boothAt .. " of " .. #boothList, textSize = 18 * S, textFont = "Helvetica-Bold",
      textColor = ink, textAlignment = "center", frame = fr(L.count) }
  )
  -- resize handles: every edge and corner (invisible, in real pixels)
  local PW, PH, E, C = boothSize.w, boothSize.h, 10, 22
  local handles = {
    { "rs:-1:0", 0, C, E, PH - 2 * C }, { "rs:1:0", PW - E, C, E, PH - 2 * C },
    { "rs:0:-1", C, 0, PW - 2 * C, E }, { "rs:0:1", C, PH - E, PW - 2 * C, E },
    { "rs:-1:-1", 0, 0, C, C }, { "rs:1:-1", PW - C, 0, C, C },
    { "rs:-1:1", 0, PH - C, C, C }, { "rs:1:1", PW - C, PH - C, C, C },
  }
  for _, hd in ipairs(handles) do
    boothStrip:appendElements({ id = hd[1], type = "rectangle", action = "fill", fillColor = { white = 0, alpha = 0.001 },
      trackMouseDown = true, frame = { x = hd[2], y = hd[3], w = hd[4], h = hd[5] } })
  end
  local labels = { prev = "‹", next = "›", copy = boothCopiedTimer and "Copied ✓" or "Copy", open = "Open", played = "Played" }
  boothStrip:appendElements(button("reset", "↺", L.reset.x, L.reset.y, L.reset.w, ink, S, 30, 20))
  for id, b in pairs(L.btn) do boothStrip:appendElements(button(id, labels[id], b[1], b[2], b[3], ink, S)) end

  boothStrip:canvasMouseEvents(true, false, false, false)
  boothStrip:mouseCallback(function(_, msg, id)
    if msg ~= "mouseDown" then return end
    local cur = boothList[boothAt]
    if id == "prev" then boothAt = (boothAt - 2) % #boothList + 1; redraw(false)
    elseif id == "next" then boothAt = boothAt % #boothList + 1; redraw(false)
    elseif id == "copy" and cur then
      local text
      if cur.check and cur.check.title then text = cur.check.title .. " - " .. cur.check.artist
      elseif cur.song and cur.song ~= "" then text = cur.song .. ((cur.artist ~= "") and (" - " .. cur.artist) or "")
      else text = cur.link or "" end
      hs.pasteboard.setContents(text)
      if boothCopiedTimer then boothCopiedTimer:stop() end
      boothCopiedTimer = hs.timer.doAfter(1.5, function() boothCopiedTimer = nil; redraw(false) end)
      redraw(false)
    elseif id == "open" and cur and cur.link then hs.urlevent.openURL(cur.link)
    elseif id == "played" and cur then
      boothLastPlayed = table.remove(boothList, boothAt); save(); redraw(false)
    elseif id == "reset" then boothResetGeom()
    elseif type(id) == "string" and id:sub(1, 3) == "rs:" then   -- resize from any edge or corner, any shape
      local hx, vy = id:match("^rs:(%-?%d):(%-?%d)$"); hx, vy = tonumber(hx), tonumber(vy)
      local sw, sh, sx, sy = boothSize.w, boothSize.h, boothPos.x, boothPos.y
      local maxW, maxH = 0, 0
      for _, sc in ipairs(hs.screen.allScreens()) do local f = sc:fullFrame(); maxW = math.max(maxW, f.w); maxH = math.max(maxH, f.h) end
      local last = { w = sw, h = sh }
      track(function(dx, dy)
        local nw = math.max(MIN_W, math.min(maxW, sw + hx * dx))
        local nh = math.max(MIN_H, boothNeededHeight(nw), math.min(maxH, sh + vy * dy))
        boothSize = { w = nw, h = nh }
        boothPos = { x = (hx == -1) and (sx + sw - nw) or sx, y = (vy == -1) and (sy + sh - nh) or sy }
        if math.abs(nw - last.w) > 3 or math.abs(nh - last.h) > 3 then last = { w = nw, h = nh }; redraw(false) end
      end)
    else                                            -- anywhere else: drag to move (never dismisses)
      local sx, sy = boothPos.x, boothPos.y
      track(function(dx, dy)
        boothPos = { x = sx + dx, y = sy + dy }
        if boothStrip then boothStrip:topLeft(boothPos) end
      end)
    end
  end)
  boothStrip:show()
  if flash then
    local on, n = true, 0
    boothFlash = hs.timer.doEvery(0.4, function()
      n = n + 1; on = not on
      if boothStrip then boothStrip:alpha(on and 1 or 0.35) end
      if n >= 12 then if boothFlash then boothFlash:stop(); boothFlash = nil end; if boothStrip then boothStrip:alpha(1) end end
    end)
  end
end

-- ---------- incoming messages ----------
local function field(msg, emoji)
  for line in (msg .. "\n"):gmatch("(.-)\n") do
    if line:sub(1, #emoji) == emoji then return (line:sub(#emoji + 1):gsub("^%s+", "")) end
  end
  return ""
end
local function splitSong(s)
  local a, b = s:match("^(.*) by (.-)$")
  if a then return a, b end
  return s, ""
end
local LINKAPPS = { ["Apple Music link"] = "Apple Music", ["Spotify link"] = "Spotify", ["YouTube link"] = "YouTube" }

local function chime(rich)
  local s = hs.sound.getByName(rich and "Glass" or "Ping"); if s then s:play() end
end

local function addRequest(r)
  r.t = r.t or os.time()
  r.artist = r.artist or ""; r.song = r.song or ""
  table.insert(boothList, r)
  sortList()
  boothAt = indexOf(r.id) or 1       -- show the new arrival; its spot in the list shows its rank
  save(); redraw(true); chime(r.kind ~= "req")
  lookup(r)
end

local function handle(m)
  if m.event ~= "message" then return end
  if m.id and indexOf(m.id) then return end
  local msg = m.message or ""
  local tags = {}
  for _, t in ipairs(m.tags or {}) do tags[#tags + 1] = t end
  local isPaid, tipAmt = false, nil
  for _, t in ipairs(tags) do
    if t == "paid" then isPaid = true end
    local n = type(t) == "string" and t:match("^tip(%d+)$"); if n then tipAmt = tonumber(n) end
  end

  if isPaid then
    -- from the Venmo script: title "💰 PAID $10 · Venmo", message "From: X\nNote: Song request: Song by Artist (from Y)"
    local amount = tonumber(((m.title or ""):match("%$([%d%.]+)") or "0"))
    local via = (m.title or ""):match("·%s*(%w+)") or "Venmo"
    local from = msg:match("From:%s*([^\n]*)") or ""
    local note = msg:match("Note:%s*([^\n]*)") or ""
    local lnote = note:lower()
    for _, r in ipairs(boothList) do
      if r.kind ~= "paid" and r.song and r.song ~= "" and lnote:find(r.song:lower(), 1, true) then
        r.kind, r.amount, r.via = "paid", amount, via
        sortList(); boothAt = indexOf(r.id) or 1
        save(); redraw(true); chime(true); openBoothBehind()
        return
      end
    end
    local songText = note:gsub("^[Ss]ong request:%s*", ""):gsub("%s*%(from .-%)$", "")
    local song, artist = splitSong(songText)
    addRequest({ id = m.id or tostring(os.time()), kind = "paid", amount = amount, via = via,
                 song = (song ~= "" and song or "Tip, no song"), artist = artist, name = from, shout = "" })
    openBoothBehind()
    return
  end

  local songLine = field(msg, "🎵")
  local song, artist, linkApp = "", "", nil
  if LINKAPPS[songLine] then linkApp = LINKAPPS[songLine] else song, artist = splitSong(songLine) end
  addRequest({
    id = m.id or tostring(os.time()),
    kind = tipAmt and "tip" or "req", amount = tipAmt,
    song = song, artist = artist, linkApp = linkApp,
    link = field(msg, "🔗"), shout = field(msg, "📣"), name = field(msg, "🙋"),
  })
  if tipAmt then openBoothBehind() end
end

function boothConnect()
  if boothWS then pcall(function() boothWS:close() end) end
  boothWS = hs.websocket.new(boothURL, function(event, message)
    if event == "received" then
      local ok, m = pcall(hs.json.decode, message)
      if ok and type(m) == "table" then handle(m) end
    elseif event == "closed" or event == "fail" then
      if not boothRetry then
        boothRetry = hs.timer.doAfter(5, function() boothRetry = nil; boothConnect() end)
      end
    end
  end)
end

load(); sortList(); redraw(false)
for _, r in ipairs(boothList) do if not r.check then lookup(r) end end
boothConnect()
boothWatchdog = hs.timer.doEvery(60, function()
  if not boothWS or boothWS:status() ~= "open" then boothConnect() end
end)

local testN = 0
local function test(kind)
  testN = testN + 1
  local id = "test" .. os.time() .. testN
  if kind == "tip" then
    handle({ event = "message", id = id, title = "$10 TIP PLEDGED · Song request", tags = { "moneybag", "tip10" },
             message = "🎵 Septembr by Earth Wind and Fire\n📣 TEST: for Maria's birthday\n🙋 Test" })
  else
    handle({ event = "message", id = id, title = "Song request", tags = { "musical_note" },
             message = "🎵 Mr Brightside by The Killers\n🙋 Test" })
  end
end

boothMenu = hs.menubar.new()
boothMenu:setTitle("🎵")
boothMenu:setMenu(function()
  return {
    { title = "Booth strip: " .. ((boothWS and boothWS:status() == "open") and "connected" or "reconnecting…")
        .. " · " .. #boothList .. " in the list", disabled = true },
    { title = "Test: $10 tip request (misspelled)", fn = function() test("tip") end },
    { title = "Test: free request", fn = function() test("req") end },
    { title = "-" },
    { title = "Bring back the last played", disabled = not boothLastPlayed, fn = function()
        if boothLastPlayed then table.insert(boothList, boothLastPlayed); boothLastPlayed = nil
          sortList(); boothAt = 1; save(); redraw(false) end end },
    { title = "Reset strip size and position", fn = function() boothResetGeom() end },
    { title = "Clear the whole list", fn = function() boothList = {}; boothAt = 1; save(); clearStrip() end },
    { title = "Reconnect", fn = boothConnect },
  }
end)

hs.alert.show("🎵 Booth strip v2 is listening for requests")
