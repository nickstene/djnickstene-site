-- DJ Nick Stene · booth strip for Hammerspoon (goes in ~/.hammerspoon/init.lua)
-- Listens to the song-request channel and flashes a strip at the top of the screen,
-- above Serato (even full screen). It never takes keyboard focus. Click it to dismiss.
-- Gold = tip pledged · Green = PAID · Dark = plain request. Menu bar icon: test / dismiss / reconnect.

boothTopic = "djns-lt2i2ry7nunlxf5p5ocm"
boothURL = "wss://ntfy.sh/" .. boothTopic .. "/ws"
boothQueue = {}
boothCurrent = nil
boothStrip = nil
boothFlash = nil
boothWS = nil
boothRetry = nil

local HEIGHT = 92
local COLORS = {
  paid = { red = 0.30, green = 0.82, blue = 0.49, alpha = 1 },
  tip  = { red = 0.88, green = 0.72, blue = 0.38, alpha = 1 },
  req  = { red = 0.12, green = 0.12, blue = 0.12, alpha = 1 },
}
local function ink(kind) if kind == "req" then return { white = 1 } end return { white = 0 } end

local function clearStrip()
  if boothFlash then boothFlash:stop(); boothFlash = nil end
  if boothStrip then boothStrip:delete(); boothStrip = nil end
end

local showNext

local function draw(item)
  clearStrip()
  local f = hs.screen.mainScreen():fullFrame()
  local w = math.min(f.w - 40, 1100)
  boothStrip = hs.canvas.new({ x = f.x + (f.w - w) / 2, y = f.y + 32, w = w, h = HEIGHT })
  boothStrip:level(hs.canvas.windowLevels.screenSaver)
  boothStrip:behavior({ "canJoinAllSpaces", "stationary", "fullScreenAuxiliary" })
  boothStrip:clickActivating(false)          -- clicking it never steals focus from Serato
  local more = (#boothQueue > 0) and ("    (+" .. #boothQueue .. " more)") or ""
  boothStrip:appendElements(
    { type = "rectangle", action = "fill", fillColor = COLORS[item.kind],
      roundedRectRadii = { xRadius = 16, yRadius = 16 } },
    { type = "text", text = item.title .. more, textSize = 26, textFont = "Helvetica-Bold",
      textColor = ink(item.kind), frame = { x = 24, y = 10, w = w - 48, h = 36 } },
    { type = "text", text = item.body .. "    ·  click to dismiss", textSize = 18,
      textColor = ink(item.kind), frame = { x = 24, y = 52, w = w - 48, h = 30 } }
  )
  boothStrip:canvasMouseEvents(true, false, false, false)
  boothStrip:mouseCallback(function() boothCurrent = nil; clearStrip(); showNext() end)
  boothStrip:show()
  local on, n = true, 0
  boothFlash = hs.timer.doEvery(0.4, function()
    n = n + 1; on = not on
    if boothStrip then boothStrip:alpha(on and 1 or 0.3) end
    if n >= 16 then
      if boothFlash then boothFlash:stop(); boothFlash = nil end
      if boothStrip then boothStrip:alpha(1) end
    end
  end)
end

local function show(item, sound)
  boothCurrent = item
  draw(item)
  if sound then
    local s = hs.sound.getByName(item.kind == "req" and "Ping" or "Glass")
    if s then s:play() end
  end
end

showNext = function()
  if #boothQueue > 0 then show(table.remove(boothQueue, 1), false) end
end

local function rank(kind) if kind == "paid" then return 3 elseif kind == "tip" then return 2 end return 1 end

local function handle(m)
  if m.event ~= "message" then return end
  local isPaid, isTip = false, false
  for _, t in ipairs(m.tags or {}) do
    if t == "paid" then isPaid = true end
    if type(t) == "string" and t:match("^tip%d+$") then isTip = true end
  end
  local item = {
    kind = isPaid and "paid" or (isTip and "tip" or "req"),
    title = m.title or "Song request",
    body = (m.message or ""):gsub("\n", "    "),
  }
  if not boothCurrent then
    show(item, true)
  elseif rank(item.kind) > rank(boothCurrent.kind) then
    table.insert(boothQueue, 1, boothCurrent)   -- money jumps the line
    show(item, true)
  else
    table.insert(boothQueue, item)
    show(boothCurrent, true)                    -- re-flash so a new arrival is noticed
  end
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

boothConnect()
boothWatchdog = hs.timer.doEvery(60, function()
  if not boothWS or boothWS:status() ~= "open" then boothConnect() end
end)

boothMenu = hs.menubar.new()
boothMenu:setTitle("🎵")
boothMenu:setMenu(function()
  return {
    { title = "Booth strip: " .. ((boothWS and boothWS:status() == "open") and "connected" or "reconnecting…"), disabled = true },
    { title = "Show a test strip", fn = function()
        handle({ event = "message", title = "$10 TIP PLEDGED · Song request", tags = { "tip10" },
                 message = "🎵 September by Earth, Wind & Fire\n📣 TEST strip" }) end },
    { title = "Dismiss all", fn = function() boothQueue = {}; boothCurrent = nil; clearStrip() end },
    { title = "Reconnect", fn = boothConnect },
  }
end)

hs.alert.show("🎵 Booth strip is listening for requests")
