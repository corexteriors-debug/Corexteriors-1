/*
 * Core Exteriors CRM screen — one file, two homes:
 *   - the manager dashboard (admin.html → CRM tab), fed by the Mac's sync through /api/quick-leads?kind=crm
 *   - the Mac's local page (core-exteriors-agents, localhost:4640/crm), fed live by crm.mjs
 *
 *   const crm = CoreCRM.mount(hostElement, {
 *     mode: "embedded" | "full",        // embedded = tab inside another page; full = its own page with a sidebar
 *     theme: "dark" | "light" | "auto",
 *     adapter: {
 *       load(): Promise<data>,          // snapshot: contacts, opps, tasks, activity, drafts, … (+ data.sync for the cloud)
 *       act(op, body): Promise<{ ok, error?, queued? }>,
 *       chat?(agent, message, sessionId, onEvent): Promise<void>,      // live agent (Mac)
 *       ask?(agent, message, sessionId): Promise<ask>, asks?(): Promise<ask[]>,  // queued agent (cloud)
 *     },
 *     salesLeads?(): lead[],            // admin Sales records, linked by email / estimate number
 *     onOpenSale?(lead), onData?(data),
 *   });
 *   crm.reload(); crm.openContact(id); crm.show(view); crm.data;
 *
 * Renders inside a shadow root so its styles and the host page's never touch.
 * Drafts only: nothing in here posts or charges anything. The one thing that goes out is a text Luke
 * approves with "Approve and send" (op text-approve) or writes himself (op text-write): the Mac sends it, between 8am and 9pm.
 * Call on a customer's card or a call task (op call-ring) asks the Mac to ring Luke's own cell, and he presses 1 to connect to the client.
 */
(function () {
  const NAV = [
    ["dashboard", "Overview"], ["opportunities", "Pipeline"], ["contacts", "Contacts"], ["conversations", "Conversations"],
    ["calendar", "Calendar"], ["payments", "Payments"], ["marketing", "Marketing"], ["reputation", "Reputation"], ["automations", "Automations"],
  ];
  const TEST_EMAILS = ["luke@niccai.com", "corexteriors@gmail.com"];
  const AGENTS = ["chief", "sales", "books", "office", "crew", "studio", "presence", "research"];

  const CSS = `
  :host { display: block; }
  .root {
    --navy: #002147; --gold: #C9A84C;
    --bg: #f6f7f9; --panel: #ffffff; --solid: #ffffff; --ink: #111827; --ink-2: #374151; --muted: #6b7280; --line: #e6e8ec; --soft: #f2f3f5;
    --bar: #002147; --track: #eef0f3; --hover: #f7f8fa; --primary: #002147; --on-primary: #fff; --accent: #002147;
    --good: #2f7d4f; --warn: #9a6512; --bad: #b42318;
    /* Where a job stands, everywhere in the CRM: hollow navy = new, gold = in talks, navy = booked, bronze = to collect. */
    --t-booked: #002147; --t-quoted: #C9A84C; --t-collect: #7A5F14; --t-rest: #b4b9c1; --goldwash: #faf6ea; --goldline: #e6d7aa; --goldink: #7A5F14;
    color: var(--ink); font: 14px/1.5 Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .root.dark {
    color-scheme: dark;
    --bg: #0d1117; --panel: #151a22; --solid: #151a22; --ink: #e6e8eb; --ink-2: #c4c9d1; --muted: #8b93a1; --line: #252b36; --soft: #1d232d;
    --bar: #c9ced6; --track: #222935; --hover: #1a2029; --primary: #e6e8eb; --on-primary: #0d1117; --accent: #C9A84C;
    --good: #7cc49a; --warn: #d9a75a; --bad: #ef8a80;
    --t-booked: #e6e8eb; --t-collect: #96772a; --t-rest: #5b6472; --goldwash: rgba(201,168,76,.1); --goldline: rgba(201,168,76,.35); --goldink: #dcc27a;
  }
  /* Inside the manager dashboard: quiet surfaces on its navy background. */
  .root.embedded.dark {
    --bg: rgba(255,255,255,.025); --panel: rgba(255,255,255,.035); --solid: #0f1b31; --soft: rgba(255,255,255,.06);
    --line: rgba(255,255,255,.08); --track: rgba(255,255,255,.07); --hover: rgba(255,255,255,.04);
    --ink: rgba(255,255,255,.92); --ink-2: rgba(255,255,255,.72); --muted: rgba(255,255,255,.48);
    --bar: rgba(255,255,255,.7); --primary: #fff; --on-primary: #0a1628;
  }
  * { box-sizing: border-box; }
  button, input, select, textarea { font: inherit; color: inherit; }
  a { color: inherit; text-decoration: none; }
  a:hover { text-decoration: underline; }

  /* page frame (local full page) */
  .frame { display: grid; grid-template-columns: 200px minmax(0, 1fr); min-height: 100vh; background: var(--bg); }
  .side { border-right: 1px solid var(--line); background: var(--panel); display: flex; flex-direction: column; position: sticky; top: 0; height: 100vh; }
  .brand { padding: 20px 20px 16px; font-weight: 600; letter-spacing: -.01em; }
  .brand span { display: block; color: var(--muted); font-weight: 400; font-size: 12px; }
  .nav { display: flex; gap: 2px; }
  .full .nav { flex-direction: column; padding: 4px 10px; }
  .nav button { display: flex; align-items: center; gap: 8px; border: 0; background: none; color: var(--muted); cursor: pointer; text-align: left; white-space: nowrap; }
  .nav button:hover { color: var(--ink); }
  .nav em { font-style: normal; font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .full .nav button { padding: 7px 10px; border-radius: 6px; }
  .full .nav button[aria-current="page"] { background: var(--soft); color: var(--ink); font-weight: 500; }
  .full .nav em { margin-left: auto; }
  .side .foot { margin-top: auto; padding: 16px 20px; font-size: 12px; color: var(--muted); line-height: 1.5; }
  .embedded .nav { border-bottom: 1px solid var(--line); overflow-x: auto; gap: 22px; margin-bottom: 20px; scrollbar-width: none; }
  .embedded .nav button { padding: 10px 0; border-bottom: 2px solid transparent; margin-bottom: -1px; font-size: 13.5px; }
  .embedded .nav button[aria-current="page"] { color: var(--ink); border-bottom-color: var(--accent); }
  .embedded .nav button[aria-current="page"] { border-bottom-color: var(--gold); }
  .embedded .tile { position: relative; }
  .embedded .tile::before { content: ""; position: absolute; top: -1px; left: 18px; width: 28px; height: 2px; background: var(--gold); }
  .embedded .btn.primary { box-shadow: inset 0 -2px 0 var(--gold); }

  .main { min-width: 0; display: flex; flex-direction: column; }
  .top { display: flex; align-items: center; gap: 10px; padding: 16px 28px; flex-wrap: wrap; }
  .full .top { border-bottom: 1px solid var(--line); background: var(--panel); position: sticky; top: 0; z-index: 5; }
  .embedded .top { padding: 0 0 6px; }
  .top h1 { font-size: 17px; font-weight: 600; letter-spacing: -.01em; margin: 0; }
  .sync { font-size: 12px; color: var(--muted); margin-right: auto; }
  .sync.stale { color: var(--warn); }
  .full .sync { margin-left: 4px; }
  .search { width: 220px; max-width: 100%; padding: 7px 10px; border: 1px solid var(--line); border-radius: 7px; background: transparent; outline: none; }
  .search:focus { border-color: var(--muted); }
  .btn { border: 1px solid var(--line); background: transparent; border-radius: 7px; padding: 7px 12px; cursor: pointer; white-space: nowrap; color: var(--ink); }
  .btn:hover { background: var(--hover); }
  .btn:disabled { opacity: .5; cursor: default; }
  .btn.primary, .btn.gold { background: var(--primary); color: var(--on-primary); border-color: var(--primary); font-weight: 500; }
  .btn.primary:hover, .btn.gold:hover { opacity: .9; }
  .btn.sm { padding: 3px 9px; font-size: 12px; border-radius: 6px; }
  .btn.link { border: 0; background: none; padding: 0; color: var(--muted); cursor: pointer; }
  .content { padding: 24px 28px; display: flex; flex-direction: column; gap: 20px; min-width: 0; }
  .embedded .content { padding: 0; gap: 0; }

  /* figures strip */
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); border: 1px solid var(--line); border-radius: 10px; background: var(--panel); }
  .tile { padding: 14px 18px; border-left: 1px solid var(--line); }
  .tile:first-child { border-left: 0; }
  .tile b { display: block; font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -.02em; }
  .tile span { color: var(--muted); font-size: 12px; }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(360px, 100%), 1fr)); gap: 20px; align-items: start; }
  .panel { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; min-width: 0; }
  .panel > h2 { font-size: 13px; font-weight: 600; margin: 0; padding: 14px 18px 10px; display: flex; align-items: center; gap: 8px; }
  .panel > h2 small { color: var(--muted); font-weight: 400; margin-left: auto; font-size: 12px; }
  .empty { color: var(--muted); padding: 14px 18px; margin: 0; }
  .muted { color: var(--muted); }
  .num { font-variant-numeric: tabular-nums; }

  .bars { padding: 4px 18px 16px; display: flex; flex-direction: column; gap: 8px; }
  .bar-row { display: grid; grid-template-columns: 104px 1fr 104px; gap: 12px; align-items: center; }
  .bar-row .lbl { color: var(--ink-2); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bar-row .trk { display: block; height: 8px; background: var(--track); border-radius: 0 4px 4px 0; }
  .bar-row .fill { display: block; height: 100%; background: var(--bar); border-radius: 0 4px 4px 0; min-width: 2px; }
  .bar-row:hover .fill { opacity: .8; }
  .bar-row .val { font-size: 12px; text-align: right; color: var(--ink-2); font-variant-numeric: tabular-nums; }
  .tip { position: fixed; pointer-events: none; background: var(--ink); color: var(--solid); font-size: 12px; padding: 6px 9px; border-radius: 6px; z-index: 50; display: none; max-width: 260px; }

  .rows { display: flex; flex-direction: column; }
  .r { display: flex; gap: 12px; align-items: flex-start; padding: 11px 18px; border-top: 1px solid var(--line); color: inherit; }
  .r .grow { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .r .t { font-weight: 500; }
  .r .s { color: var(--muted); font-size: 12px; }
  pre { white-space: pre-wrap; font: inherit; color: var(--ink-2); margin: 6px 0 0; font-size: 13px; }
  .pill { display: inline-block; font-size: 11px; color: var(--muted); border: 1px solid var(--line); border-radius: 4px; padding: 0 6px; margin: 0 4px 0 0; white-space: nowrap; vertical-align: 1px; }
  .pill.navy { color: var(--ink-2); }
  .st { font-size: 12px; font-weight: 500; }
  .st.good { color: var(--good); } .st.warn { color: var(--warn); } .st.bad { color: var(--bad); }
  .new { --tone: var(--t-booked); } .quoted { --tone: var(--t-quoted); } .booked { --tone: var(--t-booked); } .collect { --tone: var(--t-collect); } .rest, .paid { --tone: var(--t-rest); }
  .dot { display: inline-block; flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--tone); border: 2px solid var(--tone); margin-right: 6px; vertical-align: 0; }
  .dot.new, .dot.rest { background: transparent; }
  .stage { font-size: 12px; color: var(--ink-2); white-space: nowrap; }
  .money { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 14px; width: 100%; text-align: left; border: 0; border-top: 1px solid var(--line); background: none; padding: 12px 18px; cursor: pointer; }
  .money:hover { background: var(--hover); }
  .money .what { font-weight: 600; } .money .amt { font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
  .money .why, .money .n { color: var(--muted); font-size: 12px; } .money .n { text-align: right; }
  .money .trk { grid-column: 1 / -1; height: 6px; margin-top: 6px; background: var(--track); border-radius: 0 4px 4px 0; }
  .money .fill { display: block; height: 100%; background: var(--tone); border-radius: 0 4px 4px 0; }
  .money .fill.new { background: transparent; border: 1.5px solid var(--tone); }
  .foot-note { border-top: 1px solid var(--line); margin: 0; padding: 11px 18px; font-size: 12px; color: var(--muted); }
  .more { width: 100%; border: 0; border-top: 1px solid var(--line); background: none; padding: 11px 18px; cursor: pointer; text-align: left; font-size: 13px; font-weight: 500; color: var(--accent); }
  .more:hover { background: var(--hover); }
  .more i { display: inline-block; width: 7px; height: 7px; margin: 0 2px 3px 8px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
  .more[aria-expanded="true"] i { transform: rotate(225deg); margin-bottom: 0; }
  .flag { display: inline-block; font-size: 11px; font-weight: 600; border-radius: 4px; padding: 0 6px; white-space: nowrap; border: 1px solid transparent; }
  .flag.vip { background: var(--gold); color: #002147; } .flag.follow-up { background: var(--primary); color: var(--on-primary); } .flag.heads-up { border-color: var(--goldink); color: var(--goldink); background: var(--goldwash); }
  .mine { background: var(--goldwash); border: 1px solid var(--goldline); border-radius: 8px; padding: 12px 14px; }
  .db .mine h3 { color: var(--goldink); }
  .mine textarea { background: var(--solid); }
  .mynote { font-size: 12px; color: var(--goldink); max-width: 320px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .btn[aria-pressed="true"] { border-color: var(--goldink); box-shadow: inset 0 0 0 1px var(--goldink); font-weight: 600; }
  .sum { font-size: 12.5px; line-height: 1.45; color: var(--ink-2); margin: 2px 0 3px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .standing { background: var(--goldwash); border-left: 3px solid var(--gold); padding: 10px 14px; margin: 0 0 12px; font-size: 13.5px; }
  .standing small { display: block; color: var(--goldink); font-weight: 600; font-size: 12px; }
  .when { flex: none; width: 92px; font-size: 12px; font-weight: 600; } .when span { display: block; font-weight: 400; color: var(--muted); }
  .r.up { border-left: 3px solid var(--tone); } .r.visit { --tone: var(--gold); }
  .legend { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--muted); } .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; }
  .hub { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr)); gap: 14px; }
  .hub button { text-align: left; border: 1px solid var(--line); border-top: 3px solid var(--gold); border-radius: 10px; background: var(--panel); padding: 16px 18px; cursor: pointer; }
  .hub button:hover { background: var(--hover); } .hub button.todo { border-top-color: var(--t-booked); }
  .hub b { display: block; font-size: 15px; } .hub span { display: block; color: var(--muted); font-size: 12.5px; margin: 2px 0 10px; } .hub em { font-style: normal; font-weight: 600; font-size: 13px; color: var(--goldink); } .hub .todo em { color: var(--accent); }
  .sub { display: flex; gap: 6px; flex-wrap: wrap; } .sub button { border: 1px solid var(--line); background: var(--panel); border-radius: 99px; padding: 5px 13px; cursor: pointer; font-size: 13px; color: var(--ink-2); }
  .sub button[aria-current="true"] { background: var(--primary); color: var(--on-primary); border-color: var(--primary); }
  .code { font: 600 12px ui-monospace, Menlo, monospace; letter-spacing: .04em; border: 1px dashed var(--goldink); color: var(--goldink); background: var(--goldwash); border-radius: 4px; padding: 1px 7px; white-space: nowrap; }
  .intro { margin: 0; padding: 0 18px 12px; color: var(--muted); font-size: 13px; max-width: 70ch; }
  .clickable { cursor: pointer; }
  .clickable:hover { background: var(--hover); }

  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 11px 18px; border-top: 1px solid var(--line); vertical-align: top; }
  th { font-size: 12px; color: var(--muted); font-weight: 500; border-top: 0; padding-top: 12px; padding-bottom: 8px; }
  .tablewrap { overflow-x: auto; }
  .toolbar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; font-size: 13px; margin-bottom: 14px; }
  .toolbar select { padding: 6px 8px; border: 1px solid var(--line); border-radius: 7px; background: var(--solid); }

  .board { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(220px, 1fr); gap: 14px; overflow-x: auto; padding-bottom: 8px; }
  .col { display: flex; flex-direction: column; min-height: 140px; border-radius: 10px; }
  .col.over { background: var(--hover); }
  .col h3 { margin: 0; font-size: 12px; font-weight: 500; padding: 4px 2px 10px; color: var(--muted); display: flex; justify-content: space-between; }
  .col h3 em { font-style: normal; font-variant-numeric: tabular-nums; }
  .col h3 { border-top: 3px solid var(--tone); padding-top: 8px; } .col h3 b { color: var(--ink); font-weight: 600; }
  .cards { display: flex; flex-direction: column; gap: 8px; flex: 1; }
  .card { border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; background: var(--panel); cursor: grab; }
  .card:hover { border-color: var(--muted); }
  .card.drag { opacity: .4; }
  .card.pending { border-style: dashed; }
  .card .name { font-weight: 500; cursor: pointer; }
  .card .row { display: flex; justify-content: space-between; gap: 8px; }
  .card .m { color: var(--muted); font-size: 12px; margin-top: 2px; }
  select.mini { margin-top: 6px; width: 100%; font-size: 12px; padding: 2px 0; border: 0; background: transparent; color: var(--muted); cursor: pointer; }
  select.mini option { background: var(--solid); color: var(--ink); }
  .old { color: var(--bad); }

  .cal { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
  .cal .dow { font-size: 12px; color: var(--muted); padding: 8px 10px; }
  .cal .day { min-height: 92px; border-top: 1px solid var(--line); padding: 6px 8px; font-size: 12px; overflow: hidden; }
  .cal .day:not(:nth-child(7n+1)) { border-left: 1px solid var(--line); }
  .cal .day.out { color: var(--muted); opacity: .55; }
  .cal .day .d { font-variant-numeric: tabular-nums; }
  .cal .day.today .d { color: #fff; background: var(--gold); border-radius: 4px; padding: 0 5px; font-weight: 600; }
  .ev { display: block; margin-top: 4px; padding: 1px 0 1px 7px; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; border: 0; border-left: 2px solid var(--line); width: 100%; text-align: left; background: none; color: var(--ink-2); }
  .ev.job { background: var(--primary); border-left-color: var(--gold); color: var(--on-primary); font-weight: 500; border-radius: 3px; }
  .ev.visit { background: var(--goldwash); border-left-color: var(--gold); color: var(--ink); border-radius: 3px; }
  .ev.post { color: var(--muted); }

  .convo { display: grid; grid-template-columns: 290px 1fr; min-height: 560px; }
  .convo .list { border-right: 1px solid var(--line); overflow-y: auto; max-height: 75vh; }
  .convo .list .r:first-child { border-top: 0; }
  .convo .list .r.on { background: var(--hover); }
  .thread { padding: 18px 22px; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; max-height: 75vh; }
  .bubble { border: 1px solid var(--line); border-radius: 8px; padding: 10px 14px; max-width: 720px; }
  .bubble.out { align-self: flex-end; }
  .bubble.in { align-self: flex-start; background: var(--bg, #f6f7f9); }
  .bubble.sys { align-self: center; border: 0; color: var(--muted); font-size: 12px; padding: 0; text-align: center; }
  .bubble .h { font-size: 12px; color: var(--muted); margin-bottom: 4px; }
  .bubble pre { margin: 6px 0 0; color: var(--ink); }
  details summary { cursor: pointer; color: var(--muted); font-size: 12px; }
  .voice .tx { margin-top: 6px; padding: 8px 12px; border-left: 2px solid var(--goldline); background: var(--soft); border-radius: 0 6px 6px 0; font-size: 13px; color: var(--ink-2); max-height: 320px; overflow: auto; }
  .voice .tx p { margin: 0 0 4px; white-space: pre-wrap; } .voice .tx b { color: var(--ink); font-weight: 600; margin-right: 4px; }

  .drawer, .agent { position: fixed; top: 0; right: 0; height: 100vh; width: min(500px, 100vw); background: var(--solid); color: var(--ink); border-left: 1px solid var(--line); box-shadow: -12px 0 32px rgba(0,0,0,.18); z-index: 2000; transform: translateX(105%); transition: transform .2s ease; display: flex; flex-direction: column; }
  .drawer.open, .agent.open { transform: none; }
  .agent { width: min(440px, 100vw); z-index: 2010; }
  .dh { padding: 18px 20px 14px; border-bottom: 1px solid var(--line); display: flex; gap: 10px; align-items: flex-start; flex-wrap: wrap; }
  .dh h2 { margin: 0; font-size: 17px; font-weight: 600; }
  .dh .x { margin-left: auto; }
  .db { overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 22px; }
  .db h3 { font-size: 12px; font-weight: 500; color: var(--muted); margin: 0 0 8px; }
  .db .rows .r { padding-left: 0; padding-right: 0; }
  .kv { display: grid; grid-template-columns: 80px 1fr; gap: 6px 12px; font-size: 13px; margin: 0; }
  .kv dt { color: var(--muted); } .kv dd { margin: 0; overflow-wrap: anywhere; }
  .box { border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; }
  .acts { display: flex; gap: 6px; flex-wrap: wrap; }
  .tl { display: flex; flex-direction: column; gap: 10px; font-size: 13px; }
  .tl small { color: var(--muted); display: block; font-size: 12px; }
  textarea, .field input, .field select { width: 100%; padding: 8px 10px; border: 1px solid var(--line); border-radius: 7px; background: transparent; outline: none; }
  textarea:focus, .field input:focus { border-color: var(--muted); }
  .alog { flex: 1; overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 12px; }
  .alog .me { align-self: flex-end; background: var(--soft); border-radius: 10px; padding: 8px 12px; max-width: 85%; white-space: pre-wrap; }
  .alog .bot { max-width: 100%; }
  .alog .bot p { margin: 0 0 6px; } .alog .bot ul { margin: 0 0 6px; padding-left: 18px; }
  .alog .tool { font-size: 12px; color: var(--muted); }
  .alog .err { color: var(--bad); font-size: 13px; }
  .aform { border-top: 1px solid var(--line); padding: 12px 14px; display: flex; gap: 8px; align-items: flex-end; }
  .aform textarea { resize: none; min-height: 40px; max-height: 160px; }
  .scrim { position: fixed; inset: 0; background: rgba(0,0,0,.3); z-index: 1990; display: none; }
  .scrim.on { display: block; }
  dialog { border: 1px solid var(--line); border-radius: 10px; padding: 0; background: var(--solid); color: var(--ink); width: min(500px, 94vw); }
  dialog::backdrop { background: rgba(0,0,0,.4); }
  dialog form { padding: 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  dialog h2 { grid-column: 1 / -1; margin: 0 0 4px; font-size: 16px; font-weight: 600; }
  .field { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: var(--muted); }
  .field.full { grid-column: 1 / -1; }
  dialog .acts { grid-column: 1 / -1; justify-content: flex-end; margin-top: 6px; }
  .note { font-size: 12px; color: var(--muted); margin: 0; }
  .toast { position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: var(--ink); color: var(--solid); padding: 8px 14px; border-radius: 7px; z-index: 2100; display: none; max-width: 90vw; font-size: 13px; }
  .stack { display: flex; flex-direction: column; gap: 20px; }
  @media (max-width: 860px) {
    .frame { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; }
    .side { position: static; height: auto; min-width: 0; border-right: 0; border-bottom: 1px solid var(--line); }
    .brand, .side .foot { display: none; }
    .full .nav { flex-direction: row; overflow-x: auto; padding: 6px 10px; }
    .top, .full .content { padding-left: 16px; padding-right: 16px; }
    .search { width: 100%; order: 5; }
    .sync { flex-basis: 100%; order: 6; }
    .convo { grid-template-columns: 1fr; }
    .convo .list { max-height: 260px; border-right: 0; border-bottom: 1px solid var(--line); }
    .cal .day { min-height: 60px; padding: 3px; }
    .cal .dow { padding: 6px 3px; font-size: 11px; }
    .ev { font-size: 10px; padding-left: 4px; }
    .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .tile { border-left: 0; border-top: 1px solid var(--line); }
    .tile:nth-child(-n+2) { border-top: 0; }
    .tile:nth-child(even) { border-left: 1px solid var(--line); }
    .bar-row { grid-template-columns: 84px 1fr 84px; }
    .r:has(> .acts) { flex-wrap: wrap; } .r > .acts { flex-basis: 100%; }
    dialog form { grid-template-columns: 1fr; }
  }`;

  const DIALOGS = `
  <dialog data-dlg="lead"><form method="dialog">
    <h2>Add lead</h2>
    <label class="field">Name<input name="name" required></label>
    <label class="field">Company<input name="company"></label>
    <label class="field">Email<input name="email" type="email"></label>
    <label class="field">Phone<input name="phone"></label>
    <label class="field full">Address<input name="address"></label>
    <label class="field">City<input name="city" value="London"></label>
    <label class="field">Source<select name="source"></select></label>
    <label class="field">Service<input name="service" placeholder="Gutter cleaning"></label>
    <label class="field">Value before HST ($)<input name="value" type="number" min="0" step="1"></label>
    <label class="field">Stage<select name="stage"></select></label>
    <label class="field">Tags (comma)<input name="tags" placeholder="residential"></label>
    <label class="field full">Referred by (who sent them?)<input name="referredBy" placeholder="Leave blank if nobody"></label>
    <label class="field full">Notes<textarea name="notes" rows="2"></textarea></label>
    <div class="acts"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Add lead</button></div>
  </form></dialog>
  <dialog data-dlg="task"><form method="dialog">
    <h2>Add task</h2>
    <label class="field">Type<select name="type"><option>call</option><option>text</option><option>email</option><option>visit</option><option>todo</option></select></label>
    <label class="field">Due<input name="due" type="date" required></label>
    <label class="field full">Title<input name="title" required></label>
    <label class="field full">Notes / script<textarea name="script" rows="3"></textarea></label>
    <div class="acts"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Add task</button></div>
  </form></dialog>
  <dialog data-dlg="lost"><form method="dialog">
    <h2>Why was it lost?</h2>
    <label class="field full">Reason<select name="reason"></select></label>
    <div class="acts"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Move to Lost</button></div>
  </form></dialog>
  <dialog data-dlg="post"><form method="dialog">
    <h2>Plan a social post</h2>
    <label class="field">Platform<select name="platform"><option>facebook</option><option>instagram</option><option>google</option></select></label>
    <label class="field">Date<input name="when" type="date" required></label>
    <label class="field full">Text<textarea name="text" rows="4" required></textarea></label>
    <label class="field full">Image (path or note)<input name="image"></label>
    <p class="note" style="grid-column:1/-1">Saved as a draft. You post it yourself.</p>
    <div class="acts"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save draft</button></div>
  </form></dialog>
  <dialog data-dlg="text"><form method="dialog">
    <h2>Send this text?</h2>
    <p class="note" data-slot="to" style="grid-column:1/-1"></p>
    <label class="field full">Text<textarea name="body" rows="7" maxlength="480" required></textarea></label>
    <p class="note" data-slot="warn" style="grid-column:1/-1;font-weight:600"></p>
    <p class="note" style="grid-column:1/-1">Goes out from your business number within a couple of minutes, or at 8am if it's after 9pm.</p>
    <div class="acts"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Approve and send</button></div>
  </form></dialog>
  <dialog data-dlg="write"><form method="dialog">
    <h2>Write a text</h2>
    <p class="note" data-slot="to" style="grid-column:1/-1"></p>
    <label class="field full">Text<textarea name="body" rows="7" maxlength="450" required></textarea></label>
    <p class="note" style="grid-column:1/-1">Goes out from your business number within a couple of minutes, or at 8am if it's after 9pm.</p>
    <div class="acts"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Send</button></div>
  </form></dialog>
  <dialog data-dlg="value"><form method="dialog">
    <h2>Card details</h2>
    <label class="field">Value before HST ($)<input name="value" type="number" min="0" step="1"></label>
    <label class="field">Service<input name="service"></label>
    <label class="field full">Offer they used<select name="offer"></select></label>
    <label class="field">Job date<input name="date" type="date"></label>
    <label class="field">Start time<input name="time" type="time"></label>
    <label class="field full">Job notes<input name="notes"></label>
    <div class="acts"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button></div>
  </form></dialog>
  <dialog data-dlg="offer"><form method="dialog">
    <h2 data-slot="head">New offer</h2>
    <label class="field full">Name<input name="name" required placeholder="Spring window special"></label>
    <label class="field">Kind<select name="type"><option value="discount">Discount code</option><option value="referral">Referral reward</option><option value="seasonal">Seasonal deal</option><option value="other">Something else</option></select></label>
    <label class="field">Code<input name="code" maxlength="20" placeholder="SPRING10"></label>
    <label class="field full">What they get<input name="reward" required placeholder="10% off window cleaning"></label>
    <label class="field">Starts<input name="starts" type="date"></label>
    <label class="field">Ends<input name="ends" type="date"></label>
    <label class="field full">Who it's for, and any limits<textarea name="details" rows="2"></textarea></label>
    <p class="note" style="grid-column:1/-1">This keeps track of the offer. It doesn't take money off a quote by itself.</p>
    <div class="acts"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button></div>
  </form></dialog>
  <dialog data-dlg="referred"><form method="dialog">
    <h2>Who sent them to you?</h2>
    <label class="field full">Name<input name="referredBy" required></label>
    <div class="acts"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button></div>
  </form></dialog>
  <dialog data-dlg="tag"><form method="dialog">
    <h2>Add a tag</h2>
    <label class="field full">Tag<input name="tag" required placeholder="vip, commercial, referral…"></label>
    <div class="acts"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Add</button></div>
  </form></dialog>`;

  // ---------- helpers ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cad = (n, dp = 0) => "$" + Number(n || 0).toLocaleString("en-CA", { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const norm = (e) => String(e || "").trim().toLowerCase();
  const digits = (p) => String(p || "").replace(/\D/g, "").slice(-10);
  const day = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const today = () => day(new Date());
  const fdate = (iso, opts = { month: "short", day: "numeric" }) => iso ? new Date(String(iso).length === 10 ? iso + "T12:00" : iso).toLocaleDateString("en-CA", opts) : "";
  const ftime = (iso) => iso ? new Date(iso).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const ago = (iso) => { const m = Math.floor((Date.now() - Date.parse(iso)) / 60000); if (m < 1) return "just now"; if (m < 60) return `${m} min ago`; const h = Math.floor(m / 60); if (h < 24) return `${h} h ago`; const d = Math.floor(h / 24); return d === 1 ? "yesterday" : `${d} days ago`; };
  const money = (v) => Number(String(v ?? "").replace(/[$,\s]/g, "")) || 0;
  function md(src) {
    const inline = (t) => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
    const out = []; let list = null;
    for (const line of String(src || "").split("\n")) {
      const li = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)/);
      if (li) { (list ||= []).push("<li>" + inline(li[1]) + "</li>"); continue; }
      if (list) { out.push("<ul>" + list.join("") + "</ul>"); list = null; }
      const h = line.match(/^#{1,4}\s+(.*)/);
      if (h) out.push("<p><b>" + inline(h[1]) + "</b></p>"); else if (line.trim()) out.push("<p>" + inline(line) + "</p>");
    }
    if (list) out.push("<ul>" + list.join("") + "</ul>");
    return out.join("");
  }

  // The steps a job goes through, in plain words. Every stage belongs to one, and each has one colour.
  const STEPS = [
    ["new", "New leads", "They asked about work. Get them a quote.", ["New", "Needs Info", "Site Visit"]],
    ["quoted", "In talks", "They have your quote or wrote back. Not a yes yet.", ["Quote Sent", "Engaged"]],
    ["booked", "Booked", "They said yes. Not invoiced yet.", ["Booked", "Completed"]],
    ["collect", "To collect", "Invoice is out. Waiting on payment.", ["Invoiced"]],
    ["paid", "Paid", "", ["Paid", "Review Asked"]],
  ];
  const tone = (stage) => STEPS.find((s) => s[3].includes(stage))?.[0] || "rest";
  const stageTag = (s) => `<span class="stage"><i class="dot ${tone(s)}"></i>${esc(s)}</span>`;
  const FLAGS = { vip: "VIP", "follow-up": "Follow up", "heads-up": "Heads up" };
  const flagTag = (c) => FLAGS[c.flag] ? `<span class="flag ${c.flag}">${FLAGS[c.flag]}</span>` : "";
  const OFFER_KIND = { discount: "Discount code", referral: "Referral reward", seasonal: "Seasonal deal", other: "Offer" };
  const n1 = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

  const prettyPhone = (p) => { const m = String(p || "").replace(/[\s().-]/g, "").match(/^\+?1?(\d{3})(\d{3})(\d{4})$/); return m ? m.slice(1).join("-") : String(p || ""); };

  /** Should the screen offer Call? Calling is on, and nothing says no: the Mac's list, do not contact, or "don't call me".
   *  c is missing on a call task for a number that isn't a contact yet; the Mac still checks that one. */
  function mayCall(data, c) {
    if (!data.calling?.on) return false;
    return !c || !(c.dnd || c.noCall || data.calling.no?.[c.id] || String(c.id).startsWith("pending-"));
  }

  // Messages the phone assistant took when Luke missed a call (snapshot.voice, from crm-dashboard.mjs).
  // Read-only: nothing here turns it on or off. Everything a caller said is untrusted, so all of it goes through esc().
  // Returns "" when there are no calls, so the panel doesn't show at all.
  const CALL_KIND = { new_job: "New job", existing_client: "Existing client", other: "Other", spam: "Spam" };
  function voicePanel(voice, { more = (items) => items.join(""), hasContact = () => false } = {}) {
    const calls = Array.isArray(voice?.calls) ? voice.calls.filter((c) => c && typeof c === "object") : [];
    if (!calls.length) return "";
    const row = (c) => {
      const num = prettyPhone(c.phone), who = prettyPhone(c.name) || num || "Unknown caller"; // the Mac uses the number as the name when none was given
      const tel = String(c.phone || "").replace(/[^\d+]/g, "");
      const link = hasContact(c.contactId);
      const lines = Array.isArray(c.transcript) ? c.transcript.filter((l) => l && l.text) : [];
      const facts = [
        c.address && `<div class="s">Address: ${esc(c.address)}</div>`,
        c.callbackTime && `<div class="s">Best time to call back: ${esc(c.callbackTime)}</div>`,
      ].filter(Boolean).join("");
      return `<div class="r call"><span class="pill">call</span><div class="grow ${link ? "clickable" : ""}" ${link ? `data-contact="${esc(c.contactId)}"` : ""}>
        <div class="t">${esc(who)}${c.kind && CALL_KIND[c.kind] ? ` <span class="pill">${CALL_KIND[c.kind]}</span>` : ""}${link ? "" : ` <span class="pill">not in CRM</span>`}</div>
        <div class="s">${[num && num !== who ? (tel ? `<a href="tel:${esc(tel)}">${esc(num)}</a>` : esc(num)) : "", c.at ? esc(ftime(c.at)) : ""].filter(Boolean).join(" · ")}</div>
        ${c.service || c.details ? `<pre>${esc([c.service, c.details].filter(Boolean).join(": "))}</pre>` : `<div class="s">${lines.some((l) => l.who === "caller") ? "Hung up before finishing the message. What they said is in the transcript." : "No message left."}</div>`}
        ${facts}
        ${lines.length ? `<details data-tx="${esc(c.sid)}"><summary>Transcript (${n1(lines.length, "line")})</summary><div class="tx">${lines.map((l) => `<p><b>${l.who === "caller" ? "Caller" : "Assistant"}</b> ${esc(l.text)}</p>`).join("")}</div></details>` : ""}</div></div>`;
    };
    return `<section class="panel voice"><h2>Phone messages <small>${voice.on ? "taken when you miss a call" : "phone assistant is off"}</small></h2>
      <div class="rows">${more(calls.map(row), "voice")}</div></section>`;
  }

  function mount(host, opts = {}) {
    const mode = opts.mode === "full" ? "full" : "embedded";
    const ad = opts.adapter;
    const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
    const dark = opts.theme === "dark" || (opts.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    const rootCls = `root ${mode} ${dark ? "dark" : ""}`;
    const topbar = `<header class="top"><h1 data-el="title">Dashboard</h1><span class="sync" data-el="sync"></span>
        <input class="search" data-el="q" type="search" placeholder="Search contacts…" aria-label="Search contacts">
        <button class="btn" data-act="ask">Ask an agent</button>
        <button class="btn primary" data-act="new-lead">Add lead</button></header>`;
    shadow.innerHTML = `<style>${CSS}</style><div class="${rootCls}">
      ${mode === "full"
        ? `<div class="frame"><aside class="side"><div class="brand"><b>Core Exteriors</b><span>CRM</span></div><nav class="nav" data-el="nav"></nav>
            <div class="foot">Drafts only. Nothing goes out without you.<br><a href="/">Full agent chat →</a></div></aside>
            <div class="main">${topbar}<main class="content" data-el="view"><p class="empty">Loading…</p></main></div></div>`
        : `<div class="main">${topbar}<div class="content"><nav class="nav" data-el="nav"></nav>
            <div data-el="view" class="stack"><p class="empty">Loading…</p></div></div></div>`}
      <div class="scrim" data-el="scrim"></div>
      <aside class="drawer" data-el="drawer" aria-label="Contact"></aside>
      <aside class="agent" data-el="agent" aria-label="Ask an agent">
        <div class="dh"><div><h2>Ask an agent</h2><p class="note" data-el="anote"></p></div>
          <select data-el="agentSel" aria-label="Agent" style="margin-left:auto;padding:5px;border:1px solid var(--line);border-radius:6px;background:var(--solid)">${AGENTS.map((a) => `<option>${a}</option>`).join("")}</select>
          <button class="btn sm" data-act="agent-new">New</button><button class="btn sm" data-act="agent-close" aria-label="Close">Close</button></div>
        <div class="alog" data-el="alog"></div>
        <form class="aform" data-el="aform"><textarea data-el="amsg" rows="1" placeholder="Message… (Enter to send)"></textarea><button class="btn primary" data-el="ago">Send</button></form>
      </aside>
      ${DIALOGS}<div class="tip" data-el="tip"></div><div class="toast" data-el="toast"></div></div>`;
    const R = shadow.querySelector(".root");
    const el = (n) => R.querySelector(`[data-el="${n}"]`);
    const qs = (s) => R.querySelector(s);
    const queueAgent = !ad.chat;
    el("anote").textContent = queueAgent ? "Runs on your Mac with Claude Code. Drafts only." : "Claude Code (opus · medium). Drafts only.";

    let D = null, view = "dashboard", openContact = null, q = "", tagFilter = "", srcFilter = "", showLost = false, calMonth = null, convoKey = null, flagFilter = "", mk = "home";
    const expanded = new Set(); // lists opened with "Show more", so a refresh doesn't close them
    const more = (items, key, n = 5) => {
      const all = expanded.has(key), rest = items.length - n;
      return items.slice(0, all ? undefined : n).join("") + (rest > 0 ? `<button class="more" data-more="${key}" aria-expanded="${all}">${all ? "Show fewer" : `Show ${rest} more`}<i></i></button>` : "");
    };

    const contactById = (id) => D.contacts.find((c) => c.id === id);
    const oppsOf = (cid) => D.opps.filter((o) => o.contactId === cid).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const latestOpp = (cid) => oppsOf(cid)[0];
    const sameAs = (c, to) => (c.email && norm(to) === norm(c.email)) || (!String(to).includes("@") && digits(to).length === 10 && digits(c.phone) === digits(to));
    const draftsOf = (c) => D.drafts.filter((d) => sameAs(c, d.to));
    const nameFor = (to) => D.contacts.find((c) => sameAs(c, to))?.name || to;
    // Texts written in the last week that Luke hasn't approved. A newer draft to the same person replaces the older one.
    const textsToApprove = () => D.texting?.on ? D.drafts.filter((d) => d.text && ["waiting", "failed", "held"].includes(d.text.status) && Date.now() - Date.parse(d.createdAt) < 7 * 864e5
      && !D.contacts.some((c) => sameAs(c, d.to) && (c.noText || c.dnd)) // opted out: nothing to approve
      && !D.drafts.some((x) => x.text && digits(x.to) === digits(d.to) && x.createdAt > d.createdAt)) : [];
    const lastTouch = (c) => [...D.activity.filter((x) => x.contactId === c.id).map((x) => x.at), ...draftsOf(c).map((x) => x.createdAt), c.updatedAt].filter(Boolean).sort().pop();
    const salesFor = (c) => {
      const leads = (opts.salesLeads && opts.salesLeads()) || [];
      const ests = oppsOf(c.id).map((o) => norm(o.estimateNumber)).filter(Boolean);
      return leads.filter((l) => (c.email && norm(l.email) === norm(c.email)) || (l.estimateNumber && ests.includes(norm(l.estimateNumber))));
    };

    function toast(msg) { const t = el("toast"); t.textContent = msg; t.style.display = "block"; clearTimeout(t._h); t._h = setTimeout(() => (t.style.display = "none"), 3200); }

    async function load(force = true) {
      try {
        D = await ad.load();
      } catch (e) {
        el("view").innerHTML = `<p class="empty">Could not load the CRM: ${esc(e.message || e)}</p>`;
        return;
      }
      if (!D || !Array.isArray(D.contacts)) {
        el("view").innerHTML = `<p class="empty">${esc(D?.message || "No CRM data yet. It appears once your Mac's watcher syncs (every few minutes while it's on).")}</p>`;
        el("sync").textContent = "";
        return;
      }
      opts.onData?.(D);
      render(force);
    }

    async function act(op, body = {}) {
      const out = await ad.act(op, body).catch((e) => ({ ok: false, error: e.message }));
      if (!out || !out.ok) { alert(out?.error || "That didn't work."); return null; }
      if (out.queued) toast(op === "call-ring" ? "Your cell rings in a few seconds" : "Saved. Your Mac applies it within a minute.");
      await load();
      return out;
    }

    // ---------- shell ----------
    function counts() {
      return {
        conversations: convoList().filter((x) => x.drafts.length).length,
        contacts: D.contacts.length,
        opportunities: D.opps.filter((o) => D.openStages.includes(o.stage)).length,
        payments: D.opps.filter((o) => o.stage === "Invoiced").length,
      };
    }
    function nav() {
      const c = counts();
      el("nav").innerHTML = NAV.map(([k, label]) => `<button data-view="${k}" ${k === view ? 'aria-current="page"' : ""}>${label}${c[k] ? `<em>${c[k]}</em>` : ""}</button>`).join("");
    }
    function syncbar() {
      const sy = el("sync");
      if (mode === "full" || !D.sync) { sy.textContent = ""; return; }
      const s = D.sync;
      const stale = !s.syncedAt || Date.now() - Date.parse(s.syncedAt) > 15 * 60000;
      const failed = (s.results || []).filter((r) => !r.ok && Date.now() - Date.parse(r.at) < 864e5);
      const parts = [s.syncedAt ? `Synced ${ago(s.syncedAt)}` : "Not synced yet"];
      if (stale) parts.push("changes apply when your Mac is on");
      if (s.pending?.length) parts.push(`${s.pending.length} change${s.pending.length === 1 ? "" : "s"} waiting`);
      if (failed.length) parts.push(`${failed.length} change${failed.length === 1 ? "" : "s"} failed`);
      sy.className = `sync ${stale || failed.length ? "stale" : ""}`;
      sy.textContent = parts.join(" · ");
      sy.title = [...failed.map((r) => `${r.op}: ${r.error}`), "Nothing goes out without you."].join("\n");
    }
    function render(force = true) {
      if (!D || !Array.isArray(D.contacts)) return;
      const a = shadow.activeElement;
      const typing = a && ["INPUT", "TEXTAREA", "SELECT"].includes(a.tagName) && a.dataset.el !== "q";
      if (!force && (typing || qs("dialog[open]"))) return;
      nav(); syncbar();
      el("title").textContent = mode === "full" ? NAV.find((n) => n[0] === view)[1] : "CRM";
      const reading = [...shadow.querySelectorAll("details[data-tx][open]")].map((d) => [d.dataset.tx, d.querySelector(".tx")?.scrollTop || 0]);
      el("view").innerHTML = VIEWS[view]();
      // The page redraws every minute: a transcript being read stays open, where it was.
      for (const d of shadow.querySelectorAll("details[data-tx]")) { const was = reading.find(([id]) => id === d.dataset.tx); if (was) { d.open = true; d.querySelector(".tx").scrollTop = was[1]; } }
      const th = qs(".thread"); if (th) th.scrollTop = th.scrollHeight;
      if (openContact) drawer(openContact, !force);
    }
    function show(v) {
      if (!NAV.some((n) => n[0] === v)) v = "dashboard";
      closeDrawer(); view = v;
      if (mode === "full" && location.hash.slice(1) !== v) history.replaceState(null, "", "#" + v);
      render();
    }

    // ---------- charts ----------
    function bars(rows, fmt, tipFn) {
      const max = Math.max(1, ...rows.map((r) => r.v));
      if (!rows.length) return `<p class="empty">Nothing yet.</p>`;
      return `<div class="bars" role="table">${rows.map((r) => `
        <div class="bar-row" role="row" data-tip="${esc(tipFn(r))}">
          <span class="lbl" role="cell">${esc(r.k)}</span>
          <span class="trk" role="cell"><span class="fill" style="width:${(r.v / max) * 100}%;${r.v ? "" : "min-width:0"}"></span></span>
          <span class="val" role="cell">${esc(fmt(r))}</span></div>`).join("")}</div>`;
    }
    const tile = (b, s) => `<div class="tile"><b>${esc(b)}</b><span>${esc(s)}</span></div>`;

    // ---------- views ----------
    const VIEWS = {
      dashboard() {
        const r = D.report || {};
        const open = D.opps.filter((o) => D.openStages.includes(o.stage));
        const paid30 = D.opps.filter((o) => o.paidAt && Date.now() - Date.parse(o.paidAt) < 30 * 864e5);
        const unpaid = D.opps.filter((o) => o.stage === "Invoiced");
        const inPlay = D.opps.filter((o) => ["new", "quoted"].includes(tone(o.stage)));
        const srcRows = Object.entries(r.bySource || {}).map(([k, v]) => ({ k, v: v.leads, won: v.won, wv: v.wonValue })).sort((a, b) => b.v - a.v);
        const t = today();
        const tasks = D.tasks.filter((x) => !x.done && x.due <= t).sort((a, b) => a.due.localeCompare(b.due));
        const soon = D.opps.filter((o) => o.stage === "Booked" && o.booked?.when).sort((a, b) => a.booked.when.localeCompare(b.booked.when));
        // Closest to money first. Cold prospects come last: their follow-ups run by themselves.
        const RANK = ["Completed", "Engaged", "New", "Needs Info", "Site Visit", "Quote Sent", "Prospecting"];
        const stale = open.filter((o) => o.daysInStage > 7 && !["Booked", "Invoiced"].includes(o.stage) && !contactById(o.contactId)?.dnd)
          .sort((a, b) => RANK.indexOf(a.stage) - RANK.indexOf(b.stage) || (b.value || 0) - (a.value || 0) || b.daysInStage - a.daysInStage);
        const texts = textsToApprove();
        const waiting = D.drafts.filter((d) => !d.sent && !d.text && !TEST_EMAILS.includes(norm(d.to)) && Date.now() - Date.parse(d.createdAt) < 3 * 864e5);
        const late = unpaid.filter((o) => Date.now() - Date.parse(o.invoicedAt || o.stageAt) > 7 * 864e5);
        const feed = D.activity.filter((a) => a.contactId).slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 12);
        const attention = [
          ...late.map((o) => { const c = contactById(o.contactId) || {}; return `<div class="r clickable" data-contact="${c.id}"><i class="dot collect" style="margin-top:6px"></i><div class="grow"><div class="t">${esc(c.name)} hasn't paid</div><div class="s">Invoiced ${ago(o.invoicedAt || o.stageAt)} · ${cad(o.invoice?.amount || o.value, 2)}</div></div></div>`; }),
          ...(waiting.length ? [`<div class="r clickable" data-view="conversations"><i class="dot quoted" style="margin-top:6px"></i><div class="grow"><div class="t">${waiting.length} draft${waiting.length === 1 ? "" : "s"} waiting in Gmail</div><div class="s">Written in the last 3 days. Review and send them yourself.</div></div></div>`] : []),
          ...stale.map((o) => { const c = contactById(o.contactId) || {}; return `<div class="r clickable" data-contact="${c.id}"><i class="dot ${tone(o.stage)}" style="margin-top:6px"></i><div class="grow"><div class="t">${esc(c.name)}</div><div class="s">${o.daysInStage} days in ${esc(o.stage)}${o.service ? " · " + esc(o.service) : ""}${o.value ? " · " + cad(o.value) : ""}</div></div></div>`; }),
        ];
        return `
        <div class="tiles">
          ${tile(cad(r.openPipelineValue), `could still be won · ${n1(inPlay.length, "lead")}`)}
          ${tile(cad(unpaid.reduce((s, o) => s + (o.invoice?.amount || o.value || 0), 0)), `unpaid invoices · ${unpaid.length}`)}
          ${tile(cad(r.wonValue), `won, last 30 days · ${r.won ?? 0}`)}
          ${tile(cad(paid30.reduce((s, o) => s + (o.invoice?.amount || o.value || 0), 0)), "collected, 30 days")}
        </div>
        ${D.texting?.on && D.texting.error ? `<p class="note"><b>Texting isn't working:</b> ${esc(D.texting.error)}</p>` : ""}
        ${texts.length ? `<section class="panel"><h2>Texts to approve <small>${texts.length}</small></h2><div class="rows">${texts.map(draftRow).join("")}</div></section>` : ""}
        ${voicePanel(D.voice, { more, hasContact: (id) => Boolean(id && contactById(id)) })}
        <p class="note">Last 30 days: ${r.leads ?? 0} new leads · ${r.winRate ?? 0}% win rate${r.medianHoursToQuote == null ? "" : ` · ${r.medianHoursToQuote} h from lead to quote`}</p>
        <div class="grid2">
          <section class="panel"><h2>Where your jobs stand <small>before HST</small></h2>${moneySteps()}</section>
          <section class="panel"><h2>Leads by source <small>last 30 days</small></h2>
            ${bars(srcRows, (x) => String(x.v), (x) => `${x.k}: ${x.v} lead${x.v === 1 ? "" : "s"}, ${x.won} won (${cad(x.wv)})`)}</section>
        </div>
        <div class="grid2">
          <section class="panel"><h2>Today <small>${fdate(t, { weekday: "long", month: "long", day: "numeric" })}</small></h2><div class="rows">
            ${tasks.map(taskRow).join("")}
            ${soon.slice(0, 6).map((o) => { const c = contactById(o.contactId) || {}; return `<div class="r clickable" data-contact="${c.id}"><div class="grow"><div class="t">${esc(c.name)} · ${esc(o.service)}</div><div class="s">${esc(ftime(o.booked.when))} · ${esc(c.address || "")} · ${cad(o.value)}</div></div></div>`; }).join("")}
            ${!tasks.length && !soon.length ? `<p class="empty">No tasks due and no jobs booked.</p>` : ""}</div></section>
          <section class="panel"><h2>Needs attention <small>${attention.length ? "most urgent first" : ""}</small></h2><div class="rows">
            ${more(attention, "attention") || `<p class="empty">All clear.</p>`}</div></section>
        </div>
        <section class="panel"><h2>Recent activity</h2><div class="rows">${feed.map(feedRow).join("") || `<p class="empty">No activity yet.</p>`}</div></section>`;
      },

      conversations() {
        const list = convoList().filter((x) => !q || (x.name + x.email).toLowerCase().includes(q.toLowerCase()));
        if (!convoKey || !list.some((x) => x.key === convoKey)) convoKey = list[0]?.key || null;
        const cur = list.find((x) => x.key === convoKey);
        return `<section class="panel convo">
          <div class="list rows">${list.map((x) => `
            <div class="r clickable ${x.key === convoKey ? "on" : ""}" data-convo="${esc(x.key)}">
              <div class="grow"><div class="t">${x.contact && latestOpp(x.contact.id) ? `<i class="dot ${tone(latestOpp(x.contact.id).stage)}"></i>` : ""}${esc(x.name)}${x.contact ? ` ${flagTag(x.contact)}` : ` <span class="pill">not in CRM</span>`}</div>
              <div class="sum">${esc(summaryOf(x))}</div><div class="s">${esc(x.last ? ago(x.last) : "")}${x.drafts.length ? ` · ${n1(x.drafts.length, "draft")}` : ""}</div></div></div>`).join("") || `<p class="empty">No conversations.</p>`}</div>
          <div class="thread">${cur ? thread(cur) : `<p class="empty">Pick a conversation.</p>`}</div></section>`;
      },

      contacts() {
        const tags = [...new Set(D.contacts.flatMap((c) => c.tags || []))].sort();
        const list = D.contacts.filter((c) => (!q || JSON.stringify(c).toLowerCase().includes(q.toLowerCase())) && (!tagFilter || (c.tags || []).includes(tagFilter)) && (!flagFilter || (flagFilter === "note" ? c.myNotes : c.flag === flagFilter)))
          .map((c) => ({ c, o: latestOpp(c.id), last: lastTouch(c), sale: salesFor(c)[0] })).sort((a, b) => String(b.last).localeCompare(String(a.last)));
        return `<div class="toolbar"><select data-el="tagSel" aria-label="Filter by tag"><option value="">All tags</option>${tags.map((t) => `<option ${t === tagFilter ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
            <select data-el="flagSel" aria-label="Filter by flag or note"><option value="">All flags and notes</option>${[...Object.entries(FLAGS), ["note", "Has my note"]].map(([k, l]) => `<option value="${k}" ${k === flagFilter ? "selected" : ""}>${l}</option>`).join("")}</select>
            <span class="muted">${list.length} contact${list.length === 1 ? "" : "s"}</span></div>
          <section class="panel tablewrap"><table>
            <thead><tr><th>Name</th><th>Contact</th><th>Stage</th><th>Value</th><th>Tags</th><th>Last activity</th></tr></thead>
            <tbody>${list.map(({ c, o, last, sale }) => `<tr class="clickable" data-contact="${c.id}">
              <td><div class="name" style="font-weight:600">${esc(c.name)} ${flagTag(c)}${c.dnd ? ` <span class="st bad">DND</span>` : ""}</div><div class="muted" style="font-size:12px">${esc(c.company || c.address || "")}</div>${c.myNotes ? `<div class="mynote" title="${esc(c.myNotes)}">${esc(c.myNotes)}</div>` : ""}${sale ? `<span class="pill">Sales: ${esc(sale.status || "")}</span>` : ""}</td>
              <td style="font-size:13px">${esc(c.email || "")}<div class="muted">${esc(c.phone || "")}</div></td>
              <td>${o ? stageTag(o.stage) : ""}</td>
              <td class="num">${o?.value ? cad(o.value) : ""}</td>
              <td>${(c.tags || []).map((t) => `<span class="pill">${esc(t)}</span>`).join("")}</td>
              <td class="muted" style="font-size:12px">${last ? ago(last) : ""}</td></tr>`).join("")}</tbody></table>
            ${list.length ? "" : `<p class="empty">No contacts match.</p>`}</section>`;
      },

      opportunities() {
        const srcs = [...new Set(D.opps.map((o) => o.source).filter(Boolean))];
        const cols = D.stages.filter((s) => showLost || s !== "Lost");
        const opps = D.opps.filter((o) => (!srcFilter || o.source === srcFilter) && (!q || JSON.stringify(contactById(o.contactId) || {}).toLowerCase().includes(q.toLowerCase())));
        return `<div class="toolbar">
            <select data-el="srcSel" aria-label="Filter by source"><option value="">All sources</option>${srcs.map((s) => `<option ${s === srcFilter ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>
            <label class="muted"><input type="checkbox" data-el="lostChk" ${showLost ? "checked" : ""}> Show Lost</label>
            <span class="muted">Drag a card to move it, or use its menu.</span></div>
          <div class="board">${cols.map((s) => {
            const l = opps.filter((o) => o.stage === s);
            const tot = l.reduce((t, o) => t + (o.value || 0), 0);
            return `<section class="col" data-stage="${esc(s)}"><h3 class="${tone(s)}"><b>${esc(s)}</b> <em>${l.length}${tot ? " · " + cad(tot) : ""}</em></h3><div class="cards">${l.map((o) => {
              const c = contactById(o.contactId) || {};
              return `<div class="card ${o._pending ? "pending" : ""}" draggable="true" data-opp="${o.id}">
                <div class="name" data-contact="${c.id}">${esc(c.name)} ${flagTag(c)}</div>
                <div class="m">${esc(o.service || "")}</div>
                <div class="m">${o.value ? `<b class="num">${cad(o.value)}</b>` : ""} ${o.estimateNumber ? "· " + esc(o.estimateNumber) : ""}</div>
                ${o.booked?.when ? `<div class="m">${dateKind(o) === "visit" ? "Visit" : "Booked"} ${esc(ftime(o.booked.when))}</div>` : ""}
                <div class="m ${o.daysInStage > 7 && !["Booked", "Nurture", "Paid", "Review Asked", "Lost"].includes(o.stage) ? "old" : ""}">${o._pending ? "waiting for your Mac" : `${o.daysInStage} day${o.daysInStage === 1 ? "" : "s"} here`} · ${esc(o.source || "")}${o.lostReason ? " · " + esc(o.lostReason) : ""}</div>
                <select class="mini" data-move="${o.id}" aria-label="Move ${esc(c.name)}"><option value="">Move to…</option>${D.stages.filter((x) => x !== s).map((x) => `<option>${esc(x)}</option>`).join("")}</select>
              </div>`; }).join("")}</div></section>`;
          }).join("")}</div>`;
      },

      calendar() {
        const base = calMonth || new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        const first = new Date(base.getFullYear(), base.getMonth(), 1);
        const start = new Date(first); start.setDate(1 - first.getDay());
        const evs = {};
        const push = (d, html) => (evs[d] ||= []).push(html);
        for (const o of D.opps) if (o.booked?.when) { const c = contactById(o.contactId) || {}; push(day(o.booked.when), `<button class="ev ${dateKind(o) === "visit" ? "visit" : "job"}" data-contact="${c.id}" title="${esc(c.name + " · " + o.service)}">${esc(new Date(o.booked.when).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" }))} ${esc(c.name)}</button>`); }
        for (const t of D.tasks) if (!t.done) { const c = contactById(t.contactId) || {}; push(t.due, `<button class="ev ${t.type === "visit" ? "visit" : "task"}" ${c.id ? `data-contact="${c.id}"` : ""} title="${esc(t.title)}">${esc(t.type)}: ${esc(c.name || t.title)}</button>`); }
        for (const p of D.posts) if (p.status !== "dropped") push(p.when, `<button class="ev post" data-view="marketing" title="${esc(p.text)}">${esc(p.platform)} post</button>`);
        const cells = [];
        for (let i = 0; i < 42; i++) {
          const d = new Date(start); d.setDate(start.getDate() + i);
          const k = day(d);
          cells.push(`<div class="day ${d.getMonth() !== base.getMonth() ? "out" : ""} ${k === today() ? "today" : ""}"><span class="d">${d.getDate()}</span>${(evs[k] || []).join("")}</div>`);
        }
        const soon = day(Date.now() + 14 * 864e5);
        const upcoming = [
          ...D.opps.filter((o) => o.booked?.when >= today() && o.stage !== "Lost").map((o) => { const c = contactById(o.contactId) || {}; return { at: o.booked.when, html: `<div class="r up ${dateKind(o)} clickable" data-contact="${c.id}"><div class="when">${nearDay(o.booked.when)}<span>${esc(new Date(o.booked.when).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" }))}</span></div><div class="grow"><div class="t">${esc(c.name)} · ${esc(o.service)}</div><div class="s">${esc([dateKind(o) === "visit" ? "Visit, not booked yet" : "Booked job", c.address, o.value ? cad(o.value) : ""].filter(Boolean).join(" · "))}</div>${o.booked.notes ? `<pre>${esc(o.booked.notes)}</pre>` : ""}</div></div>` }; }),
          ...D.tasks.filter((t) => !t.done && t.due >= today() && t.due <= soon).map((t) => { const c = contactById(t.contactId) || {}; return { at: t.due, html: `<div class="r up ${t.type === "visit" ? "visit" : "rest"} ${c.id ? "clickable" : ""}" ${c.id ? `data-contact="${c.id}"` : ""}><div class="when">${nearDay(t.due)}</div><div class="grow"><div class="t">${esc(t.title)}</div><div class="s">${esc([{ visit: "Site visit", call: "Call", text: "Text", email: "Email" }[t.type] || "To do", c.name, c.address].filter(Boolean).join(" · "))}</div></div></div>` }; }),
        ].sort((a, b) => a.at.localeCompare(b.at)).map((x) => x.html);
        return `<section class="panel"><h2>Upcoming <small>booked jobs, plus visits and tasks in the next two weeks</small></h2><div class="rows">${more(upcoming, "upcoming") || `<p class="empty">Nothing coming up. Set a date on a Booked card and it shows here.</p>`}</div></section>
          <div><div class="toolbar"><button class="btn sm" data-cal="-1" aria-label="Previous month">‹</button><b>${base.toLocaleDateString("en-CA", { month: "long", year: "numeric" })}</b><button class="btn sm" data-cal="1" aria-label="Next month">›</button><button class="btn sm" data-cal="0">Today</button>
            <span class="legend"><span><i style="background:var(--t-booked)"></i>Booked job</span><span><i style="background:var(--gold)"></i>Site visit</span><span><i style="background:var(--line)"></i>Tasks and posts</span></span></div>
          <section class="panel"><div class="cal">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((x) => `<div class="dow">${x}</div>`).join("")}${cells.join("")}</div></section></div>`;
      },

      payments() {
        const inv = D.opps.filter((o) => ["Invoiced", "Paid", "Review Asked"].includes(o.stage) || o.invoice);
        const unpaid = inv.filter((o) => o.stage === "Invoiced");
        const paid = inv.filter((o) => o.paidAt);
        const amt = (o) => o.invoice?.amount || o.value || 0;
        const links = D.opps.flatMap((o) => (o.payLinks || []).map((l) => ({ ...l, o })));
        const invDrafts = D.drafts.filter((d) => d.kind === "invoice" && !TEST_EMAILS.includes(norm(d.to)));
        return `<div class="tiles">
            ${tile(cad(unpaid.reduce((t, o) => t + amt(o), 0), 2), `outstanding · ${unpaid.length}`)}
            ${tile(cad(paid.filter((o) => Date.now() - Date.parse(o.paidAt) < 30 * 864e5).reduce((t, o) => t + amt(o), 0), 2), "collected, 30 days")}
            ${tile(cad(paid.reduce((t, o) => t + amt(o), 0), 2), "collected, all time")}
            ${tile(links.filter((l) => l.status === "open").length, "open card pay links")}</div>
          <section class="panel tablewrap"><h2>Invoices <small>e-Transfer to corexteriors@gmail.com · RBC deposits mark them Paid</small></h2><table>
            <thead><tr><th>Client</th><th>Invoice</th><th>Amount</th><th>Invoiced</th><th>Status</th><th></th></tr></thead>
            <tbody>${inv.sort((a, b) => String(b.invoicedAt).localeCompare(String(a.invoicedAt))).map((o) => { const c = contactById(o.contactId) || {}; const days = o.invoicedAt ? Math.floor((Date.now() - Date.parse(o.invoicedAt)) / 864e5) : null; return `<tr>
              <td class="clickable" data-contact="${c.id}"><span class="name" style="font-weight:600">${esc(c.name)}</span><div class="muted" style="font-size:12px">${esc(c.company || o.service || "")}</div></td>
              <td>${esc(o.invoice?.number || "—")}</td><td class="num">${cad(amt(o), 2)}</td>
              <td>${esc(fdate(o.invoicedAt))}${days != null && o.stage === "Invoiced" ? `<div class="muted" style="font-size:12px">${days} days</div>` : ""}</td>
              <td>${o.stage === "Invoiced" ? `<span class="st ${days > 14 ? "bad" : days > 7 ? "warn" : ""}">${days > 14 ? "Overdue" : "Unpaid"}</span>` : `<span class="st good">Paid ${esc(fdate(o.paidAt))}</span>`}</td>
              <td>${o.stage === "Invoiced" ? `<button class="btn sm" data-paid="${o.id}">Mark paid</button>` : ""}</td></tr>`; }).join("")}</tbody></table>
            ${inv.length ? "" : `<p class="empty">No invoices yet.</p>`}</section>
          <section class="panel"><h2>Card pay links <small>only made when a client asks to pay by card</small></h2><div class="rows">${links.map((l) => `<div class="r"><div class="grow"><div class="t">${esc(contactById(l.o.contactId)?.name)} · ${cad(l.amount, 2)}</div><div class="s">${esc(l.url || l.code || "")} · ${esc(l.status || "")}</div></div></div>`).join("") || `<p class="empty">No card links on any card.</p>`}</div></section>
          <section class="panel"><h2>Invoice drafts</h2><div class="rows">${invDrafts.map(draftRow).join("") || `<p class="empty">No invoice drafts.</p>`}</div></section>`;
      },

      marketing() {
        const tabs = [["home", "At a glance"], ["offers", "Offers"], ["referrals", "Referrals"], ["campaigns", "Campaigns"], ["social", "Social"], ["drafts", "Texts and drafts"]];
        return `<div class="sub">${tabs.map(([k, l]) => `<button data-mk="${k}" aria-current="${k === mk}">${l}</button>`).join("")}</div>${MK[mk]()}`;
      },

      reputation() {
        const fb = D.activity.filter((a) => a.kind === "feedback");
        const stars = fb.map((a) => Number((a.text.match(/(\d)★/) || [])[1])).filter(Boolean);
        const avg = stars.length ? (stars.reduce((t, x) => t + x, 0) / stars.length).toFixed(1) : "—";
        const dist = [5, 4, 3, 2, 1].map((n) => ({ k: n + "★", v: stars.filter((s) => s === n).length }));
        const asked = D.opps.filter((o) => o.reviewAskedAt || o.stage === "Review Asked");
        const reqDrafts = D.drafts.filter((d) => d.kind === "review_request");
        return `<div class="tiles">${tile(avg, "average rating (review page)")}${tile(stars.length, "ratings received")}${tile(asked.length, "review asks")}${tile(stars.filter((s) => s < 5).length, "1–4★, came to you first")}</div>
          <div class="grid2">
            <section class="panel"><h2>Ratings <small>from the Rate us stars in emails</small></h2>${bars(dist, (x) => String(x.v), (x) => `${x.k}: ${x.v}`)}</section>
            <section class="panel"><h2>Latest ratings</h2><div class="rows">${fb.slice(-10).reverse().map((a) => { const c = contactById(a.contactId); return `<div class="r ${c ? "clickable" : ""}" ${c ? `data-contact="${c.id}"` : ""}><div class="grow"><div class="t">${esc(c?.name || "Unmatched rating")}</div><div class="s">${esc(a.text)} · ${esc(ftime(a.at))}</div></div></div>`; }).join("") || `<p class="empty">No ratings yet.</p>`}</div></section>
          </div>
          <section class="panel"><h2>Review asks</h2><div class="rows">${asked.map((o) => { const c = contactById(o.contactId) || {}; return `<div class="r clickable" data-contact="${c.id}"><div class="grow"><div class="t">${esc(c.name)}</div><div class="s">${esc(o.service)} · asked ${esc(fdate(o.reviewAskedAt || o.stageAt))}</div></div></div>`; }).join("") || `<p class="empty">The day after each job, presence drafts a thank-you and review ask.</p>`}
            ${reqDrafts.map(draftRow).join("")}</div></section>`;
      },

      automations() {
        const up = upcomingSteps();
        const due = [...(D.automations?.auto || []).map((a) => `${a.what} · ${a.name || ""}`), ...Object.entries(D.automations?.jobs || {}).flatMap(([agent, items]) => items.map((i) => `${agent}: ${String(i.text).split("\n")[0].slice(0, 140)}`))];
        const ran = D.activity.filter((a) => a.kind === "workflow").slice(-15).reverse();
        const RULES = [
          ["Quote follow-up", "Quote Sent, no reply: day 1 text · day 3 email · day 7 call task · day 14 last-chance email · day 30 check-in, then Nurture. A reply stops it."],
          ["Invoice", "Completed → books drafts the invoice the same day."],
          ["Payment reminders", "Invoiced → reminder drafts at day 7 and day 14. An RBC deposit match marks it Paid."],
          ["Review + referral ask", "The day after a job (Completed, or 24 h after a Booked job's end) → presence drafts the ask."],
          ["Customer tag", "Paid → tagged customer for next season's re-book list."],
          ["Seasonal reactivation", "Early March, September and October → studio drafts a re-book campaign."],
          ["Inbox routing", "Watcher checks Gmail every 60 s: quote requests → sales, deposits → books, reviews → presence, people → office."],
        ];
        return `<section class="panel"><h2>Due now <small>runs hourly 8am–9pm through the watcher on your Mac</small></h2><div class="rows">${due.map((x) => `<div class="r"><div class="grow">${esc(x)}</div></div>`).join("") || `<p class="empty">Nothing due right now.</p>`}${D.automations?.error ? `<p class="empty">Could not read the workflow: ${esc(D.automations.error)}</p>` : ""}</div></section>
          <section class="panel tablewrap"><h2>Coming up</h2><table><thead><tr><th>When</th><th>Client</th><th>Step</th></tr></thead><tbody>${up.map((u) => `<tr class="clickable" data-contact="${u.c.id}"><td class="num">${esc(fdate(u.when, { weekday: "short", month: "short", day: "numeric" }))}</td><td><span class="name" style="font-weight:600">${esc(u.c.name)}</span></td><td>${esc(u.what)}</td></tr>`).join("")}</tbody></table>${up.length ? "" : `<p class="empty">No steps scheduled.</p>`}</section>
          <div class="grid2">
            <section class="panel"><h2>Workflows</h2><div class="rows">${RULES.map(([t, s]) => `<div class="r"><div class="grow"><div class="t">${esc(t)}</div><div class="s">${esc(s)}</div></div></div>`).join("")}</div></section>
            <section class="panel"><h2>Recent runs</h2><div class="rows">${ran.map(feedRow).join("") || `<p class="empty">No workflow steps have run yet.</p>`}</div></section></div>`;
      },
    };

    // "Where your jobs stand": the four steps that are live, what each means, and what's in it.
    function moneySteps() {
      const rows = STEPS.slice(0, 4).map(([k, label, why, stages]) => { const l = D.opps.filter((o) => stages.includes(o.stage)); return { k, label, why, l, v: l.reduce((t, o) => t + (o.value || 0), 0), blank: l.filter((o) => !o.value).length }; });
      const max = Math.max(1, ...rows.map((x) => x.v));
      const paid = D.opps.filter((o) => tone(o.stage) === "paid");
      const count = (s) => D.opps.filter((o) => o.stage === s).length;
      const aside = [count("Prospecting") && `${n1(count("Prospecting"), "cold prospect")}`, count("Nurture") && `${count("Nurture")} to check back on later`].filter(Boolean).join(" and ");
      return rows.map((x) => `<button class="money" data-view="opportunities"><span class="what"><i class="dot ${x.k}"></i>${x.label}</span><span class="amt">${x.l.length ? cad(x.v) : "None"}</span>
          <span class="why">${x.why}</span><span class="n">${x.l.length ? n1(x.l.length, "job") : ""}${x.blank ? ` · ${x.blank} not priced` : ""}</span>
          <span class="trk">${x.v ? `<span class="fill ${x.k}" style="width:${(x.v / max) * 100}%"></span>` : ""}</span></button>`).join("")
        + `<p class="foot-note">Already paid: <b>${cad(paid.reduce((t, o) => t + (o.value || 0), 0))}</b> from ${n1(paid.length, "job")}.${aside ? ` Not counted above: ${aside}.` : ""}</p>`;
    }
    const dateKind = (o) => ["new", "quoted", "rest"].includes(tone(o.stage)) ? "visit" : "booked"; // a date on a card that isn't a yes yet
    const nearDay = (d) => { const k = String(d).slice(0, 10); return k === today() ? "Today" : k === day(Date.now() + 864e5) ? "Tomorrow" : esc(fdate(k, { weekday: "short", month: "short", day: "numeric" })); };

    // One or two sentences on where a conversation stands. The Mac writes one for real back-and-forths
    // (D.summaries, only while it's still true); everyone else gets this plain line from the card.
    function summaryOf(x) {
      const c = x.contact;
      if (!c) return x.drafts[0] ? `We wrote "${x.drafts[0].subject || "a draft"}" for them. They're not in the CRM yet.` : "Not in the CRM yet.";
      const o = latestOpp(c.id), written = D.summaries?.[c.id]?.text;
      if (written && !o?._pending) return written;
      if (c.dnd) return "Do not contact.";
      const talk = D.activity.filter((a) => a.contactId === c.id && ["email-in", "email-out", "text-in", "text-out"].includes(a.kind) && !/auto-?reply/i.test(a.text)).sort((a, b) => String(a.at).localeCompare(String(b.at))).pop();
      const draft = x.drafts.some((d) => !d.sent && !["sent", "delivered", "cancelled"].includes(d.text?.status) && Date.now() - Date.parse(d.createdAt) < 7 * 864e5 && (!talk || d.createdAt > talk.at));
      const tail = draft ? " A draft is ready for you to review." : "";
      if (talk?.kind === "text-in") return `They texted ${ago(talk.at)}: "${talk.text.length > 70 ? talk.text.slice(0, 70).trim() + "…" : talk.text}"${tail || " Your move."}`;
      if (talk?.kind === "email-in") return `They emailed back ${ago(talk.at)}.${tail || " Your move."}`;
      if (!o) return `No job on file yet.${tail}`;
      const job = String(o.service || "").replace(/\b[A-Z](?=[a-z])/g, (s) => s.toLowerCase());
      const about = job ? ` for ${job}` : "", price = o.value ? ` (${cad(o.value)})` : "", ob = o.outreach;
      const sent = o.quoteSentAt || o.stageAt;
      const line = {
        New: `New lead${about}, came in ${ago(o.createdAt)}. No quote sent yet.`,
        "Needs Info": `Asked about ${job || "a job"}. We need a few details before we can quote.`,
        "Site Visit": `Needs a site visit${about} before we can quote.`,
        "Quote Sent": `Quote${about}${price} went out ${ago(sent)}. No reply yet.`,
        Engaged: `They're interested${job ? ` in ${job}` : ""}${price}. Next step is yours.`,
        Booked: o.booked?.when ? `Booked${about}${price}: ${ftime(o.booked.when)}` : `Said yes${job ? ` to ${job}` : ""}${price}. No date set yet.`,
        Completed: `Job's done${price}. The invoice still has to go out.`,
        Invoiced: `Invoice for ${cad(o.invoice?.amount || o.value, 2)} went out ${ago(o.invoicedAt || o.stageAt)}. Not paid yet.`,
        Paid: o.paidAt ? `Paid${price}${about} on ${fdate(o.paidAt, { month: "short", day: "numeric", year: "numeric" })}. Nothing outstanding.` : `Past job${about}${price}. No payment date on file.`,
        "Review Asked": `Job done and paid. Asked for a review ${ago(o.reviewAskedAt || o.stageAt)}.`,
        Nurture: "Parked for later. Nothing needed right now.",
        Lost: `Didn't go ahead${o.lostReason ? ` (${o.lostReason})` : ""}.`,
        Prospecting: ob?.withdrawn ? "You're talking to them yourself, so they're off the campaign." : ob?.bouncedAt ? "Your first email bounced. They need a working address."
          : ob?.sentAt ? `Your first email went out ${ago(ob.sentAt)}. No reply yet.` : x.drafts.length ? "Your first email is written but not sent." : "Not contacted yet.",
      }[o.stage] || `In ${o.stage}.`;
      return line + (o.stage === "Prospecting" && !ob?.sentAt ? "" : tail);
    }

    // ---------- marketing ----------
    const offerState = (x) => x._pending ? "waiting for your Mac" : x.status === "ended" || (x.ends && x.ends < today()) ? "ended" : x.status === "idea" ? "idea" : x.starts > today() ? "scheduled" : "running";
    const wonStage = (s) => ["booked", "collect", "paid"].includes(tone(s));
    const draftQueue = () => { const ok = textsToApprove(); return D.texting?.on ? [...ok, ...D.drafts.filter((d) => d.kind === "campaign" && !d.sent)] : D.drafts.filter((d) => ["sms", "campaign"].includes(d.kind) && !d.sent); };
    const referrals = () => D.opps.map((o) => ({ o, c: contactById(o.contactId) || {} })).filter(({ o, c }) => c.referredBy || o.source === "referral" || c.source === "referral");
    const plannedPosts = () => D.posts.filter((p) => !["posted", "dropped"].includes(p.status)).sort((a, b) => a.when.localeCompare(b.when));
    const MK = {
      home() {
        const offers = D.offers || [], on = offers.filter((x) => offerState(x) === "running"), ref = referrals(), posts = plannedPosts(), q2 = draftQueue();
        const card = (k, name, why, state, todo) => `<button data-mk="${k}" class="${todo ? "todo" : ""}"><b>${name}</b><span>${why}</span><em>${esc(state)}</em></button>`;
        const next = [
          ...on.filter((x) => x.ends && x.ends <= day(Date.now() + 14 * 864e5)).map((x) => ({ at: x.ends, html: `<div class="r clickable" data-mk="offers"><div class="when">${nearDay(x.ends)}</div><div class="grow"><div class="t">${esc(x.name)} ends</div><div class="s">${esc(x.reward)}</div></div></div>` })),
          ...posts.filter((p) => p.when >= today()).map((p) => ({ at: p.when, html: `<div class="r clickable" data-mk="social"><div class="when">${nearDay(p.when)}</div><div class="grow"><div class="t">${esc(p.platform[0].toUpperCase() + p.platform.slice(1))} post</div><div class="s">${esc(p.text.length > 90 ? p.text.slice(0, 90).trim() + "…" : p.text)}</div></div></div>` })),
        ].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 3);
        return `<div class="hub">
            ${card("offers", "Offers and codes", "Discount codes, referral rewards and seasonal deals.", on.length ? `${on.length} running` : "None running")}
            ${card("referrals", "Referrals", "Who's sending you work, and what it's worth.", ref.length ? n1(ref.length, "referral") : "None recorded yet")}
            ${card("campaigns", "Campaigns", "One message to a whole group, like past gutter customers.", D.campaigns.length ? `${D.campaigns.length} so far` : "None yet")}
            ${card("social", "Social posts", "What's planned for Facebook, Instagram and Google.", posts.length ? `${posts.length} planned` : "None planned")}
            ${card("drafts", "Texts and drafts", "Written for you. Nothing goes out until you say so.", q2.length ? `${q2.length} to review` : "All caught up", q2.length)}
          </div>
          <section class="panel"><h2>Next up</h2><div class="rows">${next.map((x) => x.html).join("") || `<p class="empty">Nothing scheduled.</p>`}</div></section>`;
      },
      offers() {
        const order = ["running", "scheduled", "waiting for your Mac", "idea", "ended"];
        const list = [...(D.offers || [])].sort((a, b) => order.indexOf(offerState(a)) - order.indexOf(offerState(b)));
        return `<section class="panel"><h2>Offers and codes <small><button class="btn sm primary" data-act="new-offer">New offer</button></small></h2>
          <p class="intro">Keep every deal in one place. When a job uses one, pick it under "Edit value / job date" on their card and it's counted here. You take the discount off the quote yourself.</p>
          <div class="rows">${list.map((x) => {
            const st = offerState(x), used = D.opps.filter((o) => o.offer && o.offer === x.code), won = used.filter((o) => wonStage(o.stage)).reduce((t, o) => t + (o.value || 0), 0);
            const dates = [x.starts && `from ${fdate(x.starts)}`, x.ends && `until ${fdate(x.ends)}`].filter(Boolean).join(" ");
            return `<div class="r"><div class="grow"><div class="t"><span class="code">${esc(x.code)}</span> ${esc(x.name)} <span class="st ${st === "running" ? "good" : "muted"}">${esc(st)}</span></div>
              <div>${esc(x.reward)}</div><div class="s">${esc([OFFER_KIND[x.type] || "Offer", dates, used.length ? `used on ${n1(used.length, "job")}${won ? `, ${cad(won)} won` : ""}` : "not used yet"].filter(Boolean).join(" · "))}</div>${x.details ? `<div class="s">${esc(x.details)}</div>` : ""}</div>
              ${x._pending ? "" : `<div class="acts">${["running", "scheduled"].includes(st) ? `<button class="btn sm" data-studio="${esc(`Draft a campaign for our offer "${x.name}" (code ${x.code}: ${x.reward}${x.ends ? `, ends ${x.ends}` : ""}). Suggest who should get it and show me the wording first.`)}">Promote it</button>` : ""}<button class="btn sm" data-offer-edit="${x.id}">Edit</button>${st === "ended" ? (x.status === "ended" ? `<button class="btn sm" data-offer="${x.id}" data-offer-status="active">Turn back on</button>` : "") : st === "idea" ? `<button class="btn sm primary" data-offer="${x.id}" data-offer-status="active">Turn on</button>` : `<button class="btn sm" data-offer="${x.id}" data-offer-status="ended">End</button>`}</div>`}</div>`; }).join("") || `<p class="empty">No offers yet. Press New offer to add your first one, such as a code for spring or a thank-you for referrals.</p>`}</div></section>`;
      },
      referrals() {
        const by = new Map();
        for (const x of referrals()) { const k = String(x.c.referredBy || "").trim(), key = k.toLowerCase(); if (!by.has(key)) by.set(key, { name: k, l: [] }); by.get(key).l.push(x); }
        const rows = [...by.values()].map((g) => ({ ...g, won: g.l.filter(({ o }) => wonStage(o.stage)) })).map((g) => ({ ...g, v: g.won.reduce((t, { o }) => t + (o.value || 0), 0) })).sort((a, b) => b.v - a.v || b.l.length - a.l.length);
        const rewards = (D.offers || []).filter((x) => x.type === "referral" && offerState(x) === "running");
        return `<section class="panel"><h2>What people get for referring you <small><button class="btn sm" data-act="new-offer" data-kind="referral">Add a reward</button></small></h2><div class="rows">${rewards.map((x) => `<div class="r clickable" data-mk="offers"><div class="grow"><div class="t">${esc(x.reward)} <span class="code">${esc(x.code)}</span></div><div class="s">${esc(x.name)}</div></div></div>`).join("") || `<p class="empty">No referral reward running.</p>`}</div></section>
          <section class="panel"><h2>Who's sending you work <small><button class="btn sm primary" data-act="new-referral">Add a referral</button></small></h2><div class="rows">${rows.map((g) => `<div class="r"><div class="grow"><div class="t">${esc(g.name || "Referral, no name recorded")}</div><div class="s">Sent ${g.l.map(({ c }) => `<button class="btn link" data-contact="${c.id}" style="text-decoration:underline">${esc(c.name)}</button>`).join(", ")}</div></div><div style="text-align:right"><b class="num">${cad(g.v)}</b><div class="s">${g.won.length} of ${g.l.length} won</div></div></div>`).join("") || `<p class="empty">None recorded yet. Add a new one here, or open a contact and press "add who referred them".</p>`}</div></section>`;
      },
      campaigns() {
        const IDEAS = [
          ["Bring back past customers", "People who've paid for a job and haven't heard from you in 6 months.", "Draft a re-book campaign for past customers we haven't contacted in 180 days. Show me who it would go to and the wording first."],
          ["Ask happy customers for referrals", "A short thank-you that asks who else could use a hand.", "Draft a campaign asking our past customers to refer a friend or neighbour. Only mention a reward if one is active in crm.mjs offer list. Show me who it would go to and the wording first."],
          ["Get ahead of spring", "Windows, gutters and house washing, before the rush.", "Draft a spring booking campaign for past window, gutter and house washing customers. Show me who it would go to and the wording first."],
        ];
        return `<section class="panel"><h2>Start a campaign</h2><p class="intro">Studio writes one message per person and skips anyone marked do not contact. You read and send them.</p><div class="rows">${IDEAS.map(([t, s, m]) => `<div class="r"><div class="grow"><div class="t">${t}</div><div class="s">${s}</div></div><button class="btn sm" data-studio="${esc(m)}">Ask studio</button></div>`).join("")}</div></section>
          <section class="panel"><h2>Past campaigns</h2><div class="rows">${more([...D.campaigns].reverse().map((m) => `<div class="r"><div class="grow"><div class="t">${esc(m.name)} <span class="pill">${esc(m.channel)}</span></div><div class="s">${n1(m.recipients, "person", "people")} · ${esc(fdate(m.createdAt))} · ${esc(m.status)}</div></div></div>`), "campaigns") || `<p class="empty">None yet.</p>`}</div></section>`;
      },
      social() {
        const row = (p) => `<div class="r"><div class="when">${nearDay(p.when)}<span>${esc(p.platform)}</span></div><div class="grow"><span class="st ${p.status === "approved" ? "good" : "muted"}">${esc(p.status)}</span>
              <pre>${esc(p.text)}</pre>${p.image ? `<div class="s">image: ${esc(p.image)}</div>` : ""}</div>
              <div class="acts">${["approved", "posted", "dropped"].filter((s) => s !== p.status).map((s) => `<button class="btn sm" data-post="${p.id}" data-status="${s}">${{ approved: "Approve", posted: "Mark posted", dropped: "Drop" }[s]}</button>`).join("")}</div></div>`;
        const done = D.posts.filter((p) => ["posted", "dropped"].includes(p.status)).sort((a, b) => b.when.localeCompare(a.when));
        return `<section class="panel"><h2>Planned posts <small><button class="btn sm primary" data-act="new-post">Plan a post</button></small></h2><p class="intro">Approve the wording here, then post it yourself.</p><div class="rows">${more(plannedPosts().map(row), "posts") || `<p class="empty">No posts planned. Plan one here or ask studio to plan the month.</p>`}</div></section>
          ${done.length ? `<section class="panel"><h2>Done</h2><div class="rows">${more(done.map(row), "postsdone", 3)}</div></section>` : ""}`;
      },
      drafts() {
        const now = draftQueue(), ids = new Set(now.map((d) => d.id)), old = D.drafts.filter((d) => ["sms", "campaign"].includes(d.kind) && !ids.has(d.id));
        return `<section class="panel"><h2>To review <small>not sent</small></h2><div class="rows">${more(now.map(draftRow), "queue") || `<p class="empty">All caught up.</p>`}</div></section>
          ${old.length ? `<section class="panel"><h2>Earlier texts and drafts</h2><div class="rows">${more(old.map(draftRow), "queueold", 3)}</div></section>` : ""}`;
      },
    };

    function taskRow(t) {
      const c = contactById(t.contactId) || {};
      const late = !t.done && t.due < today();
      return `<div class="r"><input type="checkbox" ${t.done ? "checked disabled" : ""} data-task="${t.id}" aria-label="Mark done: ${esc(t.title)}" style="margin-top:3px">
        <div class="grow ${c.id ? "clickable" : ""}" ${c.id ? `data-contact="${c.id}"` : ""}><div class="t">${esc(t.title)} <span class="pill">${esc(t.type)}</span>${late ? `<span class="st bad">overdue</span>` : ""}</div>
        <div class="s">${esc([c.phone, c.address, "due " + fdate(t.due)].filter(Boolean).join(" · "))}</div>${t.script ? `<details><summary class="s">Script</summary><pre>${esc(t.script)}</pre></details>` : ""}${t.type === "call" ? callLine(taskCall(t)) : ""}</div>${callActs(t)}</div>`;
    }
    // ---- calling (core-exteriors-agents docs/ops/calling.md) ----
    // Call = Luke's "ring me now", on a customer's card or a call task (op call-ring). The Mac rings his cell from
    // the business number; he presses 1 and it dials the client. The Mac checks every rule again (no cold calls,
    // dnd) and sends calling.no, the cards that shouldn't offer it, so this only shows the button.
    const CALL_ACTIVE = ["requested", "dialing", "ringing"];
    const CALL_OUTCOME = { talked: "talked or left a voicemail", "no-answer": "no answer", "luke-missed": "your phone didn't pick up", "not-connected": "1 wasn't pressed" };
    const allCalls = () => D.calling?.calls || [];
    const taskCall = (t) => allCalls().filter((k) => k.taskId === t.id).at(-1);
    const cardCall = (c) => allCalls().filter((k) => k.contactId === c.id).at(-1);
    /** Luke travels: a word of warning (never a block) when it's before 9am or after 9pm where his customers are. */
    function torontoNote(now = new Date()) {
      const at = (o) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", ...o }).format(now);
      const h = Number(at({ hour: "numeric", hourCycle: "h23" }));
      return h < 9 || h >= 21 ? `\n\nIt's ${at({ hour: "numeric", minute: "2-digit" })} in Toronto.` : "";
    }
    function callLine(k) {
      if (!k || !D.calling?.on) return "";
      const mins = k.seconds ? ` · ${Math.max(1, Math.round(k.seconds / 60))} min` : "";
      const say = {
        requested: k._pending ? "Call asked for, waiting for your Mac" : "Your cell rings in a few seconds",
        dialing: "Ringing your cell", ringing: "Your cell is ringing: press 1 to connect",
        done: `Last call ${fdate(k.endedAt || k.at)}: ${CALL_OUTCOME[k.outcome] || k.outcome || "ended"}${mins}`,
        held: `Didn't ring: ${k.error || "held back"}`, failed: `Didn't go through: ${k.error || "failed"}`, cancelled: "Call cancelled",
      }[k.status] || k.status;
      const cls = CALL_ACTIVE.includes(k.status) ? "warn" : ["held", "failed"].includes(k.status) ? "bad" : "";
      return `<div class="s"><span class="st ${cls}">${esc(say)}</span></div>`;
    }
    /** ref = the contact or call task it's for; k = its latest call. */
    function callBtn(ref, k, primary) {
      if (k?.status === "requested") return `<button class="btn sm" data-uncall="${esc(ref)}">Don't ring</button>`;
      const busy = allCalls().some((x) => CALL_ACTIVE.includes(x.status));
      return `<button class="btn sm${primary ? " primary" : ""}" data-call="${esc(ref)}" ${busy ? `disabled title="A call is already going"` : ""}>Call</button>`;
    }
    /** After Call is pressed, keep the page current until that call is over or refused, instead of waiting for the next refresh. */
    async function followCall(latest, before) {
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, i < 8 ? 2000 : 5000));
        if (!host.isConnected) return;
        try { D = await ad.load(); opts.onData?.(D); render(false); } catch { continue; }
        const k = latest();
        if (!k || k.id === before || CALL_ACTIVE.includes(k.status)) continue;
        if (["held", "failed"].includes(k.status)) alert(`Your phone didn't ring. ${k.error || ""}`.trim());
        return;
      }
    }
    const cardCallBtn = (c) => (c?.phone && mayCall(D, c) ? callBtn(c.id, cardCall(c)) : "");
    function callActs(t) {
      if (t.done || t.type !== "call" || String(t.id).startsWith("pending-") || !mayCall(D, contactById(t.contactId))) return "";
      return `<div class="acts">${callBtn(t.id, taskCall(t), true)}</div>`;
    }
    function feedRow(a) {
      const c = contactById(a.contactId);
      return `<div class="r ${c ? "clickable" : ""}" ${c ? `data-contact="${c.id}"` : ""}><span class="pill">${esc(a.kind)}</span><div class="grow"><div>${c ? `<b>${esc(c.name)}</b> · ` : ""}${esc(a.text)}</div><div class="s">${esc(ftime(a.at))} · ${esc(a.by)}</div></div></div>`;
    }
    const writeBtn = (c) => D.texting?.on && c.phone && !c.dnd && !c.noText && !String(c.id).startsWith("pending-") ? `<button class="btn sm" data-write="${esc(c.id)}">Write a text</button>` : "";
    const SIGN = "\n- Luke, Core Exteriors";
    const TEXT_STATUS = { waiting: "not sent", approved: "approved, going out soon", sending: "sending", sent: "sent", delivered: "delivered", failed: "not delivered", held: "held back", cancelled: "not sent" };
    function textRow(d) {
      const t = d.text, live = D.texting?.on;
      const open = ["waiting", "failed", "held", "cancelled"].includes(t.status);
      const why = open ? t.error || t.problem || t.warning : "";
      return `<div class="r"><span class="pill">text</span><div class="grow"><div class="t">${esc(nameFor(d.to))}</div><div class="s">${esc(d.to)} · ${esc(ftime(d.createdAt))} · ${live ? TEXT_STATUS[t.status] || esc(t.status) : "send it by hand"}</div><pre>${esc(t.body)}</pre>${why ? `<div class="s"><b>${esc(why)}</b></div>` : ""}</div>
        ${live ? `<div class="acts">${open && (!t.problem || t.fixable) ? `<button class="btn sm primary" data-text="${esc(d.id)}">Review and send</button>` : t.status === "approved" ? `<button class="btn sm" data-untext="${esc(d.id)}">Don't send</button>` : ""}</div>` : ""}</div>`;
    }
    function draftRow(d) {
      if (d.text) return textRow(d);
      return `<div class="r"><span class="pill">${esc(d.kind)}</span><div class="grow"><div class="t">${esc(d.subject || "(no subject)")}</div><div class="s">to ${esc(d.to)} · ${esc(ftime(d.createdAt))} · ${d.inGmail ? "in Gmail Drafts" : "local draft"} · not sent</div><details><summary class="s">Show</summary><pre>${esc(d.body)}</pre></details></div></div>`;
    }
    function convoList() {
      const map = new Map();
      for (const c of D.contacts) map.set(c.id, { key: c.id, contact: c, name: c.name, email: c.email, drafts: draftsOf(c) });
      for (const d of D.drafts) {
        if (TEST_EMAILS.includes(norm(d.to)) || !d.to || D.contacts.some((c) => sameAs(c, d.to))) continue;
        const k = "e:" + norm(d.to);
        if (!map.has(k)) map.set(k, { key: k, contact: null, name: d.to, email: d.to, drafts: [] });
        map.get(k).drafts.push(d);
      }
      return [...map.values()].map((x) => {
        const acts = x.contact ? D.activity.filter((a) => a.contactId === x.contact.id) : [];
        const ts = [...x.drafts.map((d) => [d.createdAt, d.subject]), ...acts.map((a) => [a.at, a.text])].sort((a, b) => String(b[0]).localeCompare(String(a[0])));
        return { ...x, last: ts[0]?.[0], lastSubject: ts[0]?.[1] };
      }).sort((a, b) => String(b.last).localeCompare(String(a.last)));
    }
    function thread(x) {
      const items = [
        // A text that went out shows as the message itself, from the timeline.
        ...x.drafts.filter((d) => !["sent", "delivered"].includes(d.text?.status)).map((d) => ({ at: d.createdAt, html: `<div class="bubble out"><div class="h">Draft ${esc(d.kind)} · ${esc(ftime(d.createdAt))} · ${d.inGmail ? "in Gmail Drafts" : "local"} · <b>${esc(TEXT_STATUS[d.text?.status] || "not sent")}</b>${d.attachment ? " · attached: " + esc(d.attachment) : ""}</div><b>${esc(d.subject)}</b><details><summary>Read</summary><pre>${esc(d.body)}</pre></details></div>` })),
        ...(x.contact ? D.activity.filter((a) => a.contactId === x.contact.id).map((a) => ({ at: a.at, html: ["text-in", "text-out"].includes(a.kind) ? `<div class="bubble ${a.kind === "text-in" ? "in" : "out"}"><div class="h">${a.kind === "text-in" ? "Their text" : "Text sent"} · ${esc(ftime(a.at))}</div><pre>${esc(a.text)}</pre></div>` : `<div class="bubble sys">${esc(ftime(a.at))} · ${esc(a.kind)}: ${esc(a.text)}</div>` })) : []),
      ].sort((a, b) => String(a.at).localeCompare(String(b.at)));
      const head = x.contact
        ? `<div class="acts"><button class="btn sm" data-contact="${x.contact.id}">Open contact</button><button class="btn sm primary" data-ask-contact="${x.contact.id}" data-agent="sales">Draft a reply with sales</button>${cardCallBtn(x.contact)}${writeBtn(x.contact)}</div>`
        : `<div class="acts"><button class="btn sm primary" data-lead-from="${esc(x.email)}">Add as lead</button></div>`;
      return `<div><h2 style="margin:0;font-size:16px">${esc(x.name)}</h2><div class="muted" style="font-size:12px;margin-bottom:8px">${esc(x.email || "")}</div>${head}</div>
        <div class="standing"><small>Where it's at</small>${esc(summaryOf(x))}</div>
        <p class="note">Client emails stay in Gmail. This shows our drafts and everything the CRM logged.</p>${items.map((i) => i.html).join("")}`;
    }
    function upcomingSteps() {
      const out = [];
      const add = (c, when, what) => c && out.push({ c, when: day(when), what });
      const plus = (iso, d) => new Date(Date.parse(iso) + d * 864e5);
      for (const o of D.opps) {
        const c = contactById(o.contactId); if (!c || c.dnd) continue;
        const done = new Set(o.sequence?.done || []);
        if (o.stage === "Quote Sent" && o.quoteSentAt) {
          const next = [[1, "q1", "Day 1 text (sales drafts)"], [3, "q3", "Day 3 email (sales drafts)"], [7, "q7", "Day 7 call task for you"], [14, "q14", "Day 14 last-chance email"], [30, "q30", "Day 30 check-in, then Nurture"]].find(([, k]) => !done.has(k));
          if (next) add(c, plus(o.quoteSentAt, next[0]), next[2]);
        }
        if (o.stage === "Invoiced") {
          const base = o.invoicedAt || o.stageAt;
          if (!done.has("pay7")) add(c, plus(base, 7), "Payment reminder, day 7 (books drafts)");
          else if (!done.has("pay14")) add(c, plus(base, 14), "Payment reminder, day 14 (books drafts)");
        }
        if (o.stage === "Booked" && o.booked?.when && !done.has("rev")) add(c, plus(new Date(o.booked.end || o.booked.when).toISOString(), 1), "Review + referral ask (presence drafts)");
      }
      return out.sort((a, b) => a.when.localeCompare(b.when));
    }

    // ---------- contact drawer ----------
    function drawer(id, keep = false) {
      const c = contactById(id);
      if (!c) return closeDrawer();
      if (keep && el("drawer").contains(shadow.activeElement)) return;
      // Half-written notes survive a refresh or another button press.
      const kept = openContact === id ? ["myNotes", "noteBox"].map((k) => [k, el(k)]).filter(([, b]) => b && b.value !== b.defaultValue).map(([k, b]) => [k, b.value]) : [];
      openContact = id;
      const opps = oppsOf(id);
      const tasks = D.tasks.filter((t) => t.contactId === id && !t.done);
      const drafts = draftsOf(c);
      const sales = salesFor(c);
      const tl = D.activity.filter((a) => a.contactId === id).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
      el("drawer").innerHTML = `
        <div class="dh"><div><h2>${esc(c.name)} ${flagTag(c)}</h2><p class="note">${esc(c.company || "")}${c.company ? " · " : ""}since ${esc(fdate(c.createdAt, { month: "short", day: "numeric", year: "numeric" }))}</p>
          <div style="margin-top:6px">${(c.tags || []).map((t) => `<span class="pill">${esc(t)} <button class="btn link" data-untag="${esc(t)}" aria-label="Remove tag ${esc(t)}">×</button></span>`).join("")}<button class="btn sm" data-act="add-tag">+ tag</button></div></div>
          <button class="btn sm x" data-act="close-drawer" aria-label="Close">Close</button></div>
        <div class="db">
          <div class="acts">
            <button class="btn sm primary" data-ask-contact="${id}" data-agent="sales">Ask sales</button>
            <button class="btn sm" data-ask-contact="${id}" data-agent="books">Ask books</button>
            <button class="btn sm" data-ask-contact="${id}" data-agent="crew">Ask crew</button>
            ${cardCallBtn(c)}
            ${writeBtn(c)}
            <button class="btn sm" data-act="add-task">+ Task</button>
            <button class="btn sm" data-act="dnd">${c.dnd ? "Allow contact again" : "Do not contact"}</button></div>
          ${callLine(cardCall(c))}
          ${c.dnd ? `<div class="st bad">Do not contact: campaigns and follow-ups skip this person.</div>` : ""}
          ${id.startsWith("pending-") ? "" : `<div class="mine"><h3>My notes <span style="font-weight:400">· private, kept out of what the agents read</span></h3>
            <textarea data-el="myNotes" rows="3" maxlength="4000" aria-label="My notes about ${esc(c.name)}" placeholder="Anything worth remembering about them…">${esc(c.myNotes || "")}</textarea>
            <div class="acts" style="margin-top:8px;align-items:center">${Object.entries(FLAGS).map(([k, l]) => `<button class="btn sm" data-flag="${k}" aria-pressed="${c.flag === k}">${l}</button>`).join("")}
              <button class="btn sm primary" data-act="save-mine" style="margin-left:auto">Save</button></div></div>`}
          <dl class="kv">
            <dt>Email</dt><dd>${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : "—"}</dd>
            <dt>Phone</dt><dd>${c.phone ? `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : "—"}</dd>
            <dt>Address</dt><dd>${esc([c.address, c.city].filter(Boolean).join(", ") || "—")}</dd>
            <dt>Source</dt><dd>${esc(c.source || "")}${c.referredBy ? " · referred by " + esc(c.referredBy) : ""} <button class="btn link" data-act="referred" style="text-decoration:underline">${c.referredBy ? "change" : "add who referred them"}</button></dd>
            ${c.notes ? `<dt>On file</dt><dd>${esc(c.notes)}</dd>` : ""}</dl>
          ${sales.map((l, i) => `<div class="box sale"><h3>Sales record</h3><div><b>${esc(l.serviceType || "")}</b> · ${esc(l.total || (l.estimatedValue ? cad(money(l.estimatedValue)) : ""))}</div>
              <p class="note">Status ${esc(l.status || "—")} · payment ${esc(l.paymentStatus || "Unpaid")}${l.estimateNumber ? " · " + esc(l.estimateNumber) : ""}${l.salesRep ? " · " + esc(l.salesRep) : ""}</p>
              ${opts.onOpenSale ? `<div class="acts" style="margin-top:6px"><button class="btn sm" data-sale="${i}">Open in Sales</button></div>` : ""}</div>`).join("")}
          <div><h3>Opportunities</h3>${opps.map((o) => `<div class="box" style="margin-bottom:8px">
              <div style="display:flex;gap:8px;align-items:center"><b style="flex:1"><i class="dot ${tone(o.stage)}"></i>${esc(o.service || o.title)}</b><select class="mini" style="width:auto;margin:0" data-move="${o.id}" aria-label="Stage">${D.stages.map((s) => `<option ${s === o.stage ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></div>
              <p class="note">${o.value ? cad(o.value) + " before HST" : "No value yet"}${o.estimateNumber ? " · " + esc(o.estimateNumber) : ""}${o.invoice?.number ? " · invoice " + esc(o.invoice.number) : ""}${o.invoice?.amount ? " · " + cad(o.invoice.amount, 2) : ""} · ${o.daysInStage} days in ${esc(o.stage)}${o.offer ? ` · used <span class="code">${esc(o.offer)}</span>` : ""}</p>
              ${o.booked?.when ? `<p class="note">Booked ${esc(ftime(o.booked.when))}${o.booked.notes ? " · " + esc(o.booked.notes) : ""}</p>` : ""}
              <div class="acts" style="margin-top:6px"><button class="btn sm" data-edit="${o.id}">Edit value / job date</button></div></div>`).join("") || `<p class="note">No opportunity yet.</p>`}</div>
          <div><h3>Open tasks</h3><div class="rows">${tasks.map(taskRow).join("") || `<p class="note">None.</p>`}</div></div>
          <div><h3>Log something that happened <span style="font-weight:400">· goes on the timeline, agents can read it</span></h3><textarea data-el="noteBox" rows="2" placeholder="Called, left a voicemail…"></textarea><div class="acts" style="margin-top:6px;justify-content:flex-end"><button class="btn sm primary" data-act="save-note">Save note</button></div></div>
          <div><h3>Drafts (${drafts.length})</h3><div class="rows">${drafts.slice(0, 8).map(draftRow).join("") || `<p class="note">None.</p>`}</div></div>
          <div><h3>Timeline</h3><div class="tl">${tl.map((a) => `<div>${esc(a.text)}<small>${esc(a.kind)} · ${esc(ftime(a.at))} · ${esc(a.by)}</small></div>`).join("") || `<p class="note">Nothing yet.</p>`}</div></div>
        </div>`;
      for (const [k, v] of kept) if (el(k)) el(k).value = v;
      el("drawer").classList.add("open"); el("scrim").classList.add("on");
    }
    /** Saves Luke's private note, and his flag when one was pressed. */
    async function saveMine(flag) {
      const box = el("myNotes"), was = box.defaultValue, myNotes = box.value.trim();
      box.defaultValue = box.value; // saved, so the refresh shows what came back
      const out = await act("contact-private", { contact: openContact, data: { myNotes, ...(flag == null ? {} : { flag }) } });
      if (!out) { box.defaultValue = was; return; }
      if (!out.queued) toast("Saved");
    }
    function closeDrawer() { openContact = null; el("drawer").classList.remove("open"); if (!el("agent").classList.contains("open")) el("scrim").classList.remove("on"); }

    // ---------- agent panel ----------
    let agentSession = null, agentBusy = false;
    const store = `ce-crm-agent-${mode}`;
    try { const s = JSON.parse(localStorage.getItem(store) || "{}"); if (s.agent) el("agentSel").value = s.agent; agentSession = s.sessionId || null; } catch {}
    const saveAgent = () => { try { localStorage.setItem(store, JSON.stringify({ agent: el("agentSel").value, sessionId: agentSession })); } catch {} };
    function alog(cls, html) { const d = document.createElement("div"); d.className = cls; d.innerHTML = html; el("alog").append(d); el("alog").scrollTop = 1e9; return d; }
    function openAgent(agent, text) {
      if (agent && agent !== el("agentSel").value) { el("agentSel").value = agent; agentSession = null; el("alog").innerHTML = ""; saveAgent(); }
      el("agent").classList.add("open"); el("scrim").classList.add("on");
      if (!el("alog").children.length) alog("tool", agentSession ? "Continuing your last conversation. Click New to start fresh." : `Ask ${esc(el("agentSel").value)} anything about the business. It reads the CRM and saves drafts; nothing is sent.`);
      if (text) { el("amsg").value = text; autosize(); }
      el("amsg").focus();
    }
    function contactBrief(c) {
      const o = latestOpp(c.id);
      return [`About ${c.name}${c.company ? ` (${c.company})` : ""}`, c.email && `email ${c.email}`, c.phone && `phone ${c.phone}`, c.address && `address ${c.address}`,
        o && `card ${o.id}: ${o.stage}, ${o.service || ""}${o.value ? `, ${cad(o.value)} before HST` : ""}`].filter(Boolean).join(" · ") + ".\n\n";
    }
    async function sendAgent() {
      const message = el("amsg").value.trim();
      if (!message || agentBusy) return;
      agentBusy = true; el("ago").disabled = true; el("amsg").value = ""; autosize();
      alog("me", esc(message));
      const agent = el("agentSel").value;
      const wait = alog("tool", queueAgent ? `Sent to your Mac. ${esc(agent)} picks it up in a few seconds…` : `${esc(agent)} is working…`);
      try {
        if (queueAgent) {
          const ask = await ad.ask(agent, message, agentSession);
          // Look every second while it works (every 5 after 2 minutes), and show the answer as it's written.
          const t0 = Date.now(); let bot = null, shown = "", misses = 0;
          for (;;) {
            const age = Date.now() - t0;
            if (age > 30 * 60_000) { wait.textContent = "No answer after 30 minutes. Check that your Mac is on, then ask again."; break; }
            await new Promise((r) => setTimeout(r, age < 120_000 ? 1000 : 5000));
            let a;
            try { a = await ad.askStatus(ask.id); misses = 0; } catch (err) { if (++misses >= 30) throw err; continue; }
            if (a.status === "working") {
              wait.textContent = a.doing ? `${agent}: ${a.doing}…` : `${agent} is working on your Mac…`;
              if ((a.reply || "") !== shown) {
                const box = el("alog"), atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
                shown = a.reply || "";
                if (!shown) { bot?.remove(); bot = null; }
                else { if (!bot) { bot = alog("bot", ""); box.append(wait); } bot.innerHTML = md(shown); }
                if (atEnd) box.scrollTop = 1e9;
              }
            }
            if (a.status === "done" || a.status === "error") {
              bot?.remove();
              if (a.sessionId) { agentSession = a.sessionId; saveAgent(); }
              if (a.status === "error") alog("err", esc(a.reply || "The agent run failed.")); else alog("bot", md(a.reply || "(no reply)"));
              break;
            }
          }
        } else {
          let bot = null, text = "";
          await ad.chat(agent, message, agentSession, (ev) => {
            if (ev.t === "session") { agentSession = ev.id; saveAgent(); }
            else if (ev.t === "break") { bot = null; text = ""; }
            else if (ev.t === "text") { if (!bot) { bot = alog("bot", ""); el("alog").append(wait); } text += ev.d; bot.innerHTML = md(text); el("alog").scrollTop = 1e9; }
            else if (ev.t === "tool") { bot = null; text = ""; el("alog").insertBefore(Object.assign(document.createElement("div"), { className: "tool", innerHTML: `<b>${esc(ev.name)}</b> ${esc(ev.summary || "")}` }), wait); }
            else if (ev.t === "done") { if (ev.id) { agentSession = ev.id; saveAgent(); } if (ev.error) alog("err", esc(String(ev.error))); }
            else if (ev.t === "error") alog("err", esc(ev.msg));
          });
        }
      } catch (e) { alog("err", esc("Request failed: " + e.message)); }
      wait.remove(); agentBusy = false; el("ago").disabled = false; load();
    }
    function autosize() { const b = el("amsg"); b.style.height = "auto"; b.style.height = Math.min(b.scrollHeight, 160) + "px"; }
    el("amsg").addEventListener("input", autosize);
    el("amsg").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendAgent(); } });
    el("aform").addEventListener("submit", (e) => { e.preventDefault(); sendAgent(); });
    el("agentSel").addEventListener("change", () => { agentSession = null; saveAgent(); el("alog").innerHTML = ""; openAgent(); });

    // ---------- dialogs ----------
    function ask(name, prep) {
      return new Promise((resolve) => {
        const d = qs(`dialog[data-dlg="${name}"]`), f = d.querySelector("form");
        f.reset(); prep?.(f);
        d.onclose = () => resolve(d.returnValue === "ok" ? Object.fromEntries(new FormData(f)) : null);
        d.returnValue = ""; d.showModal();
      });
    }
    async function newLead(prefill = {}) {
      const v = await ask("lead", (f) => {
        f.source.innerHTML = D.sources.map((s) => `<option>${esc(s)}</option>`).join("");
        f.stage.innerHTML = D.stages.filter((s) => s !== "Lost").map((s) => `<option>${esc(s)}</option>`).join("");
        for (const [k, val] of Object.entries(prefill)) if (f[k]) f[k].value = val;
      });
      if (!v) return;
      const data = { ...v, tags: v.tags.split(",").map((t) => t.trim()).filter(Boolean) };
      if (v.value === "") delete data.value; else data.value = Number(v.value);
      for (const k of Object.keys(data)) if (data[k] === "") delete data[k];
      const out = await act("lead", { data });
      if (out?.contact) { toast(`${out.contact.name} added to ${out.opp.stage}`); drawer(out.contact.id); }
    }
    async function moveCard(opp, stage) {
      let reason = "";
      if (stage === "Lost") {
        const v = await ask("lost", (f) => (f.reason.innerHTML = D.lostReasons.map((r) => `<option>${esc(r)}</option>`).join("")));
        if (!v) return render();
        reason = v.reason;
      }
      const out = await act("move", { opp, stage, reason });
      if (out && !out.queued) toast(`Moved to ${stage}`);
    }

    // ---------- events ----------
    shadow.addEventListener("click", async (e) => {
      if (e.target.closest("summary, details, a[href^='mailto'], a[href^='tel'], a[href='/']")) return;
      if (e.target === el("scrim")) { closeDrawer(); el("agent").classList.remove("open"); el("scrim").classList.remove("on"); return; }
      const t = e.target.closest("button, [data-contact], [data-convo], [data-view], [data-mk]");
      if (!t || t.matches("select, input")) return;
      const a = t.dataset;
      if (a.more) { expanded.has(a.more) ? expanded.delete(a.more) : expanded.add(a.more); render(); qs(`[data-more="${a.more}"]`)?.focus({ preventScroll: true }); return; }
      if (a.view) { mk = "home"; return show(a.view); }
      if (a.mk) { mk = a.mk; return render(); }
      if (a.flag) return saveMine(contactById(openContact).flag === a.flag ? "" : a.flag);
      if (a.act === "save-mine") return saveMine();
      if (a.act === "referred") { const c = contactById(openContact); const v = await ask("referred", (f) => (f.referredBy.value = c.referredBy || "")); if (v?.referredBy.trim()) await act("contact-upsert", { data: { id: c.id, referredBy: v.referredBy.trim() } }); return; }
      if (a.act === "new-referral") return newLead({ source: "referral" });
      if (a.act === "new-offer" || a.offerEdit) {
        const x = (D.offers || []).find((y) => y.id === a.offerEdit);
        const v = await ask("offer", (f) => {
          f.querySelector('[data-slot="head"]').textContent = x ? "Edit offer" : "New offer";
          f.type.value = a.kind || "discount";
          if (x) for (const k of ["name", "type", "code", "reward", "starts", "ends", "details"]) f[k].value = x[k] || "";
        });
        if (!v) return;
        if (x && !v.code) delete v.code;
        const out = x ? await act("offer-set", { offer: x.id, data: v }) : await act("offer-add", { data: { ...v, code: v.code || v.name, status: "active" } });
        if (out && !out.queued) toast("Offer saved");
        return;
      }
      if (a.offerStatus) { await act("offer-set", { offer: a.offer, data: { status: a.offerStatus } }); return; }
      if (a.studio) return openAgent("studio", a.studio);
      if (a.act === "new-lead") return newLead();
      if (a.act === "ask") return openAgent(null, openContact ? contactBrief(contactById(openContact)) : "");
      if (a.act === "agent-close") { el("agent").classList.remove("open"); if (!openContact) el("scrim").classList.remove("on"); return; }
      if (a.act === "agent-new") { agentSession = null; saveAgent(); el("alog").innerHTML = ""; return openAgent(); }
      if (a.act === "close-drawer") return closeDrawer();
      if (a.askContact) return openAgent(a.agent, contactBrief(contactById(a.askContact)));
      if (a.leadFrom) return newLead({ email: a.leadFrom });
      if (a.sale) { const l = salesFor(contactById(openContact))[Number(a.sale)]; closeDrawer(); return opts.onOpenSale?.(l); }
      if (a.convo) { convoKey = a.convo; return render(); }
      if (a.cal) { const b = calMonth || new Date(new Date().getFullYear(), new Date().getMonth(), 1); calMonth = a.cal === "0" ? null : new Date(b.getFullYear(), b.getMonth() + Number(a.cal), 1); return render(); }
      if (a.paid) return moveCard(a.paid, "Paid");
      if (a.text) {
        const d = D.drafts.find((x) => x.id === a.text);
        const v = await ask("text", (f) => {
          f.querySelector('[data-slot="to"]').textContent = `To ${nameFor(d.to)}, ${d.to}`;
          f.querySelector('[data-slot="warn"]').textContent = (d.text.fixable && d.text.problem) || d.text.warning || "";
          f.body.value = d.text.body;
        });
        if (!v || !v.body.trim()) return;
        if (/\[[^\]\n]*\]/.test(v.body)) { alert("Fill in the part in [brackets] first."); return; }
        const out = await act("text-approve", { draft: d.id, body: v.body, anyway: Boolean(d.text.warning) });
        if (out && !out.queued) toast(out.note || "Approved");
        return;
      }
      if (a.write) {
        const c = contactById(a.write);
        const v = await ask("write", (f) => {
          f.querySelector('[data-slot="to"]').textContent = `To ${c.name}, ${c.phone}`;
          f.body.value = SIGN;
          setTimeout(() => { f.body.focus(); f.body.setSelectionRange(0, 0); });
        });
        if (!v || !v.body.replace(SIGN.trim(), "").trim()) return;
        if (/\[[^\]\n]*\]/.test(v.body)) { alert("Take out the part in [brackets] first."); return; }
        // The id is made here, once per press, so the Mac can tell if it's handed the same text twice.
        const out = await act("text-write", { contact: c.id, draft: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8) || "x"}`, body: v.body.trim() });
        if (out && !out.queued) toast(out.note || "On its way");
        return;
      }
      if (a.untext) { const out = await act("text-cancel", { draft: a.untext }); if (out && !out.queued) toast("It won't go out"); return; }
      if (a.call) {
        const tk = D.tasks.find((x) => x.id === a.call), c = contactById(tk ? tk.contactId : a.call) || {};
        if (!tk && !c.id) return;
        const shows = prettyPhone(D.calling?.shows);
        if (!confirm(`Call ${c.name || tk.title}${c.phone && c.phone !== c.name ? ` (${prettyPhone(c.phone)})` : ""}?\n\nYour cell rings in a few seconds. Answer and press 1 to connect.${shows ? ` They'll see ${shows}.` : ""}${torontoNote()}`)) return;
        const latest = () => { const t = tk && D.tasks.find((x) => x.id === tk.id); return t ? taskCall(t) : tk ? null : cardCall(c); };
        const before = latest()?.id;
        const out = await act("call-ring", tk ? { task: tk.id } : { contact: c.id });
        if (out && !out.queued) toast(out.note || "Your cell rings in a few seconds");
        if (out) followCall(latest, before);
        return;
      }
      if (a.uncall) { const out = await act("call-cancel", { ref: a.uncall }); if (out && !out.queued) toast("It won't ring"); return; }
      if (a.post) { const out = await act("post-set", { post: a.post, status: a.status }); if (out && !out.queued) toast(`Post ${a.status}`); return; }
      if (a.act === "new-post") { const v = await ask("post", (f) => (f.when.value = today())); if (v) await act("post-add", { data: v }); return; }
      if (a.act === "save-note") { const text = el("noteBox").value.trim(); if (!text) return; const out = await act("note", { ref: openContact, text }); if (out && !out.queued) toast("Note saved"); return; }
      if (a.act === "add-task") {
        const c = contactById(openContact);
        const v = await ask("task", (f) => { f.due.value = today(); f.title.value = `Call ${String(c.name).split(" ")[0]}`; });
        if (!v) return;
        const o = latestOpp(openContact);
        const out = await act("task-add", { data: { ...v, contact: openContact, ...(o ? { opp: o.id } : {}) } });
        if (out && !out.queued) toast("Task added");
        return;
      }
      if (a.act === "dnd") { const c = contactById(openContact); await act("dnd", { contact: c.id, on: !c.dnd }); return; }
      if (a.act === "add-tag") { const v = await ask("tag"); if (v?.tag) await act("tag", { contact: openContact, add: v.tag }); return; }
      if (a.untag) return act("tag", { contact: openContact, remove: a.untag });
      if (a.edit) {
        const o = D.opps.find((x) => x.id === a.edit);
        const v = await ask("value", (f) => {
          f.value.value = o.value || ""; f.service.value = o.service || "";
          f.offer.innerHTML = `<option value="">None</option>` + (D.offers || []).filter((x) => x.status === "active" || x.code === o.offer).map((x) => `<option value="${esc(x.code)}">${esc(x.code)}: ${esc(x.reward)}</option>`).join("");
          f.offer.value = o.offer || "";
          if (o.booked?.when) { f.date.value = o.booked.when.slice(0, 10); f.time.value = o.booked.when.slice(11, 16); }
          f.notes.value = o.booked?.notes || "";
        });
        if (!v) return;
        const data = {};
        if (v.value !== "" && Number(v.value) !== Number(o.value || 0)) data.value = Number(v.value);
        if (v.service && v.service !== o.service) data.service = v.service;
        if (v.offer !== (o.offer || "")) data.offer = v.offer;
        if (v.date) data.booked = { when: `${v.date}T${v.time || "09:00"}`, ...(v.notes ? { notes: v.notes } : {}) };
        else if (v.notes && v.notes !== (o.booked?.notes || "")) data.booked = { notes: v.notes };
        if (!Object.keys(data).length) return;
        const out = await act("opp-set", { opp: o.id, data });
        if (out && data.booked?.when && o.stage !== "Booked" && confirm("Move this card to Booked too?")) await moveCard(o.id, "Booked");
        return;
      }
      if (a.contact) return drawer(a.contact);
    });
    shadow.addEventListener("change", async (e) => {
      const t = e.target, d = t.dataset;
      if (d.move) { if (t.value) await moveCard(d.move, t.value); return; }
      if (d.task) { const out = await act("task-done", { task: d.task }); if (out && !out.queued) toast("Task done"); return; }
      if (d.el === "tagSel") { tagFilter = t.value; return render(); }
      if (d.el === "flagSel") { flagFilter = t.value; return render(); }
      if (d.el === "srcSel") { srcFilter = t.value; return render(); }
      if (d.el === "lostChk") { showLost = t.checked; return render(); }
    });
    el("q").addEventListener("input", (e) => {
      q = e.target.value;
      if (!["contacts", "opportunities", "conversations"].includes(view)) show("contacts"); else render();
      el("q").focus();
    });
    shadow.addEventListener("mousemove", (e) => {
      const row = e.target.closest?.("[data-tip]"); const tip = el("tip");
      if (!row) { tip.style.display = "none"; return; }
      tip.textContent = row.dataset.tip; tip.style.display = "block";
      tip.style.left = Math.min(e.clientX + 14, innerWidth - 270) + "px"; tip.style.top = e.clientY + 14 + "px";
    });
    shadow.addEventListener("dragstart", (e) => { const c = e.target.closest?.(".card"); if (!c) return; e.dataTransfer.setData("text/plain", c.dataset.opp); c.classList.add("drag"); });
    shadow.addEventListener("dragend", (e) => e.target.closest?.(".card")?.classList.remove("drag"));
    shadow.addEventListener("dragover", (e) => { const col = e.target.closest?.(".col"); if (!col) return; e.preventDefault(); R.querySelectorAll(".col.over").forEach((x) => x !== col && x.classList.remove("over")); col.classList.add("over"); });
    shadow.addEventListener("dragleave", (e) => { const col = e.target.closest?.(".col"); if (col && !col.contains(e.relatedTarget)) col.classList.remove("over"); });
    shadow.addEventListener("drop", (e) => {
      const col = e.target.closest?.(".col"); if (!col) return;
      e.preventDefault(); col.classList.remove("over");
      const opp = e.dataTransfer.getData("text/plain");
      const o = D.opps.find((x) => x.id === opp);
      if (o && o.stage !== col.dataset.stage) moveCard(opp, col.dataset.stage);
    });
    shadow.addEventListener("keydown", (e) => { if (e.key === "Escape" && !qs("dialog[open]")) { el("agent").classList.remove("open"); closeDrawer(); el("scrim").classList.remove("on"); } });

    if (mode === "full") {
      const fromHash = () => location.hash.slice(1);
      if (NAV.some((n) => n[0] === fromHash())) view = fromHash();
      addEventListener("hashchange", () => { if (fromHash() !== view) show(fromHash()); });
    }
    const timer = setInterval(async () => { if (document.hidden || !host.isConnected) return; try { D = await ad.load(); opts.onData?.(D); render(false); } catch {} }, opts.refreshMs || 60_000);
    load();

    return {
      reload: () => load(),
      show,
      openContact: (id) => { if (D) drawer(id); },
      get data() { return D; },
      destroy: () => clearInterval(timer),
    };
  }

  // ---------- cloud adapter (manager dashboard) ----------
  // Reads the snapshot the Mac pushed and lays the not-yet-applied changes over it, so the board
  // shows what you did straight away. Changes queue until the Mac applies them.
  function cloudAdapter({ api = "/api/quick-leads?kind=crm", token }) {
    const auth = () => ({ Authorization: `Bearer ${typeof token === "function" ? token() : token}` });
    async function call(method, action, body) {
      const r = await fetch(api + (action ? `&action=${action}` : ""), { method, headers: { "Content-Type": "application/json", ...auth() }, body: body ? JSON.stringify(body) : undefined });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.success === false) throw new Error(d.error || `HTTP ${r.status}`);
      return d;
    }
    let lastAsks = [];
    function overlay(snap, pending) {
      const D = JSON.parse(JSON.stringify(snap));
      const now = new Date().toISOString();
      for (const p of pending) {
        const b = p.body || {};
        const o = b.opp && D.opps.find((x) => x.id === b.opp);
        const c = (b.contact && D.contacts.find((x) => x.id === b.contact)) || (b.ref && (D.contacts.find((x) => x.id === b.ref) || D.contacts.find((x) => x.id === D.opps.find((y) => y.id === b.ref)?.contactId)));
        if (p.op === "move" && o) { o.stage = b.stage; o.stageAt = p.at; o.daysInStage = 0; o._pending = true; if (b.reason) o.lostReason = b.reason; }
        if (p.op === "opp-set" && o) { if (b.data?.value != null) o.value = Number(b.data.value); if (b.data?.service) o.service = b.data.service; if (b.data?.offer != null) o.offer = b.data.offer; if (b.data?.booked) o.booked = { ...(o.booked || {}), ...b.data.booked }; o._pending = true; }
        if (p.op === "task-done") { const t = D.tasks.find((x) => x.id === b.task); if (t) { t.done = true; t.doneAt = p.at; } }
        if (p.op === "post-set") { const x = D.posts.find((y) => y.id === b.post); if (x) x.status = b.status; }
        if (p.op === "text-approve" || p.op === "text-cancel") { const x = D.drafts.find((y) => y.id === b.draft); if (x?.text) { x.text.status = p.op === "text-approve" ? "approved" : "cancelled"; x.text.error = ""; if (b.body) x.text.body = b.body; } }
        if (p.op === "text-write" && c && !D.drafts.some((x) => x.id === b.draft)) D.drafts.unshift({ id: b.draft, kind: "sms", to: c.phone, subject: "Text: from Luke", body: b.body, createdAt: p.at, sent: false, text: { status: "approved", error: "", body: b.body, problem: "", fixable: false, warning: "" } });
        if (p.op === "contact-private" && c) Object.assign(c, b.data || {});
        if (p.op === "contact-upsert") { const x = D.contacts.find((y) => y.id === b.data?.id); if (x) Object.assign(x, b.data); }
        if (p.op === "offer-add") (D.offers ||= []).push({ ...(b.data || {}), id: "pending-" + p.id, code: String(b.data?.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20), _pending: true });
        if (p.op === "offer-set") { const x = (D.offers || []).find((y) => y.id === b.offer); if (x) Object.assign(x, b.data || {}); }
        if (p.op === "call-ring" && D.calling) (D.calling.calls ||= []).push({ id: p.id, taskId: b.task || null, contactId: b.contact || D.tasks.find((t) => t.id === b.task)?.contactId || null, status: "requested", at: p.at, _pending: true });
        if (p.op === "call-cancel" && D.calling) { const k = (D.calling.calls || []).filter((x) => x.taskId === b.ref || x.contactId === b.ref || x.id === b.ref).at(-1); if (k?.status === "requested") k.status = "cancelled"; }
        if (p.op === "dnd" && c) c.dnd = Boolean(b.on);
        if (p.op === "tag" && c) { const rm = new Set(String(b.remove || "").split(",").map((s) => s.trim().toLowerCase())); c.tags = [...new Set([...(c.tags || []), ...String(b.add || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)])].filter((t) => !rm.has(t)); }
        if (p.op === "note" && c) D.activity.push({ id: p.id, at: p.at, contactId: c.id, kind: "note", text: `${b.text} (waiting for your Mac)`, by: "luke" });
        if (p.op === "task-add") { const d = b.data || {}; D.tasks.push({ id: p.id, type: d.type || "todo", title: `${d.title} (waiting for your Mac)`, due: d.due || now.slice(0, 10), contactId: d.contact || null, done: false, script: d.script || "" }); }
        if (p.op === "post-add") { const d = b.data || {}; D.posts.push({ id: p.id, platform: d.platform, when: d.when, text: d.text, image: d.image, status: "waiting for your Mac" }); }
        if (p.op === "lead") { const d = b.data || {}; const cid = "pending-" + p.id; D.contacts.push({ id: cid, name: d.name, email: d.email, phone: d.phone, address: d.address, company: d.company, source: d.source, referredBy: d.referredBy, tags: d.tags || [], createdAt: p.at, updatedAt: p.at }); D.opps.push({ id: "pending-o-" + p.id, contactId: cid, service: d.service, value: Number(d.value) || 0, stage: d.stage || "New", stageAt: p.at, createdAt: p.at, daysInStage: 0, source: d.source, _pending: true, history: [] }); }
      }
      return D;
    }
    /** A Call the Mac said no to never becomes a call there, so its reason is shown from the results (for half an hour). */
    function refusedCalls(D, results) {
      if (!D.calling) return;
      const no = results.filter((r) => r.op === "call-ring" && !r.ok && r.ref && Date.now() - Date.parse(r.at) < 30 * 60_000)
        .map((r) => { const t = D.tasks.find((x) => x.id === r.ref); return { id: r.id, taskId: t ? t.id : null, contactId: t ? t.contactId : r.ref, status: "held", error: r.error, at: r.at }; });
      if (no.length) D.calling.calls = [...(D.calling.calls || []), ...no].sort((a, b) => String(a.at).localeCompare(String(b.at)));
    }
    return {
      async load() {
        const d = await call("GET");
        lastAsks = d.asks || [];
        if (!d.snapshot) return { message: "The CRM hasn't synced from your Mac yet. It appears here once the watcher on your Mac is updated and running." };
        const D = overlay(d.snapshot, d.pending || []);
        refusedCalls(D, d.results || []);
        D.sync = { syncedAt: d.snapshot.syncedAt, pending: d.pending || [], results: d.results || [] };
        return D;
      },
      async act(op, body) {
        if (String(body?.opp || body?.contact || body?.ref || "").startsWith("pending-")) return { ok: false, error: "That lead is still waiting for your Mac. Try again in a minute." };
        await call("POST", "queue", { op, body });
        return { ok: true, queued: true };
      },
      async ask(agent, message, sessionId) { return (await call("POST", "ask", { agent, message, sessionId })).ask; },
      async asks() { const d = await call("GET"); lastAsks = d.asks || []; return lastAsks; },
      async askStatus(id) { return (await call("GET", `ask-status&id=${encodeURIComponent(id)}`)).ask; },
    };
  }

  // ---------- local adapter (localhost:4640 on the Mac) ----------
  function localAdapter() {
    return {
      async load() { const r = await fetch("/api/crm"); return r.json(); },
      async act(op, body) {
        const r = await fetch("/api/crm/action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op, ...body }) });
        return r.json().catch(() => ({ ok: false, error: "bad response" }));
      },
      async chat(agent, message, sessionId, onEvent) {
        const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, agent, sessionId }) });
        if (!r.ok) throw new Error((await r.json()).error || r.status);
        const reader = r.body.getReader(), dec = new TextDecoder(); let buf = "";
        for (;;) {
          const { value, done } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl;
          while ((nl = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, nl); buf = buf.slice(nl + 1); if (line.trim()) onEvent(JSON.parse(line)); }
        }
      },
    };
  }

  window.CoreCRM = { mount, cloudAdapter, localAdapter, voicePanel };
})();
